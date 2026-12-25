import { expect, test } from "bun:test";
import { describe as describeAudio, type Track } from "./read-audio";

const track = (
	filename: string,
	duration: number,
	common: object = {},
	chapters?: { title: string; start: number; timeScale?: number }[],
): Track =>
	({
		filename,
		duration,
		size: 1,
		tags: { common, format: { chapters } },
	}) as Track;

test("one file with marks has them as chapters", () => {
	expect(
		describeAudio([
			track(
				"book.m4b",
				100,
				{
					album: "雪国",
					title: "A part",
					artist: "川端康成",
					composers: ["Narrator"],
				},
				[
					{ title: "One", start: 20_000, timeScale: 10_000 },
					{ title: "", start: 400_000, timeScale: 10_000 },
					{ title: "Beyond the end", start: 2_000_000, timeScale: 10_000 },
				],
			),
		]),
	).toEqual({
		title: "雪国",
		authors: ["川端康成"],
		narrators: ["Narrator"],
		chapters: [
			{ title: "One", startTime: 0, endTime: 40 },
			{ title: null, startTime: 40, endTime: 100 },
		],
	});
});

test("several files are a chapter each, one after another", () => {
	expect(
		describeAudio([
			track("01.mp3", 10, { title: "Start" }),
			{ filename: "02 - End.mp3", duration: 5, size: 1 },
		]),
	).toMatchObject({
		title: "",
		chapters: [
			{ title: "Start", startTime: 0, endTime: 10 },
			{ title: "02 - End", startTime: 10, endTime: 15 },
		],
	});
});

test("one that says nothing has no title nor chapters", () => {
	expect(describeAudio([track("My book.mp3", 10)])).toEqual({
		title: "",
		authors: [],
		narrators: [],
		chapters: [],
	});
});
