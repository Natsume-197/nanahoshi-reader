import { expect, test } from "bun:test";
import { bookStyleSheet } from "./book-style-sheet";

const BREAKS = ".book br{display:inline!important;}";
const styles = (css: string) => {
	const sheet = bookStyleSheet(css, ".book");
	expect(sheet).toEndWith(BREAKS);
	return sheet.slice(0, -BREAKS.length);
};

test("the styles of a book stay inside it", () => {
	expect(styles("p, .a > b { top: 0 } .empty {}")).toBe(
		".book p,.book .a > b{top:0;}",
	);
});

test("line height, indents and direction are the reader's", () => {
	expect(
		styles(
			"p { line-height: 2; text-indent: 1em; writing-mode: vertical-rl; -epub-writing-mode: vertical-rl; -webkit-writing-mode: vertical-rl; top: 0 }",
		),
	).toBe(".book p{top:0;}");
});

test("what is for the whole page is left out, and only that", () => {
	expect(
		styles(
			"html { top: 1px } body.a > p { top: 2px } div, BODY { top: 3px } body{top:4px} body{top:5px}",
		),
	).toBe("");
	expect(
		styles("tbody { top: 1px } .body { top: 2px } p.Body-Text { top: 3px }"),
	).toBe(
		".book tbody{top:1px;}.book .body{top:2px;}.book p.Body-Text{top:3px;}",
	);
});

test("prefixed properties work in every browser", () => {
	expect(
		styles("p { -epub-text-emphasis: dot; -webkit-hyphens: none; top: 0 }"),
	).toBe(
		".book p{-epub-text-emphasis:dot;-webkit-hyphens:none;top:0;text-emphasis:dot;hyphens:none;}",
	);
});

test("the fonts chosen in the settings take the place of the book's", () => {
	const sans = "var(--font-family-sans-serif, Noto Sans JP, sans-serif)";
	const serif = "var(--font-family-serif, Noto Serif JP, serif)";
	expect(
		styles(
			'p { font-family: "A", sans-serif } q { font-family: "B", serif } i { font-family: "C" }',
		),
	).toBe(
		`.book p{font-family:"A", sans-serif;font-family:${sans};}` +
			`.book q{font-family:"B", serif;font-family:${serif};}` +
			'.book i{font-family:"C";font-family:"C";}',
	);
});

test("a long row of dots can be broken", () => {
	expect(styles("p { -epub-word-break: break-all }")).toBe(
		".book p{-epub-word-break:break-all;word-break:break-all;line-break:loose;}",
	);
	expect(styles("p { word-break: break-all; line-break: strict }")).toBe(
		".book p{word-break:break-all;line-break:strict;}",
	);
	expect(styles("p { word-break: normal }")).toBe(
		".book p{word-break:normal;}",
	);
});

test("nothing is loaded that did not come inside the book", () => {
	expect(
		styles(
			`@import url(//outside.test/a); @font-face { font-family: X; src: url(//outside.test/a) }
			p { background-image: url("https://outside.test/a"); top: 0 }
			q { background: url("nanahoshi:epub/resource-0.png"); --a: url(b.png) }`,
		),
	).toBe(
		'.book p{top:0;}.book q{background:url("nanahoshi:epub/resource-0.png");}',
	);
});
