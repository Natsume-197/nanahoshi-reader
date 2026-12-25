import { expect, test } from "bun:test";
import { goneThrough, libraryBooks } from "./library-host";
import { fakeBook, memoryPlace } from "./memory-place";
import { nextListening, openAudiobook } from "./open-audiobook";

const audio = {
	title: "Heard",
	authors: [],
	narrators: ["Somebody"],
	files: [
		{ name: "audio-1", filename: "1.mp3", duration: 10, size: 1 },
		{ name: "audio-2", filename: "2.mp3", duration: 20, size: 1 },
	],
	chapters: [{ title: "One", startTime: 0, endTime: 30 }],
	syncedText: "synced-text.json",
	addedAt: 1,
};

async function placeWithAudio() {
	const place = memoryPlace();
	const book = fakeBook({ authors: ["Author"] });
	await place.save(book, new Blob(["text"]));
	await place.extras?.save(
		{ id: book.id, audio },
		{
			"audio-1": new Blob(["one"]),
			"audio-2": new Blob(["two"]),
			"synced-text.json": new Blob(['{"cues":[],"createdAt":"now"}']),
		},
	);
	return { place, book };
}

test("the player gets the audio of a book, and its place is kept with it", async () => {
	const { place, book } = await placeWithAudio();
	const open = await openAudiobook(place, book);
	if (!open) throw new Error("It has audio");
	expect(open.audiobook).toMatchObject({
		uuid: "book:audio",
		title: "Heard",
		duration: 30,
		// Said by the book when the audio does not.
		authors: [{ name: "Author" }],
		narrators: [{ name: "Somebody" }],
		audioFiles: [
			{ index: 0, duration: 10 },
			{ index: 1, duration: 20 },
		],
	});
	const second = await fetch(open.source.trackUrl("book:audio", 1));
	expect(await second.text()).toBe("two");
	expect(await open.source.loadProgress("book:audio")).toBeUndefined();
	await open.source.saveProgress({
		bookUuid: "book:audio",
		currentTimeSeconds: 12,
		durationSeconds: 30,
		playbackRate: 1.5,
		status: "listening",
	});
	const again = await openAudiobook(place, book);
	expect(await again?.source.loadProgress("book:audio")).toEqual({
		currentTimeSeconds: 12,
		playbackRate: 1.5,
	});
	expect(
		await open.readListen?.getSession({ pairUuid: "book", ebookUuid: "book" }),
	).toMatchObject({
		pair: { audiobookUuid: "book:audio" },
		alignment: { cues: [] },
	});
	open.close();
	again?.close();
});

test("a book without audio has nothing to open", async () => {
	const place = memoryPlace();
	await place.save(fakeBook(), new Blob(["text"]));
	expect(await openAudiobook(place, fakeBook())).toBeUndefined();
});

test("how far it was heard keeps when it was finished, and when it moved", () => {
	const update = { bookUuid: "x", durationSeconds: 100 };
	const first = nextListening(
		undefined,
		{ ...update, currentTimeSeconds: 96, status: "completed" },
		10,
	);
	expect(first).toMatchObject({ finished: true, finishedAt: 10 });
	const speed = nextListening(first, { bookUuid: "x", playbackRate: 2 }, 20);
	expect(speed).toMatchObject({
		seconds: 96,
		speed: 2,
		modifiedAt: 10,
		finishedAt: 10,
	});
	expect(
		nextListening(
			speed,
			{ ...update, currentTimeSeconds: 1, status: "listening" },
			30,
		),
	).toEqual({
		seconds: 1,
		duration: 100,
		speed: 2,
		modifiedAt: 30,
		finished: false,
	});
});

test("the shelf tells the last thing done, and statistics know both", async () => {
	const { place } = await placeWithAudio();
	const listening = {
		seconds: 15,
		duration: 30,
		modifiedAt: 20,
		finished: false,
	};
	await place.save({
		id: "book",
		listening,
		progress: {
			exploredCharCount: 10,
			bookCharCount: 100,
			modifiedAt: 10,
			finished: false,
		},
	});
	const [book] = await place.list();
	if (!book) throw new Error("It is there");
	expect(goneThrough(book)).toMatchObject({ medium: "listening", share: 0.5 });
	expect(
		goneThrough({ ...book, listening: { ...listening, modifiedAt: 5 } }),
	).toMatchObject({ medium: "reading", share: 0.1 });
	expect(await libraryBooks(place)()).toMatchObject([
		{ id: "book" },
		{ id: "book:audio", mediaType: "audiobook" },
	]);
});
