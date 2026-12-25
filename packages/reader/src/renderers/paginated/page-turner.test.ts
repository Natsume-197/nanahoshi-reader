import "@nanahoshi/test-utils/setup-dom";

import { expect, test } from "bun:test";
import { PageTurner } from "./page-turner";

/** A book of sections of these sizes, with pages of 100 and 10 between them. */
function book(sizes: number[], vertical = false) {
	let index = 0;
	let position = 0;
	const events: string[] = [];
	const content = document.createElement("div");
	const scroller = document.createElement("div");
	const size = () => (content.style.transform ? 100 : sizes[index]);
	Object.defineProperty(scroller, vertical ? "scrollHeight" : "scrollWidth", {
		get: size,
	});
	scroller.scrollTo = ((to: ScrollToOptions) =>
		events.push(`scroll ${JSON.stringify(to)}`)) as typeof scroller.scrollTo;
	const ids = sizes.map((_, section) => `s${section}`);
	const turner = new PageTurner({
		content,
		scroller,
		vertical,
		pageGap: 10,
		getPageSize: () => 100,
		sections: ids.map((id) => ({ id }) as Element),
		contents: ids.map((reference) => ({ reference, charactersWeight: 1 })),
		getSectionIndex: () => index,
		openSection: (next, onOpened) => {
			index = next;
			turner.release();
			position = 0;
			onOpened();
		},
		getPosition: () => position,
		setPosition: (next) => {
			position = next;
		},
		onPageChange: (isUser) => events.push(isUser ? "user" : "app"),
		onProgress: (progress) => {
			events.push(
				[...progress.values()].map((it) => Math.round(it.progress)).join(),
			);
		},
	});
	const now = () => ({ index, position, moved: content.style.transform });
	return { turner, now, last: () => events.splice(0) };
}

test("pages are turned one by one, and then the section", () => {
	const { turner, now, last } = book([320, 210]);
	expect(last()).toEqual(["0,0"]);
	turner.turn(1);
	expect(now()).toEqual({ index: 0, position: 110, moved: "" });
	expect(last()).toEqual([`scroll {"left":110}`, "34,0", "user"]);
	turner.turn(1);
	expect(now().position).toBe(220);
	turner.turn(1);
	expect(now()).toEqual({ index: 1, position: 0, moved: "" });
	expect(last().at(-2)).toBe("100,0");
	turner.turn(-1);
	expect(now()).toEqual({ index: 0, position: 220, moved: "" });
});

test("a short last page is moved, as it cannot be scrolled to", () => {
	const { turner, now, last } = book([270, 100]);
	turner.turn(1);
	last();
	turner.turn(1);
	expect(now()).toEqual({
		index: 0,
		position: 220,
		moved: "translateX(-220px)",
	});
	expect(last()).toEqual([`scroll {"left":0}`, "81,0", "user"]);
	turner.turn(-1);
	expect(now()).toEqual({ index: 0, position: 110, moved: "" });
	expect(last()).toEqual([`scroll {"left":110}`, "41,0", "user"]);
	turner.turn(1);
	turner.turn(1);
	expect(now()).toEqual({ index: 1, position: 0, moved: "" });
});

test("leaving a short last page puts the text back", () => {
	const { turner, now, last } = book([270]);
	turner.goTo(220, true);
	last();
	turner.goTo(110, false);
	expect(now()).toEqual({ index: 0, position: 110, moved: "" });
	expect(last()).toEqual([`scroll {"left":110}`, "41", "app"]);
});

test("vertical text has its pages one under another", () => {
	const { turner, now, last } = book([270], true);
	turner.goTo(220, true);
	expect(now()).toEqual({ index: 0, position: 220, moved: "" });
	expect(last()).toEqual(["0", `scroll {"top":220}`, "81", "user"]);
});

test("there is nothing before the first page nor after the last", () => {
	const { turner, now, last } = book([100]);
	last();
	turner.turn(-1);
	turner.turn(1);
	expect(now()).toEqual({ index: 0, position: 0, moved: "" });
	expect(last()).toEqual([]);
});

test("between two pages, back is the start of the section", () => {
	const { turner, now } = book([100, 320]);
	turner.turn(1);
	turner.goTo(40, false);
	turner.turn(-1);
	expect(now()).toEqual({ index: 1, position: 0, moved: "" });
});
