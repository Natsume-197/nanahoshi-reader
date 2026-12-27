import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, test } from "bun:test";
import { sentenceAround, sentencesIn } from "./sentence";

Object.assign(globalThis, {
	DOMParser: document.defaultView?.DOMParser,
	NodeFilter: document.defaultView?.NodeFilter,
	StaticRange: document.defaultView?.StaticRange,
	Text: document.defaultView?.Text,
});
afterEach(() => document.body.replaceChildren());

/** The sentence around the first `word` of a page. */
function around(html: string, word: string) {
	document.body.innerHTML = html;
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		const node = walker.currentNode as Text;
		const offset = node.data.indexOf(word);
		if (offset >= 0) return sentenceAround(node, offset);
	}
}

test("keeps to one sentence of the paragraph, with its closing brackets", () => {
	const html = "<p>雨だった。「傘を忘れた！」と彼は言った。帰ろう。</p>";
	const quote = around(html, "傘");
	expect(quote?.text).toBe("「傘を忘れた！」");
	expect(quote?.offset).toBe(1);
	expect(around(html, "帰")?.text).toBe("帰ろう。");
});

test("leaves the furigana out and finds the word again on the page", () => {
	const sentence = around(
		"<p>夜の<ruby>駅<rp>(</rp><rt>えき</rt><rp>)</rp></ruby>で<span>待って</span>いた。</p>",
		"待",
	);
	expect(sentence?.text).toBe("夜の駅で待っていた。");
	expect(sentence?.offset).toBe(4);
	expect(sentence?.range(4, 9)?.toString()).toBe("待っていた");
	expect(sentence?.range(2, 3)?.toString()).toBe("駅");
});

test("a line break ends a sentence, and one paragraph is not the next", () => {
	expect(around("<p>一行目<br>二行目</p><p>三行目</p>", "二")?.text).toBe(
		"二行目",
	);
});

test("a stretch without an end is cut around the word", () => {
	const sentence = around(
		`<p>${"あ".repeat(900)}雨${"い".repeat(900)}</p>`,
		"雨",
	);
	expect(sentence?.text.length).toBe(400);
	expect(sentence?.text[sentence.offset]).toBe("雨");
});

test("a word that is no longer on the page has no place", () => {
	const sentence = around("<p>雨が降る。</p>", "雨");
	document.body.replaceChildren();
	expect(sentence?.range(0, 1)).toBeUndefined();
});

test("lists the sentences of a chapter that is not on the page", () => {
	const chapter = new DOMParser().parseFromString(
		"<div><h1>第一章</h1><p>夜の<ruby>駅<rt>えき</rt></ruby>。「雨だ！」</p><p>123</p>帰ろう</div>",
		"text/html",
	).body;
	expect(sentencesIn(chapter).map(({ text }) => text)).toEqual([
		"第一章",
		"夜の駅。",
		"「雨だ！」",
		"帰ろう",
	]);
});

test("a sentence is the same in the list and under a tap", () => {
	const html = `<p>雨だった。　「傘を忘れた！」と彼は言った。</p><p>${"あ".repeat(500)}</p>`;
	expect(around(html, "傘")?.text).toBe(
		sentencesIn(document.body)[1]?.text as string,
	);
	expect(sentencesIn(document.body).map(({ text }) => text.length)).toEqual([
		5, 8, 7, 400, 100,
	]);
});

/** What is over the words of each sentence, with the words. */
const over = (html: string) => {
	document.body.innerHTML = html;
	return sentencesIn(document.body).map((sentence) =>
		sentence
			.furigana()
			.map(
				({ start, end, says }) => `${sentence.text.slice(start, end)}:${says}`,
			),
	);
};

test("knows which words the furigana is over", () => {
	expect(
		over(
			"<p>夜の<ruby>駅<rp>(</rp><rt>えき</rt><rp>)</rp></ruby>。<ruby>見<rt>けん</rt>当<rt>とう</rt></ruby>と<ruby><rb>雨</rb><rt>あめ</rt></ruby>。傘。</p>",
		),
	).toEqual([["駅:えき"], ["見:けん", "当:とう", "雨:あめ"], []]);
});

test("furigana in several pieces over the same words is one", () => {
	expect(
		over(
			"<p><ruby><rb>見</rb><rb>当</rb><rt>けん</rt><rt>とう</rt></ruby>だ</p>",
		),
	).toEqual([["見当:けんとう"]]);
	expect(over("<p><ruby>駅<rt> </rt></ruby>だ</p>")).toEqual([[]]);
});

test("the furigana has its own place on the page", () => {
	document.body.innerHTML = "<p>夜の<ruby>駅<rt>え<b>き</b></rt></ruby>。</p>";
	const [furigana] = sentencesIn(document.body)[0]?.furigana() ?? [];
	const [place] = furigana?.parts() ?? [];
	expect(place?.startContainer).toBe(document.querySelector("rt") as Element);
	expect([place?.startOffset, place?.endOffset]).toEqual([0, 2]);
	document.body.replaceChildren();
	expect(furigana?.parts()).toEqual([]);
});
