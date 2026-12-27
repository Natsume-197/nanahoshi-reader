import "@nanahoshi/test-utils/setup-dom";
import { expect, test } from "bun:test";
import type { HtmlContent } from "@nanahoshi/parser";
import { adaptHtmlSection } from "./html-ebook.adapter";

const adapt = (html: string, styles: string[] = []) => {
	const content: HtmlContent = {
		kind: "html",
		sections: [{ id: "one" }],
		toc: [],
		openSection: async () => ({ html, styles }),
		openResource: async () => undefined,
	};
	return adaptHtmlSection(content, "epub", "one", document);
};

test("the styles among the text are for the book, like its others", async () => {
	const section = await adapt(
		`<p>雨</p><style>header, p { top: 0 }</style>
		<svg><style>.cls-1 { fill: red }</style></svg>
		<style media="print">p { left: 0 }</style>`,
		["p { right: 0 }"],
	);
	expect(section?.styleSheet).toBe(
		".book-content p{right:0;}.book-content header,.book-content p{top:0;}" +
			".book-content .cls-1{fill:red;}.book-content br{display:inline!important;}",
	);
	// Not one is left on, and the letters of the section are the same as before.
	expect(section?.elementHtml.match(/<style/g)).toHaveLength(3);
	expect(section?.elementHtml.match(/<style[^>]* type="off"/g)).toHaveLength(3);
	expect(section?.elementHtml).toContain(".cls-1 { fill: red }");
});

test("a picture that is not in the book is not asked for", async () => {
	const section = await adapt(
		'<img src="https://outside.test/a.png" srcset="https://outside.test/b.png 2x">',
	);
	expect(section?.elementHtml).toContain(
		'<img data-nanahoshi-src="https://outside.test/a.png">',
	);
});
