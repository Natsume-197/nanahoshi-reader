import { describe, expect, spyOn, test } from "bun:test";
import { openZip } from "@reader/parser/zip";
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
		const copy = await writeBackup(place);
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
		const zip = await openZip(await writeBackup(await library()));
		expect(zip.names()).toEqual([
			"library.json",
			"books/夜の駅.epub",
			"covers/1.jpg",
			"books/夜の駅 (2).epub",
		]);
	});

	test("a book already here keeps the page it was read to last", async () => {
		const place = await library();
		const copy = await writeBackup(place);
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
		const copy = await writeBackup(place, [part]);
		expect(await restoreBackup(place, copy, ignore, [part])).toMatchObject({
			complete: true,
		});
		expect(restored).toEqual(["what was read"]);
		// An app without it, and a copy from before it.
		await restoreBackup(place, copy, ignore);
		await restoreBackup(place, await writeBackup(place), ignore, [part]);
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
