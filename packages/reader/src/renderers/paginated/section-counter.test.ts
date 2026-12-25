import "@nanahoshi/test-utils/setup-dom";

import { expect, test } from "bun:test";
import { SectionCounter } from "./section-counter";

/** Sections with 3, 0, 1 and 2 characters. */
function open(counts?: number[]) {
	const holder = document.createElement("div");
	holder.innerHTML =
		"<p>あ、いう。</p><p> </p><p><img></p><p><ruby>山<rt>やま</rt></ruby>川</p>";
	const content = document.createElement("div");
	const counter = new SectionCounter({
		content,
		scroller: document.createElement("div"),
		vertical: false,
		sections: [...holder.children],
		counts,
		getStride: () => 100,
		getPosition: () => 0,
	});
	return counter;
}

test("each section starts where the one before ends", () => {
	const counter = open();
	expect(counter.charCount).toBe(6);
	expect([0, 1, 2, 3].map((it) => counter.startOf(it))).toEqual([0, 3, 3, 4]);
});

test("a character is in the section that is not finished", () => {
	const counter = open();
	expect([0, 2, 3, 4, 5].map((it) => counter.sectionOf(it))).toEqual([
		0, 0, 2, 3, 3,
	]);
});

test("a finished book is at its last section, not after it", () => {
	expect(open().sectionOf(6)).toBe(3);
	expect(open().sectionOf(99)).toBe(3);
});

test("known counts are used as they are", () => {
	const counter = open([10, 20, 30, 40]);
	expect(counter.charCount).toBe(100);
	expect(counter.sectionOf(30)).toBe(2);
});

test("with no section open there is no page", () => {
	const counter = open();
	expect(counter.countRead()).toBe(-1);
	expect(counter.pageOf(1)).toBe(-1);
	counter.openSection(3);
	expect(counter.pageOf(4)).toBe(0);
	expect(counter.pageOf(3)).toBe(-1);
});
