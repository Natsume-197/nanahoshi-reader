import { describe, expect, test } from "bun:test";
import {
	libraryBooks,
	libraryHost,
	libraryProgress,
	readShare,
} from "./library-host";
import { fakeBook, memoryPlace } from "./memory-place";

const at = (exploredCharCount: number, modifiedAt: number) => ({
	exploredCharCount,
	modifiedAt,
	bookCharCount: 100,
	status: "reading" as const,
});
const now = { keepalive: false };

async function placeWithBook() {
	const place = memoryPlace();
	await place.save(fakeBook(), new Blob(["text"]));
	return place;
}
const kept = async (place: Awaited<ReturnType<typeof placeWithBook>>) =>
	(await place.list())[0]?.progress;

describe("the page of each book", () => {
	test("is kept, and an older one never replaces it", async () => {
		const place = await placeWithBook();
		const store = libraryProgress(place);
		await store.save("book", at(40, 20), now);
		await store.save("book", at(10, 15), now);
		expect(await store.load("book", {})).toMatchObject({
			exploredCharCount: 40,
			finished: false,
		});
	});

	test("a book marked as finished stays so when its reader closes", async () => {
		const place = await placeWithBook();
		const store = libraryProgress(place);
		await store.save("book", { ...at(100, 20), status: "completed" }, now);
		// What the reader says on its way out: no new place, or the one before.
		await store.save("book", { bookCharCount: 100, status: "reading" }, now);
		await store.save("book", at(40, 19), now);
		expect(await kept(place)).toMatchObject({ finished: true });
		// Reading it again does begin it again.
		await store.save("book", at(5, 30), now);
		expect(await kept(place)).toMatchObject({ finished: false });
	});

	test("remembers when it was finished, while it is", async () => {
		const place = await placeWithBook();
		const store = libraryProgress(place);
		const finishedAt = async () => (await libraryBooks(place)())[0]?.finishedAt;
		await store.save("book", at(40, 10), now);
		expect(await finishedAt()).toBeUndefined();
		await store.save("book", { ...at(95, 20), status: "completed" }, now);
		await store.save("book", { ...at(99, 30), status: "completed" }, now);
		expect(await finishedAt()).toBe(20);
		await store.save("book", at(5, 40), now);
		expect(await finishedAt()).toBeUndefined();
		// Kept before the date was: the last time it was read will do.
		const progress = { ...at(99, 50), finished: true };
		await place.save({ id: "book", progress });
		expect(await finishedAt()).toBe(50);
	});

	test("saving late does not bring back a removed book", async () => {
		const place = await placeWithBook();
		await place.remove("book");
		await libraryProgress(place).save("book", at(40, 20), now);
		expect(await place.list()).toEqual([]);
	});

	test("a share is only told once somebody begins", () => {
		const progress = { bookCharCount: 200, modifiedAt: 1, finished: false };
		expect(readShare(undefined)).toBeUndefined();
		expect(readShare({ ...progress, exploredCharCount: 0 })).toBeUndefined();
		expect(readShare({ ...progress, exploredCharCount: 50 })).toBe(0.25);
		expect(readShare({ ...progress, exploredCharCount: 900 })).toBe(1);
	});
});

test("opening a book moves it to the front of the shelf", async () => {
	const place = await placeWithBook();
	const file = await libraryHost(place).openFile(
		{ id: "book", filename: "book.epub" },
		{},
	);
	expect(await file.blob?.text()).toBe("text");
	expect((await place.list())[0]?.openedAt).toBeGreaterThan(0);
});

test("a book has the same cover each time it is asked for", async () => {
	const place = memoryPlace();
	await place.save(fakeBook({ cover: new Blob(["a"]) }), new Blob(["text"]));
	const books = libraryBooks(place);
	const [first] = await books();
	expect(first?.cover).toStartWith("blob:");
	expect(await books()).toEqual([first as never]);
});
