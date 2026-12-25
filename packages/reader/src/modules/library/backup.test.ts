import { describe, expect, spyOn, test } from "bun:test";
import { openZip } from "@nanahoshi/parser/zip";
import { restoreBackup, writeBackup } from "./backup";
import { fakeBook, memoryPlace } from "./memory-place";
import { writeZip } from "./zip-writer";

const progress = (modifiedAt: number) => ({
	exploredCharCount: modifiedAt,
	bookCharCount: 100,
	modifiedAt,
	finished: false,
});
const ignore = () => {};

async function library() {
	const place = memoryPlace();
	await place.save(
		fakeBook({
			id: "a",
			filename: "夜の駅.epub",
			authors: ["Somebody"],
			openedAt: 7,
			progress: progress(20),
			cover: new Blob(["picture"], { type: "image/jpeg" }),
		}),
		new Blob(["one!"]),
	);
	await place.save(
		fakeBook({ id: "b", filename: "夜の駅.epub" }),
		new Blob(["two!"]),
	);
	return place;
}

describe("a copy of the library", () => {
	test("brings everything back somewhere else", async () => {
		const place = await library();
		const { copy } = await writeBackup(place);
		const other = memoryPlace();
		expect(await restoreBackup(other, copy, ignore)).toMatchObject({
			books: [{ id: "a" }, { id: "b" }],
			complete: true,
		});

		const [a, b] = await other.list();
		const [original] = await place.list();
		expect({ ...a, cover: undefined }).toEqual({
			...original,
			id: "a",
			cover: undefined,
		});
		expect(await a?.cover?.text()).toBe("picture");
		expect(b?.progress).toBeUndefined();
		expect(await (await other.read("a")).text()).toBe("one!");
		expect(await (await other.read("b")).text()).toBe("two!");
	});

	test("holds two files called the same, with names to open them by hand", async () => {
		const zip = await openZip((await writeBackup(await library())).copy);
		expect(zip.names()).toEqual([
			"library.json",
			"books/夜の駅.epub",
			"covers/1.jpg",
			"books/夜の駅 (2).epub",
		]);
	});

	test("a book already here keeps the page it was read to last", async () => {
		const place = await library();
		const { copy } = await writeBackup(place);
		await place.save({ id: "a", progress: progress(50) });
		await restoreBackup(place, copy, ignore);
		expect((await place.list())[0]?.progress?.exploredCharCount).toBe(50);
		await place.save({ id: "a", progress: progress(10) });
		await restoreBackup(place, copy, ignore);
		expect((await place.list())[0]?.progress?.exploredCharCount).toBe(20);
	});

	test("takes along what else the app keeps, and says if that is broken", async () => {
		const place = await library();
		const restored: string[] = [];
		const part = {
			name: "sessions",
			copy: async () => "what was read",
			restore: async (copy: string) => void restored.push(copy),
		};
		const { copy } = await writeBackup(place, [part]);
		expect(await restoreBackup(place, copy, ignore, [part])).toMatchObject({
			complete: true,
		});
		expect(restored).toEqual(["what was read"]);
		// An app without it, and a copy from before it.
		await restoreBackup(place, copy, ignore);
		await restoreBackup(place, (await writeBackup(place)).copy, ignore, [part]);
		expect(restored).toHaveLength(1);

		const silent = spyOn(console, "error").mockImplementation(() => {});
		const broken = { ...part, restore: () => Promise.reject(new Error("No")) };
		const { books, complete } = await restoreBackup(place, copy, ignore, [
			broken,
		]);
		silent.mockRestore();
		expect(books).toHaveLength(2);
		expect(complete).toBe(false);
	});

	test("brings the audiobooks, with the text that follows them", async () => {
		const place = await library();
		const audio = {
			title: "Heard",
			authors: ["Somebody"],
			narrators: [],
			cover: new Blob(["square"], { type: "image/jpeg" }),
			files: [
				{ name: "audio-1", filename: "disc.mp3", duration: 10, size: 5 },
				{ name: "audio-2", filename: "disc.mp3", duration: 20, size: 6 },
			],
			chapters: [{ title: null, startTime: 0, endTime: 30 }],
			syncedText: "synced-text.json",
			addedAt: 3,
		};
		const listening = (modifiedAt: number) => ({
			seconds: modifiedAt,
			duration: 30,
			modifiedAt,
			finished: false,
		});
		await place.extras?.save(
			{ id: "a", audio, listening: listening(12) },
			{
				"audio-1": new Blob(["first"]),
				"audio-2": new Blob(["second"]),
				"synced-text.json": new Blob(["{}"]),
			},
		);
		const { copy, withoutAudio } = await writeBackup(place);
		expect(withoutAudio).toBe(false);
		expect((await openZip(copy)).names()).toContain("audio/1/disc (2).mp3");

		// In an empty library, and in one where the book already was.
		const other = memoryPlace();
		await place.extras?.save(
			{ id: "a", audio: undefined, listening: listening(20) },
			{ "audio-1": null, "audio-2": null, "synced-text.json": null },
		);
		for (const [target, seconds] of [
			[other, 12],
			[place, 20],
		] as const) {
			await restoreBackup(target, copy, ignore);
			const [book] = await target.list();
			expect({ ...book?.audio, cover: undefined }).toEqual({
				...audio,
				cover: undefined,
			});
			expect(await book?.audio?.cover?.text()).toBe("square");
			expect(book?.listening?.seconds).toBe(seconds);
			const second = await target.extras?.read("a", "audio-2");
			expect(await second?.text()).toBe("second");
			expect(second?.type).toBe("audio/mpeg");
			const text = await target.extras?.read("a", "synced-text.json");
			expect(await text?.text()).toBe("{}");
		}
	});

	test("goes without the audio when only the books fit", async () => {
		const place = await library();
		await place.extras?.save(
			{
				id: "a",
				audio: {
					title: "",
					authors: [],
					narrators: [],
					files: [
						{ name: "audio-1", filename: "x.mp3", duration: 1, size: 5e9 },
					],
					chapters: [],
					addedAt: 3,
				},
			},
			{ "audio-1": new Blob(["long"]) },
		);
		const { copy, withoutAudio } = await writeBackup(place);
		expect(withoutAudio).toBe(true);
		const other = memoryPlace();
		const { books, complete } = await restoreBackup(other, copy, ignore);
		expect(books).toHaveLength(2);
		expect(complete).toBe(true);
		expect((await other.list())[0]?.audio).toBeUndefined();
	});

	test("any other ZIP is refused, and nothing is added", async () => {
		const place = memoryPlace();
		const other = await writeZip([{ name: "a.txt", blob: new Blob(["a"]) }]);
		await expect(restoreBackup(place, other, ignore)).rejects.toThrow();
		expect(await place.list()).toEqual([]);
	});
});

test("the checksums of the ZIP are right, so other programs accept it", async () => {
	const bytes = crypto.getRandomValues(new Uint8Array(50_000));
	const zip = await writeZip([{ name: "a.bin", blob: new Blob([bytes]) }]);
	const view = new DataView(await zip.arrayBuffer());
	expect(view.getUint32(14, true)).toBe(Bun.hash.crc32(bytes));
	expect(view.getUint32(18, true)).toBe(bytes.length);
});
