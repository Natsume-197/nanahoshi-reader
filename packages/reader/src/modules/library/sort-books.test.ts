import { describe, expect, test } from "bun:test";
import { fakeBook } from "./memory-place";
import { searchBooks, sortBooks } from "./sort-books";

const titles = (books: { title: string }[]) => books.map(({ title }) => title);

describe("the order of the shelf", () => {
	test("the last one opened or added goes first", () => {
		const books = [
			fakeBook({ title: "old", addedAt: 1 }),
			fakeBook({ title: "new", addedAt: 5 }),
			fakeBook({ title: "being read", addedAt: 2, openedAt: 9 }),
		];
		expect(titles(sortBooks(books, "recent", "en"))).toEqual([
			"being read",
			"new",
			"old",
		]);
	});

	test("volumes added at once keep their order, also past the ninth", () => {
		const books = ["Vol. 10", "Vol. 2", "Vol. 1"].map((title) =>
			fakeBook({ title }),
		);
		expect(titles(sortBooks(books, "recent", "en"))).toEqual([
			"Vol. 1",
			"Vol. 2",
			"Vol. 10",
		]);
	});

	test("by author, those nobody signs go last", () => {
		const books = [
			fakeBook({ title: "anonymous" }),
			fakeBook({ title: "z", authors: ["Zola"] }),
			fakeBook({ title: "b", authors: ["Austen"] }),
			fakeBook({ title: "a", authors: ["Austen"] }),
		];
		expect(titles(sortBooks(books, "author", "en"))).toEqual([
			"a",
			"b",
			"z",
			"anonymous",
		]);
	});
});

test("searching forgives accents, capitals, wide letters and word order", () => {
	const books = [
		fakeBook({ title: "Canción de hielo", authors: ["George Martin"] }),
		fakeBook({ title: "ＡＢＣ殺人事件", filename: "abc.epub" }),
		fakeBook({ title: "ガラスの靴" }),
	];
	expect(titles(searchBooks(books, "martin CANCION"))).toEqual([
		"Canción de hielo",
	]);
	expect(titles(searchBooks(books, "abc殺人"))).toEqual(["ＡＢＣ殺人事件"]);
	expect(titles(searchBooks(books, "ガラス"))).toEqual(["ガラスの靴"]);
	// A different sound in Japanese is a different word.
	expect(searchBooks(books, "カラス")).toEqual([]);
	expect(searchBooks(books, " ")).toHaveLength(3);
});
