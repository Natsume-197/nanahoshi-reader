import { epubBook } from "@nanahoshi/test-utils/books";
import { bookFile } from "./kit";

/**
 * A language only these checks speak: each letter is a level of the sound, and
 * the model that understands it is made here too, in a few hundred bytes. All
 * the rest is the real thing: decoding, listening, aligning and following.
 */
const LETTERS = [
	..."あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわ",
];
const RATE = 16_000;
/** What the model hears at once: 20 ms. */
const FRAME = 320;
const LETTER_FRAMES = 12;
const PAUSE_FRAMES = 40;
const level = (letter: number) => 0.1 + letter * 0.018;

/** Always the same ones, and none like another. */
let seed = 7;
const random = (below: number) => {
	seed = (seed * 48271) % 2147483647;
	return seed % below;
};
const sentences = (count: number) =>
	Array.from({ length: count }, () =>
		Array.from({ length: 12 }, () => LETTERS[random(LETTERS.length)]).join(""),
	);

const spokenBook = (title: string, chapters: string[][], language?: string) =>
	bookFile(
		`${title}.epub`,
		epubBook({
			title,
			language,
			chapters: chapters.map((sentences, index) => ({
				title: `${index + 1}`,
				body: sentences.map((sentence) => `${sentence}。`),
			})),
		}),
	);

export const lines = [sentences(10), sentences(10)];
export const spoken = spokenBook("ことば", lines);
/** Another book, and one in a language nobody understands. */
export const other = spokenBook("べつ", [sentences(20)]);
export const foreign = spokenBook("Livre", [["Bonjour", "Au revoir"]], "fr");

/** One file for each chapter. */
export const voice = lines.map((sentences, index) =>
	bookFile(`voice ${index + 1}.wav`, say(sentences)),
);

function say(sentences: string[]): Uint8Array {
	const levels: number[] = [];
	const add = (level: number, frames: number) =>
		levels.push(...Array<number>(frames).fill(level));
	for (const sentence of sentences) {
		add(0, PAUSE_FRAMES);
		for (const letter of sentence) {
			add(level(LETTERS.indexOf(letter)), LETTER_FRAMES - 4);
			add(0, 4);
		}
	}
	// The real model hears everything more than a second late, and it is told so.
	add(0, 100);
	const samples = new Int16Array(levels.length * FRAME);
	for (const [index, level] of levels.entries())
		samples.fill(level * 32767, index * FRAME, (index + 1) * FRAME);
	const data = new Uint8Array(samples.buffer);
	const header = new Uint8Array(44);
	const view = new DataView(header.buffer);
	const text = (at: number, value: string) =>
		header.set(new TextEncoder().encode(value), at);
	text(0, "RIFF");
	view.setUint32(4, 36 + data.length, true);
	text(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, RATE, true);
	view.setUint32(28, RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	text(36, "data");
	view.setUint32(40, data.length, true);
	return Buffer.concat([header, data]);
}

export const vocabulary = [...LETTERS, "<blk>"]
	.map((token, index) => `${token} ${index}`)
	.join("\n");

/** The level of each frame, and how far it is from that of every letter. */
export const model = (() => {
	const levels = [...LETTERS.map((_, index) => level(index)), 0];
	const nodes = [
		node("AveragePool", ["audio"], "mean", [
			ints("kernel_shape", [FRAME]),
			ints("strides", [FRAME]),
		]),
		node("Transpose", ["mean"], "frames", [ints("perm", [0, 2, 1])]),
		node("Sub", ["frames", "levels"], "far"),
		node("Mul", ["far", "far"], "square"),
		node("Mul", ["square", "sharpness"], "score"),
		node("LogSoftmax", ["score"], "heard", [int("axis", -1)]),
	];
	const graph = message(
		...nodes.map((node) => field(1, node)),
		field(2, "letters"),
		field(5, tensor("levels", [levels.length], levels)),
		field(5, tensor("sharpness", [1], [-60_000])),
		field(11, value("audio", [1, 1, "samples"])),
		field(12, value("heard", [1, "count", levels.length])),
	);
	return Buffer.from(
		message(
			field(1, 8),
			field(7, graph),
			field(8, message(field(1, ""), field(2, 17))),
		),
	);
})();

/** Just enough of the format of ONNX files, which is that of Protocol Buffers. */
function varint(value: number): number[] {
	let rest = BigInt.asUintN(64, BigInt(value));
	const bytes: number[] = [];
	for (; rest > 127n; rest >>= 7n) bytes.push(Number(rest & 127n) | 128);
	return [...bytes, Number(rest)];
}
function field(id: number, value: number | string | Uint8Array): Uint8Array {
	if (typeof value === "number")
		return Uint8Array.from([...varint(id << 3), ...varint(value)]);
	const bytes =
		typeof value === "string" ? new TextEncoder().encode(value) : value;
	return message(
		Uint8Array.from([...varint((id << 3) | 2), ...varint(bytes.length)]),
		bytes,
	);
}
function message(...fields: Uint8Array[]): Uint8Array {
	return Uint8Array.from(Buffer.concat(fields));
}
function node(
	operation: string,
	inputs: string[],
	output: string,
	attributes: Uint8Array[] = [],
) {
	return message(
		...inputs.map((input) => field(1, input)),
		field(2, output),
		field(3, output),
		field(4, operation),
		...attributes.map((attribute) => field(5, attribute)),
	);
}
function int(name: string, value: number) {
	return message(field(1, name), field(3, value), field(20, 2));
}
function ints(name: string, values: number[]) {
	return message(
		field(1, name),
		...values.map((value) => field(8, value)),
		field(20, 7),
	);
}
function tensor(name: string, shape: number[], values: number[]) {
	return message(
		...shape.map((size) => field(1, size)),
		field(2, 1),
		field(8, name),
		field(9, new Uint8Array(Float32Array.from(values).buffer)),
	);
}
function value(name: string, shape: (number | string)[]) {
	const sizes = shape.map((size) =>
		field(1, message(field(typeof size === "number" ? 1 : 2, size))),
	);
	const type = message(field(1, 1), field(2, message(...sizes)));
	return message(field(1, name), field(2, message(field(1, type))));
}
