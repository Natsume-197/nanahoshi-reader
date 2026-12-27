import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, test } from "bun:test";
import { needlessFurigana } from "./needless-furigana";
import { sentencesIn } from "./sentence";

afterEach(() => document.body.replaceChildren());

/** What is hidden of a sentence with these words, each with how it is read. */
function hidden(
	html: string,
	words: [word: string, reading: string, isKnown?: boolean][],
	saysReadings = true,
) {
	document.body.innerHTML = `<p>${html}</p>`;
	const [sentence] = sentencesIn(document.body);
	if (!sentence) throw new Error("There is no sentence");
	let from = 0;
	const places = words.flatMap(([word], key) => {
		const start = sentence.text.indexOf(word, from);
		from = start + word.length;
		return [start, from, key];
	});
	const known = words.flatMap(([, , isKnown = true], key) =>
		isKnown ? [key] : [],
	);
	return needlessFurigana(
		sentence,
		places,
		saysReadings ? words.map(([, reading]) => reading) : undefined,
		new Set(known),
	).map(({ says }) => says);
}

const ruby = (text: string, furigana: string) =>
	`<ruby>${text}<rp>（</rp><rt>${furigana}</rt><rp>）</rp></ruby>`;

test("goes from the words that they know, and stays on the others", () => {
	expect(
		hidden(`${ruby("駅", "えき")}で${ruby("傘", "かさ")}を待つ。`, [
			["駅", "えき"],
			["傘", "かさ", false],
		]),
	).toEqual(["えき"]);
});

test("stays where the book reads the word in its own way", () => {
	for (const [text, usual, own] of [
		["今日", "きょう", "こんにち"],
		["家", "いえ", "うち"],
		["卓子", "たくし", "テーブル"],
		["強敵", "きょうてき", "とも"],
	] as const) {
		expect(hidden(`${ruby(text, own)}だ。`, [[text, usual]])).toEqual([]);
		expect(hidden(`${ruby(text, usual)}だ。`, [[text, usual]])).toEqual([
			usual,
		]);
	}
});

test("a part of a word is compared with that part", () => {
	const words: [string, string][] = [["思い出した", "おもいだした"]];
	const html = `${ruby("思", "おも")}い${ruby("出", "だ")}した。`;
	expect(hidden(html, words)).toEqual(["おも", "だ"]);
	expect(hidden(html.replace("だ", "で"), words)).toEqual(["おも"]);
	expect(
		hidden(`${ruby("見", "けん")}${ruby("当", "とう")}がつかぬ。`, [
			["見当がつかぬ", "けんとうがつかぬ"],
		]),
	).toEqual(["けん", "とう"]);
});

test("one over several words needs all of them", () => {
	const html = `${ruby("東京駅", "とうきょうえき")}へ。`;
	expect(
		hidden(html, [
			["東京", "とうきょう"],
			["駅", "えき"],
		]),
	).toEqual(["とうきょうえき"]);
	expect(
		hidden(html, [
			["東京", "とうきょう", false],
			["駅", "えき"],
		]),
	).toEqual([]);
	expect(hidden(html, [["駅", "えき"]])).toEqual([]);
});

test("katakana and small letters printed big are the same", () => {
	expect(
		hidden(`${ruby("旅行", "りよこう")}と${ruby("頁", "ページ")}。`, [
			["旅行", "リョコウ"],
			["頁", "ぺーじ"],
		]),
	).toEqual(["りよこう", "ページ"]);
});

test("dots that stress a word are not furigana", () => {
	const html = `${ruby("駅", "﹅")}と${ruby("それ", "・・")}。`;
	const words: [string, string][] = [
		["駅", "えき"],
		["それ", ""],
	];
	expect(hidden(html, words)).toEqual([]);
	expect(hidden(html, words, false)).toEqual([]);
});

test("without readings, knowing the word is enough", () => {
	expect(
		hidden(
			`${ruby("家", "うち")}と${ruby("傘", "かさ")}。`,
			[
				["家", ""],
				["傘", "", false],
			],
			false,
		),
	).toEqual(["うち"]);
});

test("a word whose reading is not known keeps its own", () => {
	expect(hidden(`${ruby("駅", "えき")}だ。`, [["駅", ""]])).toEqual([]);
});
