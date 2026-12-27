import { ownStyles } from "@nanahoshi/ui/lib/page-around";
import type { CSSProperties } from "react";
import type { PageText } from "../../reader-module";
import type { ReaderMessage, WordMark } from "./messages";
import { needlessFurigana } from "./needless-furigana";
import { type Sentence, sentencesIn } from "./sentence";
import { fingerprint, keepKnownBook, readKnownBook } from "./words-store";

/** What the dictionary is asked at once. */
const MOST_SENTENCES = 800;
const MOST_CHARACTERS = 20_000;
/** Between pieces of a book, so that nobody else has to wait. */
const PAUSE = 300;
const ANSWER_TIME = 20_000;
/** After a failure. When they run out, the next page tries again. */
const RETRIES = [3_000, 10_000, 30_000];
const MOST_MARKS = 8;
/** Screens painted before and after the one there is: a whole book is too much. */
const SCREENS = 3;
const NAME = "reader-mark";
/** In words.css. */
const FURIGANA = `${NAME}-furigana`;

interface Mark extends Omit<WordMark, "keys"> {
	keys: Set<number>;
}

/** What a colour means, for whoever reads. */
export type Meaning = Required<Omit<WordMark, "keys">>;

export const COLOR_STYLES = ["background", "underline", "text"] as const;
export type ColorStyle = (typeof COLOR_STYLES)[number];

/** What whoever reads wants to see. */
export interface Wanted {
	colors: boolean;
	/** The colours that they do not want, by their `id`. */
	hidden: string[];
	style: ColorStyle;
	/** Without the furigana of the words that they know. */
	furigana: boolean;
}

/**
 * Paints the words of a book as a dictionary says. What is on screen is asked
 * first and then all the rest, so that the next pages come with their colours.
 */
export function wordColors(
	bookId: string,
	ask: (message: ReaderMessage) => void,
) {
	let wanted: Wanted | undefined;
	/** Start, end and key of every word, by the fingerprint of its sentence. */
	const known = new Map<number, number[]>();
	/** How they are read, by the same, if the dictionary says it. */
	const readings = new Map<number, string | undefined>();
	/** The keys of the ones that whoever reads knows. */
	let knownKeys = new Set<number>();
	const sentKeys = new Set<number>();
	/** Of the rest of the book, waiting to be asked. */
	const pending = new Map<number, string>();
	let marks: Mark[] = [];
	let page: { root: Element; text: PageText } | undefined;
	let sentences: Sentence[] = [];
	let rest: AsyncGenerator<Sentence[]> | undefined;
	let whole = false;
	let running = false;
	let loading: Promise<void> | undefined;
	let question = 0;
	let answered: ((answer?: Answer) => void) | undefined;
	let wake: (() => void) | undefined;
	let style: HTMLStyleElement | undefined;
	/** Where the text was the last time it was painted. */
	let paintedAt = { x: 0, y: 0 };

	const load = async () => {
		const book = await readKnownBook(bookId);
		if (!book) return;
		for (const [index, print] of book.sentences.entries()) {
			known.set(print, book.words[index] ?? []);
			readings.set(print, book.readings[index]);
		}
		whole = book.whole;
	};
	const keep = () =>
		keepKnownBook({
			id: bookId,
			at: Date.now(),
			whole,
			sentences: [...known.keys()],
			words: [...known.values()],
			readings: [...known.keys()].map((print) => readings.get(print)),
		});

	function look() {
		sentences = page ? sentencesIn(page.root) : [];
		paint();
		if (sentences.some(isMissing)) wake?.();
		void run();
	}
	const isMissing = ({ text }: Sentence) => !known.has(fingerprint(text));

	/** Tells the dictionary which words there are: the new ones, or all. */
	function sendKeys(all = false) {
		if (all) sentKeys.clear();
		const keys = new Set<number>();
		for (const words of known.values())
			for (let at = 2; at < words.length; at += 3) {
				const key = words[at] as number;
				if (!sentKeys.has(key)) keys.add(key);
			}
		if (keys.size === 0) return;
		for (const key of keys) sentKeys.add(key);
		ask({ type: "reader:keys", keys: [...keys] });
	}

	async function run() {
		if (running) return;
		running = true;
		let failures = 0;
		let asked = 0;
		try {
			await loading;
			while (page) {
				const piece = await nextPiece();
				if (piece.size === 0) break;
				const answer = await answerTo([...piece.values()]);
				if (answer?.words.length !== piece.size) {
					const wait = RETRIES[failures++];
					if (!wait) break;
					await pause(wait);
					continue;
				}
				failures = 0;
				asked++;
				for (const [index, print] of [...piece.keys()].entries()) {
					known.set(print, answer.words[index] as number[]);
					readings.set(print, answer.readings?.[index]?.join("\n"));
					pending.delete(print);
				}
				sendKeys();
				paint();
				await pause(PAUSE);
			}
		} finally {
			running = false;
			if (asked > 0) void keep();
		}
	}

	/** Sentences to ask, by fingerprint: the ones on screen before any other. */
	async function nextPiece() {
		const missing = sentences.filter(isMissing);
		if (missing.length > 0) {
			const visible = missing.filter(isOnScreen);
			return pieceOf(
				(visible.length > 0 ? visible : missing).map(
					({ text }) => [fingerprint(text), text] as const,
				),
			);
		}
		for (;;) {
			const piece = pieceOf(pending);
			if (whole || piece.size < pending.size) return piece;
			rest ??= restOfBook(page?.text);
			const next = await rest.next();
			if (next.done) {
				// Kept as whole only with everything answered: this is the last piece.
				whole = piece.size === 0;
				if (whole) void keep();
				return piece;
			}
			for (const sentence of next.value)
				if (isMissing(sentence))
					pending.set(fingerprint(sentence.text), sentence.text);
		}
	}

	function answerTo(texts: string[]) {
		return new Promise<Answer | undefined>((resolve) => {
			const timer = setTimeout(() => answered?.(), ANSWER_TIME);
			answered = (answer) => {
				clearTimeout(timer);
				answered = undefined;
				resolve(answer);
			};
			ask({ type: "reader:text", id: ++question, sentences: texts });
		});
	}

	function pause(time: number) {
		return new Promise<void>((resolve) => {
			const timer = setTimeout(done, time);
			function done() {
				clearTimeout(timer);
				wake = undefined;
				resolve();
			}
			wake = done;
		});
	}

	function paint() {
		clear();
		if (!page || !wanted || !("highlights" in CSS)) return;
		paintedAt = page.root.getBoundingClientRect();
		const ranges = new Map<string, StaticRange[]>();
		const add = (name: string, parts: StaticRange[]) => {
			const all = ranges.get(name) ?? [];
			all.push(...parts);
			ranges.set(name, all);
		};
		for (const sentence of nearby(page.root, sentences)) {
			const print = fingerprint(sentence.text);
			const words = known.get(print) ?? [];
			if (wanted.furigana)
				for (const { parts } of needlessFurigana(
					sentence,
					words,
					readings.get(print)?.split("\n"),
					knownKeys,
				))
					add(FURIGANA, parts());
			let last: { end: number; name: string } | undefined;
			for (let at = 0; wanted.colors && at < words.length; at += 3) {
				const [start, end, key] = words.slice(at, at + 3) as [
					number,
					number,
					number,
				];
				const index = marks.findIndex(({ keys }) => keys.has(key));
				const id = marks[index]?.id;
				if (index < 0 || (id && wanted.hidden.includes(id))) continue;
				// Two together of one colour have to look like two.
				const alone = `${NAME}-${index}`;
				const name =
					last?.end === start && last.name === alone ? `${alone}-next` : alone;
				add(name, sentence.parts(start, end));
				last = { end, name };
			}
		}
		for (const [name, all] of ranges) {
			const highlight = new Highlight();
			for (const range of all) highlight.add(range);
			// Under the tapped word and the one that is being heard.
			highlight.priority = -1;
			CSS.highlights.set(name, highlight);
		}
	}

	function writeStyle() {
		if (!page || !wanted) return;
		const { style: chosen } = wanted;
		const ink = getComputedStyle(page.root).color;
		const look = (color: string, second?: string) => ({
			// Chrome does not draw the line in vertical text: the letters say it too.
			...(isVertical(page?.root) && lookOf(color, "text", second)),
			...lookOf(color, chosen, second),
		});
		style ??= document.head.appendChild(document.createElement("style"));
		style.textContent = ownStyles(
			marks
				.flatMap(({ color }, index) => [
					ruleOf(`${NAME}-${index}`, look(color)),
					ruleOf(`${NAME}-${index}-next`, look(color, ink)),
				])
				.join("\n"),
		);
	}

	return {
		/** Follows the text of the page until the returned function is called. */
		show(surface: Element, text: PageText, wants: Wanted) {
			const root = surface.querySelector("[data-reader-renderer]") ?? surface;
			page = { root, text };
			wanted = wants;
			// The dictionary may have been opened again, or the page be of another colour.
			loading = (loading ?? load()).then(() => sendKeys(true));
			void loading.then(look);
			const observer = new MutationObserver(look);
			observer.observe(root, { childList: true, subtree: true });
			const follow = () => {
				const { x, y } = root.getBoundingClientRect();
				if (
					Math.abs(x - paintedAt.x) > window.innerWidth ||
					Math.abs(y - paintedAt.y) > window.innerHeight
				)
					paint();
			};
			const scrolls = { capture: true, passive: true };
			document.addEventListener("scroll", follow, scrolls);
			return () => {
				observer.disconnect();
				document.removeEventListener("scroll", follow, scrolls);
				page = undefined;
				sentences = [];
				wake?.();
				clear();
				style?.remove();
				style = undefined;
			};
		},
		/** The page of the dictionary was loaded again, and knows nothing. */
		again() {
			if (page) sendKeys(true);
		},
		/** Where the word of a letter starts and ends, if it was already asked. */
		wordAt(text: string, offset: number): [number, number] | undefined {
			const words = known.get(fingerprint(text)) ?? [];
			for (let at = 0; at < words.length; at += 3) {
				const [start, end] = words.slice(at, at + 2) as [number, number];
				if (start <= offset && offset < end) return [start, end];
			}
		},
		/** The words of the sentences of a question; none if it failed. */
		words(id: unknown, words: unknown, readings: unknown) {
			if (id !== question) return;
			answered?.(
				areWords(words)
					? { words, readings: areReadings(readings) ? readings : undefined }
					: undefined,
			);
		},
		/** They want to see something else. */
		want(wants: Wanted) {
			wanted = wants;
			writeStyle();
			paint();
		},
		/**
		 * Every colour, with the keys of the words that have it, and the keys of
		 * the known ones. Returns what the colours mean, unless nothing is shown.
		 */
		marks(given: unknown, keys: unknown): Meaning[] | undefined {
			if (!page || !Array.isArray(given)) return undefined;
			knownKeys = new Set(Array.isArray(keys) ? keys : []);
			marks = given
				.slice(0, MOST_MARKS)
				.filter(
					({ color, keys }) =>
						typeof color === "string" &&
						CSS.supports("color", color) &&
						Array.isArray(keys),
				)
				.map(({ color, keys, name, id }) => ({
					color,
					keys: new Set(keys),
					...(typeof name === "string" && typeof id === "string"
						? { name, id }
						: {}),
				}));
			writeStyle();
			paint();
			return marks.flatMap(({ id, name, color }) =>
				id && name ? [{ id, name, color }] : [],
			);
		},
	};
}

export type WordColors = ReturnType<typeof wordColors>;

interface Answer {
	words: number[][];
	readings?: string[][];
}

/**
 * How a word of a colour looks. The second of two together gets the colour of
 * the text too, `ink`, and looks a little different.
 */
export function lookOf(
	color: string,
	style: ColorStyle,
	ink?: string,
): CSSProperties {
	const mix = (part: number, other: string) =>
		`color-mix(in srgb, ${color} ${part}%, ${other})`;
	if (style === "underline")
		return {
			textDecoration: `underline 2px ${ink ? mix(50, "transparent") : color}`,
			textUnderlineOffset: ".18em",
		};
	if (style === "text") return { color: ink ? mix(60, ink) : color };
	return { color, backgroundColor: mix(ink ? 26 : 14, "transparent") };
}

const isVertical = (root?: Element) =>
	!!root && getComputedStyle(root).writingMode.startsWith("vertical");

const ruleOf = (name: string, look: CSSProperties) =>
	`::highlight(${name}) { ${Object.entries(look)
		.map(
			([property, value]) =>
				`${property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}: ${value};`,
		)
		.join(" ")} }`;

function clear() {
	if (!("highlights" in CSS)) return;
	for (const name of [...CSS.highlights.keys()])
		if (name.startsWith(NAME)) CSS.highlights.delete(name);
}

function pieceOf(sentences: Iterable<readonly [number, string]>) {
	const piece = new Map<number, string>();
	let characters = 0;
	for (const [print, text] of sentences) {
		characters += text.length;
		if (piece.size === MOST_SENTENCES || characters > MOST_CHARACTERS) break;
		piece.set(print, text);
	}
	return piece;
}

/** Of a text that scrolls, the sentences around the screen. */
function nearby(root: Element, sentences: Sentence[]) {
	if (root.getAttribute("data-reader-renderer") !== "text-scroll")
		return sentences;
	const vertical = isVertical(root);
	/** How many screens after this one a sentence is; less than 0, before. */
	const screens = ({ text, range }: Sentence) => {
		const box = range(0, text.length)?.getBoundingClientRect();
		if (!box) return 0;
		return vertical
			? (window.innerWidth - box.right) / window.innerWidth
			: box.top / window.innerHeight;
	};
	// They come in order, so few have to be measured.
	const firstAfter = (limit: number) => {
		let low = 0;
		let high = sentences.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if (screens(sentences[middle] as Sentence) < limit) low = middle + 1;
			else high = middle;
		}
		return low;
	};
	return sentences.slice(firstAfter(-SCREENS), firstAfter(1 + SCREENS));
}

function isOnScreen({ text, range }: Sentence) {
	const box = range(0, text.length)?.getBoundingClientRect();
	return (
		box !== undefined &&
		box.right > 0 &&
		box.bottom > 0 &&
		box.left < window.innerWidth &&
		box.top < window.innerHeight
	);
}

/** Part by part: first what comes after the one on the page. */
async function* restOfBook(text: PageText | undefined) {
	if (!text?.lazyBook) {
		if (text?.html) yield sentencesOf(text.html);
		return;
	}
	const { lazyBook } = text;
	const { sections } = lazyBook.data;
	const current = sections.findIndex(({ reference }) =>
		document.getElementById(reference),
	);
	for (let turn = 0; turn < sections.length; turn++) {
		const index = (Math.max(current, 0) + turn) % sections.length;
		try {
			const { elementHtml, objectUrls } = await lazyBook.loadSection(index, 0);
			for (const url of objectUrls) URL.revokeObjectURL(url);
			yield sentencesOf(elementHtml);
		} catch {
			// The reader says it when somebody gets there.
		}
	}
}

/** In a document of its own, where nothing is loaded or run. */
const sentencesOf = (html: string) =>
	sentencesIn(new DOMParser().parseFromString(html, "text/html").body);

function areWords(words: unknown): words is number[][] {
	return (
		Array.isArray(words) &&
		words.every(
			(all) =>
				Array.isArray(all) &&
				all.length % 3 === 0 &&
				all.every((number) => Number.isSafeInteger(number) && number >= 0),
		)
	);
}

const areReadings = (readings: unknown): readings is string[][] =>
	Array.isArray(readings) &&
	readings.every(
		(all) =>
			Array.isArray(all) && all.every((reading) => typeof reading === "string"),
	);
