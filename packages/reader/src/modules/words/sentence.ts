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
	const pieces = piecesOf(blockOf(node));
	const own = pieces.find((piece) => piece.node === node);
	if (!own) return;
	const at = own.start + offset;
	const whole = textOf(pieces);
	const [first, last] =
		stretchesOf(whole).find(([start, end]) => at >= start && at < end) ?? [];
	if (first === undefined || last === undefined) return;
	const start = Math.max(first, at - LONGEST / 2);
	const cut = sentenceBetween(pieces, whole, start, last);
	return cut && { ...cut, offset: at - cut.start };
}

/** A sentence of some text, that may be on the page or not. */
export interface Sentence extends Omit<TappedSentence, "offset"> {
	/** Where it is in all of the text. */
	start: number;
}

/** Every Japanese sentence there is under `root`, in order. */
export function sentencesIn(root: Element): Sentence[] {
	const pieces = piecesOf(root);
	const whole = textOf(pieces);
	const found: Sentence[] = [];
	for (const [start, end] of stretchesOf(whole))
		for (let from = start; from < end; from += LONGEST) {
			const sentence = sentenceBetween(pieces, whole, from, end);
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
	pieces: Piece[],
	whole: string,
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
	};
}

interface Piece {
	/** None for the end of a line. */
	node?: Text;
	text: string;
	start: number;
}

const textOf = (pieces: Piece[]) => pieces.map((piece) => piece.text).join("");

/** The pieces are in order, and a whole book has thousands. */
function pieceAt(pieces: Piece[], offset: number) {
	let low = 0;
	let high = pieces.length - 1;
	while (low < high) {
		const middle = (low + high + 1) >> 1;
		if ((pieces[middle]?.start ?? 0) <= offset) low = middle;
		else high = middle - 1;
	}
	return pieces[low];
}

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

/** The text that is read: without the furigana, and with its line breaks. */
function piecesOf(root: Element) {
	const pieces: Piece[] = [];
	let start = 0;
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
			if (element.matches(HIDDEN)) continue;
			const breaks = element.matches(BLOCK) || element.matches("br");
			if (breaks) add("\n");
			read(element);
			if (breaks) add("\n");
		}
	};
	read(root);
	return pieces;
}
