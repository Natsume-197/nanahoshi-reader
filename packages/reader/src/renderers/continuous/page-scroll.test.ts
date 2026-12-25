import "@nanahoshi/test-utils/setup-dom";

import { expect, test } from "bun:test";
import { scrollPage, wheelThroughLines } from "./page-scroll";

function scroller() {
	const moves: unknown[] = [];
	const element = {
		clientWidth: 1040,
		clientHeight: 540,
		scrollLeft: 0,
		scrollBy(to: number | ScrollToOptions) {
			if (typeof to === "number") element.scrollLeft += to;
			else moves.push(to);
		},
	};
	return { element: element as unknown as HTMLElement, moves };
}

test("a page is almost what the screen shows, without its margins", () => {
	const { element, moves } = scroller();
	scrollPage(element, false, 20, 1);
	scrollPage(element, false, 20, -1);
	scrollPage(element, true, 20, 1);
	scrollPage(element, true, 20, -1);
	expect(moves).toEqual([
		{ top: 475, behavior: "smooth" },
		{ top: -475, behavior: "smooth" },
		{ left: -950, behavior: "smooth" },
		{ left: 950, behavior: "smooth" },
	]);
});

function wheel() {
	const { element } = scroller();
	const frames: FrameRequestCallback[] = [];
	const roll = wheelThroughLines(element, (frame) => frames.push(frame));
	return {
		element,
		waiting: () => frames.length,
		roll(event: Partial<WheelEvent>) {
			let isTaken = false;
			const preventDefault = () => {
				isTaken = true;
			};
			roll({ deltaMode: 0, preventDefault, ...event } as WheelEvent, 20, 1000);
			return isTaken;
		},
		frame() {
			for (const next of frames.splice(0)) next(0);
			return element.scrollLeft;
		},
		rest() {
			while (frames.length) this.frame();
			return element.scrollLeft;
		},
	};
}

test("the wheel goes through the lines little by little", () => {
	const page = wheel();
	expect(page.roll({ deltaY: 100 })).toBe(true);
	expect([page.frame(), page.frame(), page.frame()]).toEqual([-25, -43, -57]);
	expect(Math.abs(page.rest() + 100)).toBeLessThan(4);
});

test("lines and pages of the wheel are more than a pixel", () => {
	const lines = wheel();
	lines.roll({ deltaY: 4, deltaMode: 1 });
	expect(lines.frame()).toBe(-35);
	const pages = wheel();
	pages.roll({ deltaY: -1, deltaMode: 2 });
	expect(pages.frame()).toBe(250);
});

test("rolling again while it moves adds up, in only one movement", () => {
	const page = wheel();
	page.roll({ deltaY: 100 });
	page.roll({ deltaY: 100 });
	expect(page.waiting()).toBe(1);
	expect(page.frame()).toBe(-50);
	page.roll({ deltaY: -150 });
	expect(page.waiting()).toBe(1);
	expect(page.rest()).toBe(-50);
});

test("it stops when something else moves the page", () => {
	const page = wheel();
	page.roll({ deltaY: 400 });
	page.frame();
	page.element.scrollLeft = 900;
	expect(page.rest()).toBe(900);
	page.roll({ deltaY: 40 });
	expect(page.frame()).toBe(890);
});

test("zooming, going sideways and shortcuts are left alone", () => {
	const page = wheel();
	for (const event of [
		{ deltaY: 0, deltaX: 5 },
		{ deltaY: 5, deltaX: 5 },
		{ deltaY: 5, ctrlKey: true },
		{ deltaY: 5, shiftKey: true },
		{ deltaY: 5, altKey: true },
		{ deltaY: 5, metaKey: true },
	])
		expect(page.roll(event)).toBe(false);
	expect(page.waiting()).toBe(0);
});
