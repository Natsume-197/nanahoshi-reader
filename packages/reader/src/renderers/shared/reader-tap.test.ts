import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, mock, test } from "bun:test";
import { routeReaderTap } from "./reader-tap";

const navigateToSection = mock((_reference: string) => {});
const action = mock(() => {});
const claim = mock((_event: MouseEvent) => true);
const ignore = mock((_event: MouseEvent) => false);

afterEach(() => {
	document.body.innerHTML = "";
	document.getSelection()?.removeAllRanges();
	for (const spy of [navigateToSection, action, claim, ignore]) spy.mockClear();
});

function tap(
	html: string,
	selector: string,
	onTextTap?: (event: MouseEvent) => boolean,
) {
	document.body.innerHTML = html;
	const target = document.body.querySelector(selector);
	target?.addEventListener("click", (event) =>
		routeReaderTap(event as MouseEvent, {
			furigana: { hideFurigana: true, furiganaStyle: "Toggle" },
			navigateToSection,
			onTextTap,
			action,
		}),
	);
	target?.dispatchEvent(
		new window.MouseEvent("click", { bubbles: true, cancelable: true }),
	);
	return target;
}

test("a link of the book goes nowhere else", () => {
	tap('<p><a href="#chapter-2">次へ</a></p>', "a", claim);

	expect(navigateToSection).toHaveBeenCalledWith("chapter-2");
	expect(claim).not.toHaveBeenCalled();
	expect(action).not.toHaveBeenCalled();
});

test("hidden furigana is revealed and nothing else happens", () => {
	const ruby = tap("<p><ruby>漢<rt>かん</rt></ruby></p>", "ruby", claim);

	expect(ruby?.classList.contains("reveal-rt")).toBe(true);
	expect(claim).not.toHaveBeenCalled();
	expect(action).not.toHaveBeenCalled();
});

test("a module that takes the tap keeps the menu closed", () => {
	tap("<p>本文</p>", "p", claim);

	expect(claim).toHaveBeenCalledTimes(1);
	expect(action).not.toHaveBeenCalled();
});

test("a tap no module wants does what the reading mode does", () => {
	tap("<p>本文</p>", "p", ignore);

	expect(ignore).toHaveBeenCalledTimes(1);
	expect(action).toHaveBeenCalledTimes(1);
});

test("without modules the reading mode gets every tap", () => {
	tap("<p>本文</p>", "p");

	expect(action).toHaveBeenCalledTimes(1);
});

test("letting go of a selection is not a tap for the modules", () => {
	document.body.innerHTML = "<p>本文</p>";
	const paragraph = document.body.querySelector("p") as HTMLElement;
	paragraph.addEventListener("click", (event) =>
		routeReaderTap(event as MouseEvent, {
			furigana: { hideFurigana: false, furiganaStyle: "Toggle" },
			navigateToSection,
			onTextTap: claim,
			action,
		}),
	);
	document.getSelection()?.selectAllChildren(paragraph);
	paragraph.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));

	expect(claim).not.toHaveBeenCalled();
});
