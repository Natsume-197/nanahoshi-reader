/** Longer than any real sentence: what surrounds the tapped word is enough. */
const LONGEST = 400;
const JAPANESE =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々〆]/u;
/** Where one ends, with the brackets that close after it. */
const SENTENCE_END = /[。．！？!?…]+[」』）)】〉》”"’']*|\n+/gu;

export interface TappedSentence {
	text: string;
	/** Of the tapped character, in `text`. */
	offset: number;
	/** A stretch of `text`, on the page. */
	range(start: number, end: number): Range | undefined;
	/** The same stretch in pieces, without the furigana in between. */
	parts(start: number, end: number): StaticRange[];
}

/** The sentence around the Japanese character that is right under a point. */
export function sentenceAtPoint(
	x: number,
	y: number,
): TappedSentence | undefined {
	const touched = characterAtPoint(x, y);
	return touched && sentenceAround(touched.node, touched.offset);
}

/** The nearest letter may be far from the finger, at the end of a line. */
function characterAtPoint(x: number, y: number) {
	const caret = document.caretPositionFromPoint?.(x, y);
	const range = caret ? undefined : document.caretRangeFromPoint?.(x, y);
	const node = caret?.offsetNode ?? range?.startContainer;
	const near = caret?.offset ?? range?.startOffset ?? 0;
	if (!(node instanceof Text)) return;
	for (const offset of [near, near - 1]) {
		if (!JAPANESE.test(characterOf(node.data, offset))) continue;
		const character = document.createRange();
		character.setStart(node, offset);
		character.setEnd(node, offset + 1);
		for (const box of character.getClientRects())
			if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)
				return { node, offset };
	}
}

/** Also from the second half of a character that takes two. */
function characterOf(text: string, offset: number) {
	const second = /[\uDC00-\uDFFF]/.test(text[offset] ?? "");
	return String.fromCodePoint(text.codePointAt(offset - Number(second)) ?? 0);
}

export function sentenceAround(
	node: Text,
	offset: number,
): TappedSentence | undefined {
	const read = readText(blockOf(node));
	const own = read.pieces.find((piece) => piece.node === node);
	if (!own) return;
	const at = own.start + offset;
	const [first, last] =
		stretchesOf(read.whole).find(([start, end]) => at >= start && at < end) ??
		[];
	if (first === undefined || last === undefined) return;
	const start = Math.max(first, at - LONGEST / 2);
	const cut = sentenceBetween(read, start, last);
	return cut && { ...cut, offset: at - cut.start };
}

/** A sentence of some text, that may be on the page or not. */
export interface Sentence extends Omit<TappedSentence, "offset"> {
	/** Where it is in all of the text. */
	start: number;
	/** What is written small over its words. */
	furigana(): Furigana[];
}

export interface Furigana {
	/** The stretch of the sentence that it is over. */
	start: number;
	end: number;
	says: string;
	/** Where it is on the page. */
	parts(): StaticRange[];
}

/** Every Japanese sentence there is under `root`, in order. */
export function sentencesIn(root: Element): Sentence[] {
	const read = readText(root);
	const found: Sentence[] = [];
	for (const [start, end] of stretchesOf(read.whole))
		for (let from = start; from < end; from += LONGEST) {
			const sentence = sentenceBetween(read, from, end);
			if (sentence && JAPANESE.test(sentence.text)) found.push(sentence);
		}
	return found;
}

/** Where each sentence of a text starts and ends. */
function stretchesOf(whole: string) {
	const stretches: [number, number][] = [];
	let start = 0;
	for (const { index, 0: mark } of whole.matchAll(SENTENCE_END)) {
		stretches.push([start, index + mark.length]);
		start = index + mark.length;
	}
	if (start < whole.length) stretches.push([start, whole.length]);
	return stretches;
}

function sentenceBetween(
	{ pieces, whole, small }: ReadText,
	from: number,
	to: number,
): Sentence | undefined {
	const cut = whole.slice(from, Math.min(to, from + LONGEST));
	const text = cut.trim();
	if (!text) return;
	const start = from + cut.indexOf(text);
	return {
		text,
		start,
		range(from, to) {
			const first = pieceAt(pieces, start + from);
			const last = pieceAt(pieces, start + to - 1);
			if (!first?.node?.isConnected || !last?.node?.isConnected) return;
			const range = document.createRange();
			range.setStart(first.node, start + from - first.start);
			range.setEnd(last.node, start + to - last.start);
			return range;
		},
		parts(from, to) {
			const parts: StaticRange[] = [];
			for (let at = start + from; at < start + to; ) {
				const piece = pieceAt(pieces, at);
				if (!piece) break;
				const end = Math.min(start + to, piece.start + piece.text.length);
				if (piece.node?.isConnected)
					parts.push(
						new StaticRange({
							startContainer: piece.node,
							startOffset: at - piece.start,
							endContainer: piece.node,
							endOffset: end - piece.start,
						}),
					);
				if (end <= at) break;
				at = end;
			}
			return parts;
		},
		furigana() {
			const found: Furigana[] = [];
			for (let index = indexAt(small, start); ; index++) {
				const one = small[index];
				if (!one || one.start >= start + text.length) return found;
				const says = one.over.map(({ textContent }) => textContent).join("");
				if (one.start < start || !says.trim()) continue;
				found.push({
					start: one.start - start,
					end: one.end - start,
					says,
					parts: () =>
						one.over
							.filter(({ isConnected }) => isConnected)
							.map(
								(over) =>
									new StaticRange({
										startContainer: over,
										startOffset: 0,
										endContainer: over,
										endOffset: over.childNodes.length,
									}),
							),
				});
			}
		},
	};
}

interface Piece {
	/** None for the end of a line. */
	node?: Text;
	text: string;
	start: number;
}

interface ReadText {
	pieces: Piece[];
	/** All of the pieces together. */
	whole: string;
	/** The furigana, and the stretch of the text that each one is over. */
	small: { start: number; end: number; over: Element[] }[];
}

/** The last one that starts there or before: a whole book has thousands. */
function indexAt(inOrder: { start: number }[], offset: number) {
	let low = 0;
	let high = inOrder.length - 1;
	while (low < high) {
		const middle = (low + high + 1) >> 1;
		if ((inOrder[middle]?.start ?? 0) <= offset) low = middle;
		else high = middle - 1;
	}
	return low;
}
const pieceAt = (pieces: Piece[], offset: number) =>
	pieces[indexAt(pieces, offset)];

function blockOf(node: Text) {
	let block = node.parentElement as Element;
	while (
		block.parentElement &&
		/^(inline|ruby|contents)/.test(getComputedStyle(block).display)
	)
		block = block.parentElement;
	return block;
}

const HIDDEN = "rt, rp, script, style";
/** By name: a text that is not on the page has no styles to ask. */
const BLOCK =
	"p, div, h1, h2, h3, h4, h5, h6, li, dt, dd, td, th, blockquote, section, article, figcaption, pre, hr";

/** The text that is read, with its line breaks and the furigana apart. */
function readText(root: Element): ReadText {
	const pieces: Piece[] = [];
	const small: ReadText["small"] = [];
	let start = 0;
	/** Where what the next furigana is over begins. */
	let under = 0;
	const add = (text: string, node?: Text) => {
		if (!text) return;
		pieces.push({ node, text, start });
		start += text.length;
	};
	const read = (parent: Element) => {
		for (const child of parent.childNodes) {
			if (child.nodeType === 3) add((child as Text).data, child as Text);
			if (child.nodeType !== 1) continue;
			const element = child as Element;
			if (element.matches("ruby")) under = start;
			else if (element.matches("rt")) {
				// Several in a row are over the same.
				if (under === start) small.at(-1)?.over.push(element);
				else small.push({ start: under, end: start, over: [element] });
				under = start;
			}
			if (element.matches(HIDDEN)) continue;
			const breaks = element.matches(BLOCK) || element.matches("br");
			if (breaks) add("\n");
			read(element);
			if (breaks) add("\n");
		}
	};
	read(root);
	const whole = pieces.map(({ text }) => text).join("");
	return { pieces, whole, small };
}
