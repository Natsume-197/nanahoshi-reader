import { beforeEach, expect, test } from "bun:test";
import { epubBook } from "@nanahoshi/test-utils/books";
import { fakeBook, memoryPlace } from "../library/memory-place";
import type { LibraryPlace } from "../library/place";
import { languageOf, synchronize } from "./device-job";
import type { Backend, Engine } from "./engine";
import type { EngineTasks } from "./engine-messages";
import { SyncError, type SyncState } from "./source";
import type { SyncJob, SyncStore } from "./sync-store";

const MINUTES = 12;
const job: SyncJob = { token: "job", bookId: "book" };

beforeEach(() => {
	Object.assign(globalThis, {
		location: new URL("http://localhost/"),
		matchMedia: () => ({ matches: false }),
		fetch: async () => new Response("a 0\n<blk> 1"),
	});
});

/** A book with an audiobook in two files. */
async function library({ language = "ja" } = {}) {
	const place = memoryPlace();
	const text = epubBook({
		title: "Book",
		language,
		chapters: [{ title: "一", body: ["雨が静かに降っていた。"] }],
	});
	await place.save(fakeBook(), new Blob([text]));
	await listenTo(place, 1);
	return place;
}
const listenTo = (place: LibraryPlace, addedAt: number) =>
	place.extras?.save(
		{
			id: "book",
			audio: {
				title: "",
				authors: [],
				narrators: [],
				files: ["one", "two"].map((name) => ({
					name,
					filename: `${name}.mp3`,
					duration: MINUTES * 60,
					size: 1,
				})),
				chapters: [],
				addedAt,
			},
		},
		{ one: new Blob(["1"]), two: new Blob(["2"]) },
	);

function memoryStore() {
	const jobs = new Map([[job.token, job]]);
	const pieces = new Map<string, Uint8Array<ArrayBuffer>>();
	const store = {
		jobs: async () => [...jobs.values()],
		save: async (job: SyncJob) => void jobs.set(job.token, job),
		remove: async (token: string) => void jobs.delete(token),
		clearPieces: async () => pieces.clear(),
		pieces: async () => [...pieces.keys()].map((key) => key.split("/")),
		piece: async (_: string, track: number, index: number) =>
			pieces.get(`${track}/${index}`),
		savePiece: async (
			_: string,
			track: number,
			index: number,
			piece: Uint8Array<ArrayBuffer>,
		) => void pieces.set(`${track}/${index}`, piece),
	} as unknown as SyncStore;
	return { store, pieces, kept: () => jobs.get(job.token) as SyncJob };
}

/** Engines that only write down what they are asked. */
function engines({
	narrated = 0.9,
	listen,
}: {
	narrated?: number;
	listen?: (backend: Backend, heard: string[]) => void | Promise<void>;
} = {}) {
	const heard: string[] = [];
	const opened: Backend[] = [];
	let aligned: EngineTasks["align"]["ask"] | undefined;
	const open = (backend: Backend): Engine => {
		opened.push(backend);
		return {
			async ask(task, ask, onSeconds) {
				const answers = {
					open: () => undefined,
					measure: () => ({
						sha256: "a".repeat(64),
						durationMs: MINUTES * 60_000,
					}),
					async listen() {
						const { file, chunk } = ask as EngineTasks["listen"]["ask"];
						await listen?.(backend, heard);
						onSeconds?.(100);
						const name = `${await file.text()}/${chunk.index}`;
						heard.push(name);
						return new TextEncoder().encode(name);
					},
					align() {
						aligned = ask as EngineTasks["align"]["ask"];
						return { manifest: '{"cues":[]}', narrated };
					},
				};
				return (await answers[task]()) as never;
			},
			close() {},
		};
	};
	return { open, heard, opened, aligned: () => aligned };
}

const run = (
	place: LibraryPlace,
	store: SyncStore,
	open: (backend: Backend) => Engine,
	options: Partial<Parameters<typeof synchronize>[0]> = {},
) =>
	synchronize({
		place,
		store,
		job,
		modelsUrl: "/models/",
		signal: new AbortController().signal,
		tell: () => {},
		open,
		gpu: async () => false,
		...options,
	});
const syncedText = async (place: LibraryPlace) =>
	(await place.list())[0]?.audio?.syncedText;

test("every piece is heard once, and the book gets its text", async () => {
	const place = await library();
	const { store } = memoryStore();
	const { open, heard, aligned } = engines();
	const told: SyncState[] = [];
	expect(await run(place, store, open, { tell: (it) => told.push(it) })).toBe(
		true,
	);
	const all = ["1/0", "1/1", "1/2", "2/0", "2/1", "2/2"];
	expect(heard.toSorted()).toEqual(all);
	// Whoever heard each one, they are put back in their order.
	expect(
		aligned()?.tracks.map(({ filename, parts }) => [
			filename,
			parts.map((part) => new TextDecoder().decode(part)),
		]),
	).toEqual([
		["one.mp3", all.slice(0, 3)],
		["two.mp3", all.slice(3)],
	]);
	expect(aligned()?.sections[0]?.html).toContain("雨が静かに");
	expect(await syncedText(place)).toBe("synced-text.json");
	expect(told[0]).toMatchObject({ step: "download" });
	expect(told.at(-1)).toMatchObject({ step: "listen" });
	// There is nothing left to do.
	expect(await run(place, store, open)).toBe(false);
});

test("it goes on from the pieces that were kept", async () => {
	const place = await library();
	const { store, kept } = memoryStore();
	const stop = new AbortController();
	const before = engines({
		listen: (_, heard) => {
			if (heard.length === 4) stop.abort();
			stop.signal.throwIfAborted();
		},
	});
	expect(
		run(place, store, before.open, { signal: stop.signal }),
	).rejects.toThrow();
	await Bun.sleep(20);
	const after = engines();
	expect(await run(place, store, after.open, { job: kept() })).toBe(true);
	expect(after.heard.length).toBeGreaterThan(0);
	expect(after.heard.length).toBeLessThan(6);
	expect(new Set([...before.heard, ...after.heard]).size).toBe(6);
});

test("another audiobook starts from nothing", async () => {
	const place = await library();
	const { store, kept, pieces } = memoryStore();
	await store.savePiece("job", 0, 0, new Uint8Array(1));
	await store.save({ ...job, audioAddedAt: 1, tracks: [] });
	await listenTo(place, 2);
	const { open, heard } = engines();
	expect(await run(place, store, open, { job: kept() })).toBe(true);
	expect(heard.length).toBe(6);
	expect(pieces.size).toBe(6);
});

test("what a graphics card leaves half done, the processor finishes", async () => {
	const place = await library();
	const { store } = memoryStore();
	const { open, heard, opened } = engines({
		listen: (backend, heard) => {
			if (backend === "webgpu" && heard.length === 2)
				throw new Error("The device was lost");
		},
	});
	expect(await run(place, store, open, { gpu: async () => true })).toBe(true);
	expect(opened[0]).toBe("webgpu");
	expect(opened.at(-1)).toBe("wasm");
	expect(heard.length).toBe(6);
});

test("it stops when its audio is taken away", async () => {
	const place = await library();
	const { store } = memoryStore();
	const { open, aligned } = engines({
		listen: () => place.save({ id: "book", audio: undefined }),
	});
	expect(await run(place, store, open)).toBe(false);
	expect(aligned()).toBeUndefined();
	expect((await place.list())[0]?.audio).toBeUndefined();
});

test("it says what is wrong", async () => {
	const problem = async (
		place: LibraryPlace,
		open: (backend: Backend) => Engine,
	) => {
		try {
			await run(place, memoryStore().store, open);
		} catch (error) {
			return (error as SyncError).problem;
		}
	};
	const place = await library();
	expect(await problem(place, engines({ narrated: 0.05 }).open)).toBe("match");
	expect(await syncedText(place)).toBeUndefined();
	const unplayable = engines({
		listen() {
			throw new SyncError("audio");
		},
	});
	expect(await problem(place, unplayable.open)).toBe("audio");
	// Neither is worth another try with something else.
	expect(new Set(unplayable.opened)).toEqual(new Set(["wasm"]));
	Object.assign(globalThis, {
		fetch: async () =>
			new Response("<html>", { headers: { "content-type": "text/html" } }),
	});
	expect(await problem(place, engines().open)).toBe("connection");
});

test("Japanese is told by its letters, whatever the book says", () => {
	expect(languageOf("en", "<p>雨が静かに降っていた。</p>")).toBe("ja");
	expect(
		languageOf("es", "<p>La palabra 雨 (あめ) es lluvia, y todos lo saben</p>"),
	).toBe("es");
	expect(languageOf("", '<p class="かな">Hello there</p>')).toBe("");
});
