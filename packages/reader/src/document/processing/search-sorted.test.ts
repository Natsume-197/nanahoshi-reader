import { expect, test } from "bun:test";
import { searchSorted } from "./search-sorted";

test("it finds the value, or the last one below it", () => {
	const list = [2, 4, 4.5, 9];
	expect([1, 2, 3, 4, 8, 9, 99].map((it) => searchSorted(list, it))).toEqual([
		-1, 0, 0, 1, 2, 3, 3,
	]);
	expect(searchSorted([], 1)).toBe(-1);
});

test("with repeated values it is one of them", () => {
	expect([1, 2, 3]).toContain(searchSorted([0, 7, 7, 7, 8], 7));
});
