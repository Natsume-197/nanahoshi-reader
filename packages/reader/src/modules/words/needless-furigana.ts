import type { Furigana, Sentence } from "./sentence";

/**
 * The furigana that whoever reads can do without: over words they know, and
 * saying what the dictionary says of them there. Books also write over a word
 * another way to read it, or what somebody means with it, and nobody would know
 * that it was hidden. Without `readings`, only the word counts.
 */
export function needlessFurigana(
	{ text, furigana }: Pick<Sentence, "text" | "furigana">,
	/** The start, the end and the key of each word, all in a row. */
	words: number[],
	readings: string[] | undefined,
	known: Set<number>,
): Furigana[] {
	return furigana().filter(({ start, end, says }) => {
		const said = plain(says);
		// Dots over the letters are there to stress them.
		if (!KANA.test(said)) return false;
		let first: number | undefined;
		let last = start;
		let reading = "";
		for (let at = 0; at < words.length; at += 3) {
			const [from, to, key] = words.slice(at, at + 3) as [
				number,
				number,
				number,
			];
			if (to <= start || from >= end) continue;
			if (from > last || !known.has(key)) return false;
			first ??= from;
			last = to;
			reading += readings?.[at / 3] || text.slice(from, to);
		}
		if (first === undefined || last < end) return false;
		if (!readings) return true;
		const before = around(text.slice(first, start));
		const after = around(text.slice(end, last));
		return new RegExp(`^${before}${said}${after}$`).test(plain(reading));
	});
}

const KANA = /^[ぁ-ゔー]+$/;
/** What the kanji beside it say is none of its business. */
const around = (text: string) => plain(text).replace(/[^ぁ-ゔー]+/g, ".+");

/** In hiragana, and with none of them small: furigana is often printed so. */
const plain = (text: string) =>
	text
		.normalize("NFKC")
		.replace(/\s+/g, "")
		.replace(/[ァ-ヴ]/g, (kana) =>
			String.fromCharCode(kana.charCodeAt(0) - 0x60),
		)
		.replace(/[ぁぃぅぇぉっゃゅょゎ]/g, (kana) =>
			String.fromCharCode(kana.charCodeAt(0) + 1),
		);
