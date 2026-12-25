import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { LibraryAudio, LibraryBook } from "./place";

// What a file sounds like is for a browser to say: its name tells it here.
class UnplayableError extends Error {
	constructor(readonly filename: string) {
		super(filename);
	}
}
mock.module("./read-audio", () => ({
	UnplayableError,
	async readAudio(files: File[], addedAt: number) {
		const broken = files.find(({ name }) => name.includes("broken"));
		if (broken) throw new UnplayableError(broken.name);
		const audio: LibraryAudio = {
			title: "Audio",
			authors: [],
			narrators: [],
			files: files.map((file, index) => ({
				name: `audio-${index + 1}`,
				filename: file.name,
				duration: 60,
				size: file.size,
			})),
			chapters: [],
			addedAt,
		};
		return {
			audio,
			blobs: Object.fromEntries(
				files.map((file, index) => [`audio-${index + 1}`, file]),
			),
		};
	},
}));
const { addFiles } = await import("./add-files");
const { fakeBook, memoryPlace } = await import("./memory-place");

const A = "a".repeat(64);
const B = "b".repeat(64);
const file = (name: string, text = name) => new File([text], name);
const synced = (
	name: string,
	ebook: string,
	files: { filename?: string; durationMs?: number }[] = [{}],
) =>
	file(
		name,
		JSON.stringify({
			schema: "honomiya.read-listen.v1",
			createdAt: "2026-12-01T00:00:00Z",
			generator: { name: "honomiya", version: "1" },
			granularity: "sentence",
			sources: {
				ebook: { sha256: ebook },
				audioFiles: files.map((source, index) => ({
					index,
					sha256: "0".repeat(64),
					...source,
				})),
			},
			cues: [],
		}),
	);

let place: ReturnType<typeof memoryPlace>;
beforeEach(async () => {
	place = memoryPlace();
	for (const [id, filename] of [
		[A, "First.epub"],
		[B, "Second.epub"],
	] as const)
		await place.save(fakeBook({ id, filename }), new Blob(["text"]));
});

const never = async (): Promise<LibraryBook | undefined> => {
	throw new Error("There was no need to ask");
};
const add = (files: File[], into?: string, choose = never) =>
	addFiles(place, files, () => {}, { into, choose });
const audioOf = async (id: string) =>
	(await place.list()).find((book) => book.id === id)?.audio;
const tracksOf = async (id: string) =>
	(await audioOf(id))?.files.map(({ filename }) => filename);

describe("whose an audiobook is", () => {
	test("the book it is left on, with its tracks in order", async () => {
		const { problems, alone } = await add(
			[file("10.mp3"), file("2.mp3"), file("1.mp3")],
			B,
		);
		expect(problems).toEqual([]);
		expect(alone).toBeUndefined();
		expect(await tracksOf(B)).toEqual(["1.mp3", "2.mp3", "10.mp3"]);
		expect(await (await place.extras?.read(B, "audio-3"))?.text()).toBe(
			"10.mp3",
		);
	});

	test("the book called the same", async () => {
		await add([file("Second.m4b"), file("First.m4b")]);
		expect(await tracksOf(A)).toEqual(["First.m4b"]);
		expect(await tracksOf(B)).toEqual(["Second.m4b"]);
	});

	test("the one somebody says, or none", async () => {
		const asked: string[][] = [];
		const answer = (id?: string) => async (files: File[]) => {
			asked.push(files.map(({ name }) => name));
			return (await place.list()).find((book) => book.id === id);
		};
		await add([file("x.mp3")], undefined, answer());
		expect(await tracksOf(A)).toBeUndefined();
		await add([file("x.mp3")], undefined, answer(A));
		expect(await tracksOf(A)).toEqual(["x.mp3"]);
		expect(asked).toEqual([["x.mp3"], ["x.mp3"]]);
	});

	test("nobody's while there are no books", async () => {
		place = memoryPlace();
		const { problems } = await add([file("x.mp3")]);
		expect(problems).toHaveLength(1);
		expect(problems[0]).toContain("x.mp3");
	});
});

describe("a text that follows the audio", () => {
	test("finds its book and its tracks by itself", async () => {
		const { problems } = await add([
			file("other.mp3", "not this one"),
			file("b.mp3"),
			file("a.mp3"),
			synced("second.json", B, [{ filename: "b.mp3" }, { filename: "a.mp3" }]),
			synced("first.json", A, [{ filename: "other.mp3" }]),
		]);
		expect(problems).toEqual([]);
		// The order it says, and not that of their names.
		expect(await tracksOf(B)).toEqual(["b.mp3", "a.mp3"]);
		expect((await audioOf(B))?.syncedText).toBe("synced-text.json");
		expect(await tracksOf(A)).toEqual(["other.mp3"]);
	});

	test("may come later, but only for its own audio", async () => {
		const silent = spyOn(console, "error").mockImplementation(() => {});
		expect((await add([synced("a.json", A)])).problems).toHaveLength(1);
		await add([file("x.mp3")], A);
		const cut = synced("a.json", A, [{ durationMs: 30_000 }]);
		expect((await add([cut])).problems).toHaveLength(1);
		expect((await audioOf(A))?.syncedText).toBeUndefined();
		const right = synced("a.json", A, [{ durationMs: 61_000 }]);
		expect((await add([right])).problems).toEqual([]);
		expect((await audioOf(A))?.syncedText).toBe("synced-text.json");
		// Another audiobook is not followed by the text of the one before.
		await add([file("y.mp3")], A);
		expect((await audioOf(A))?.syncedText).toBeUndefined();
		await expect(place.extras?.read(A, "synced-text.json")).rejects.toThrow();
		silent.mockRestore();
	});

	test("of a book that is not here, or not one at all, is told", async () => {
		const silent = spyOn(console, "error").mockImplementation(() => {});
		const { problems } = await add([
			synced("stranger.json", "c".repeat(64)),
			file("package.json", "{}"),
		]);
		silent.mockRestore();
		expect(problems.map((text) => text.match(/\w+\.json/)?.[0]).sort()).toEqual(
			["package.json", "stranger.json"],
		);
	});
});

test("what cannot be played leaves the audiobook there was", async () => {
	const silent = spyOn(console, "error").mockImplementation(() => {});
	await add([file("x.mp3")], A);
	const { problems } = await add([file("broken.mp3")], A);
	silent.mockRestore();
	expect(problems[0]).toContain("broken.mp3");
	expect(await tracksOf(A)).toEqual(["x.mp3"]);
});

test("a new one with fewer tracks leaves none of the others behind", async () => {
	await add([file("1.mp3"), file("2.mp3")], A);
	await add([file("whole.m4b")], A);
	expect(await tracksOf(A)).toEqual(["whole.m4b"]);
	await expect(place.extras?.read(A, "audio-2")).rejects.toThrow();
});

test("a place that keeps no audio does not take it", async () => {
	place = { ...place, extras: undefined };
	const { problems } = await add([file("x.mp3")], A);
	expect(problems).toHaveLength(1);
});
