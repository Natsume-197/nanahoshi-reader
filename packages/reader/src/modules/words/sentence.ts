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
	const whole = pieces.map((piece) => piece.text).join("");
	const at = own.start + offset;
	let start = 0;
	let end = whole.length;
	for (const { index, 0: mark } of whole.matchAll(SENTENCE_END)) {
		if (index + mark.length <= at) start = index + mark.length;
		else {
			end = index + mark.length;
			break;
		}
	}
	start = Math.max(start, at - LONGEST / 2);
	end = Math.min(end, start + LONGEST);
	const cut = whole.slice(start, end);
	const text = cut.trim();
	start += cut.indexOf(text);
	return {
		text,
		offset: at - start,
		range(from, to) {
			const first = pieceAt(pieces, start + from);
			const last = pieceAt(pieces, start + to - 1);
			if (!first?.node?.isConnected || !last?.node?.isConnected) return;
			const range = document.createRange();
			range.setStart(first.node, start + from - first.start);
			range.setEnd(last.node, start + to - last.start);
			return range;
		},
	};
}

interface Piece {
	/** None for the end of a line. */
	node?: Text;
	text: string;
	start: number;
}

const pieceAt = (pieces: Piece[], offset: number) =>
	pieces.find(
		({ start, text }) => offset >= start && offset < start + text.length,
	);

function blockOf(node: Text) {
	let block = node.parentElement as Element;
	while (
		block.parentElement &&
		/^(inline|ruby|contents)/.test(getComputedStyle(block).display)
	)
		block = block.parentElement;
	return block;
}

/** The text that is read: without the furigana, and with its line breaks. */
function piecesOf(block: Element) {
	const pieces: Piece[] = [];
	let start = 0;
	const add = (text: string, node?: Text) => {
		pieces.push({ node, text, start });
		start += text.length;
	};
	const walker = document.createTreeWalker(
		block,
		NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
		(node) =>
			node instanceof Element && node.matches("rt, rp, script, style")
				? NodeFilter.FILTER_REJECT
				: NodeFilter.FILTER_ACCEPT,
	);
	while (walker.nextNode()) {
		const node = walker.currentNode;
		if (node instanceof Text) add(node.data, node);
		else if (node instanceof Element && node.matches("br, p, div")) add("\n");
	}
	return pieces;
}
