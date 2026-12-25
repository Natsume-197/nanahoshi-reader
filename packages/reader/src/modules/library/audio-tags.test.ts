import { expect, spyOn, test } from "bun:test";
import { readTags } from "./audio-tags";

const u32 = (...numbers: number[]) => {
	const view = new DataView(new ArrayBuffer(numbers.length * 4));
	for (const [index, number] of numbers.entries())
		view.setUint32(index * 4, number);
	return new Uint8Array(view.buffer);
};
const letters = (text: string) =>
	Uint8Array.from(text, (letter) => letter.charCodeAt(0));
const join = (...parts: Uint8Array[]) =>
	new Uint8Array(parts.flatMap((part) => [...part]));
const box = (name: string, ...parts: Uint8Array[]) => {
	const body = join(...parts);
	return join(u32(body.length + 8), letters(name), body);
};

const SECOND = 1000;
const TITLES = ["One", "Two"];
/** A text of a chapter is its length, in two bytes, and its letters. */
const texts = join(
	...TITLES.map((title) =>
		join(Uint8Array.of(0, title.length), letters(title)),
	),
);

function track(
	id: number,
	kind: string,
	format: string,
	durations: number[],
	sizes: number[],
	at: number[],
	...more: Uint8Array[]
) {
	const total = durations.reduce((sum, it) => sum + it, 0);
	return box(
		"trak",
		box("tkhd", u32(1, 0, 0, id, 0, total), new Uint8Array(60)),
		...more,
		box(
			"mdia",
			box("mdhd", u32(0, 0, 0, SECOND, total, 0)),
			box("hdlr", u32(0, 0), letters(kind), new Uint8Array(13)),
			box(
				"minf",
				box(
					"stbl",
					box("stsd", u32(0, 1), box(format, u32(0, 1), new Uint8Array(20))),
					box(
						"stts",
						u32(0, durations.length),
						...durations.map((it) => u32(1, it)),
					),
					box("stsc", u32(0, 1, 1, 1, 1)),
					box("stsz", u32(0, 0, sizes.length, ...sizes)),
					box("stco", u32(0, at.length, ...at)),
				),
			),
		),
	);
}

/** An audiobook of a minute, with the names of its two chapters after the sound. */
function audiobook(where: "in the box" | "loose") {
	const sound = new Uint8Array(32).fill(7);
	const start = box("ftyp", letters("M4B "), u32(0));
	const moov = (soundAt: number) =>
		box(
			"moov",
			box("mvhd", u32(0, 0, 0, SECOND, 60 * SECOND), new Uint8Array(80)),
			track(
				1,
				"soun",
				"mp4a",
				[60 * SECOND],
				[sound.length],
				[soundAt],
				box("tref", box("chap", u32(2))),
			),
			track(
				2,
				"text",
				"text",
				[20 * SECOND, 40 * SECOND],
				TITLES.map((title) => title.length + 2),
				[soundAt + sound.length, soundAt + sound.length + 5],
			),
			box(
				"udta",
				box(
					"meta",
					u32(0),
					box("hdlr", u32(0, 0), letters("mdir"), new Uint8Array(13)),
					box(
						"ilst",
						box("\xa9alb", box("data", u32(1, 0), letters("A book"))),
					),
				),
			),
		);
	const soundAt = start.length + moov(0).length + 8;
	return new Blob([
		start,
		moov(soundAt),
		...(where === "loose"
			? [box("mdat", sound), texts, new Uint8Array(20).fill(200)]
			: [box("mdat", sound, texts)]),
	]);
}

const say = async (file: Blob) => {
	const tags = await readTags(file);
	return {
		title: tags?.common.album,
		chapters: tags?.format.chapters?.map(({ title, start, timeScale }) => [
			title,
			start / (timeScale ?? 1),
		]),
	};
};

const BOOK = {
	title: "A book",
	chapters: [
		["One", 0],
		["Two", 20],
	],
};

test("a file tells its title and its chapters", async () => {
	expect(await say(audiobook("in the box"))).toEqual(BOOK);
});

test("the chapters are found even if they are loose after the sound", async () => {
	expect(await say(audiobook("loose"))).toEqual(BOOK);
});

test("a file that cannot be understood says nothing, and does not fail", async () => {
	const complain = spyOn(console, "error").mockImplementation(() => {});
	try {
		const cut = audiobook("loose").slice(0, 90);
		for (const file of [cut, new Blob(["not a sound"]), new Blob([])])
			expect(await readTags(file)).toBeUndefined();
		expect(complain).toHaveBeenCalledTimes(3);
	} finally {
		complain.mockRestore();
	}
});
