import "@nanahoshi/test-utils/setup-dom";

import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { SectionWithProgress } from "../../document/types";
import { getReaderTheme } from "../../presentation/settings";
import { ReaderToc } from "./reader-toc";

afterEach(cleanup);

const section = (
	reference: string,
	progress: number,
	rest: Partial<SectionWithProgress> = {},
): SectionWithProgress => ({
	reference,
	progress,
	charactersWeight: 1,
	...rest,
});

const book = (one: number, oneMore: number, two: number, three: number) => [
	section("cover", 100),
	section("one", one, {
		label: "First",
		startCharacter: 1,
		characters: 400,
		charactersWeight: 100,
	}),
	section("one-more", oneMore, {
		parentChapter: "one",
		charactersWeight: 300,
	}),
	section("two", two, {
		label: "Second",
		startCharacter: 401,
		characters: 50,
		charactersWeight: 50,
	}),
	section("three", three, {
		label: "Third",
		startCharacter: 451,
		characters: 20,
		charactersWeight: 20,
	}),
];

function open(
	sections: SectionWithProgress[],
	exploredCharCount: number,
	verticalMode = false,
) {
	const went: string[] = [];
	let closed = 0;
	const view = render(
		<ReaderToc
			theme={getReaderTheme("light-theme", {})}
			sectionProgress={new Map(sections.map((it) => [it.reference, it]))}
			exploredCharCount={exploredCharCount}
			verticalMode={verticalMode}
			onNavigate={(reference) => went.push(reference)}
			onClose={() => closed++}
		/>,
	);
	const text = () => view.container.textContent ?? "";
	const button = (name: string) =>
		view.getByRole("button", { name }) as HTMLButtonElement;
	return { view, went, closed: () => closed, text, button };
}

test("it tells how far the chapter being read is, with its parts", () => {
	const { text, view } = open(book(100, 20, 0, 0), 161);
	// 100 characters whole, and a fifth of the other 300.
	expect(text()).toContain("40.00%");
	expect(text()).toContain("160 / 400 characters");
	expect(text()).toContain("1 / 3");
	expect(view.getByTitle("Go to First").className).toContain("font-medium");
	expect(view.getByTitle("Go to Second").className).not.toContain(
		"font-medium",
	);
});

test("the count of a chapter does not leave it", () => {
	expect(open(book(100, 100, 10, 0), 0).text()).toContain("0 / 50 characters");
	cleanup();
	expect(open(book(100, 100, 10, 0), 9999).text()).toContain(
		"50 / 50 characters",
	);
});

test("a finished book is at its last chapter", () => {
	const { text, button } = open(book(100, 100, 100, 100), 470);
	expect(text()).toContain("100.00%");
	expect(text()).toContain("3 / 3");
	expect(button("Next chapter in reading order").disabled).toBe(true);
	expect(button("Previous chapter in reading order").disabled).toBe(false);
});

test("before the first chapter of the list there is nothing behind", () => {
	const sections = book(0, 0, 0, 0);
	sections[0] = section("cover", 50);
	const { text, button, went } = open(sections, 0);
	expect(text()).toContain("0 / 0 characters");
	expect(text()).toContain("0 / 3");
	expect(button("Previous chapter in reading order").disabled).toBe(true);
	fireEvent.click(button("Next chapter in reading order"));
	expect(went).toEqual(["one"]);
});

test("its arrows go where the pages go", () => {
	const across = open(book(100, 100, 10, 0), 410);
	fireEvent.click(across.button("Previous chapter in reading order"));
	fireEvent.click(across.button("Next chapter in reading order"));
	expect(across.went).toEqual(["one", "three"]);
	expect(across.closed()).toBe(0);
	cleanup();

	const down = open(book(100, 100, 10, 0), 410, true);
	expect(down.view.getByTitle("Next Chapter")).toBe(
		down.button("Previous chapter in reading order"),
	);
	fireEvent.click(down.button("Previous chapter in reading order"));
	fireEvent.click(down.button("Next chapter in reading order"));
	expect(down.went).toEqual(["three", "one"]);
});

test("choosing a chapter goes to it and closes the list", () => {
	const { view, went, closed } = open(book(10, 0, 0, 0), 10);
	fireEvent.click(view.getByTitle("Go to Third"));
	expect(went).toEqual(["three"]);
	expect(closed()).toBe(1);
});

test("a book without sections has no list", () => {
	expect(open([], 0).view.container.innerHTML).toBe("");
});
