import "@nanahoshi/test-utils/setup-dom";

import { expect, test } from "bun:test";
import { readableNodes } from "./readable-nodes";

function read(html: string) {
	const root = document.createElement("div");
	root.innerHTML = html;
	return readableNodes(root).map((node) =>
		node.nodeType === Node.TEXT_NODE
			? node.nodeValue
			: `<${(node as Element).localName}>`,
	);
}

test("texts and images come in the order they are read", () => {
	expect(
		read(
			`<p>one <b>two</b></p><img alt=""><svg><image href="a.png"/></svg>three`,
		),
	).toEqual(["one ", "two", "<img>", "<image>", "three"]);
});

test("furigana, blanks and what the book hides are not read", () => {
	expect(
		read(
			`<ruby>漢字<rt>かんじ</rt></ruby> \n　<p hidden>no</p><p aria-hidden="true">no<img></p><img hidden><!-- no -->はい`,
		),
	).toEqual(["漢字", "はい"]);
});

test("nothing is read of something hidden or empty", () => {
	const hidden = document.createElement("p");
	hidden.hidden = true;
	hidden.textContent = "no";
	expect(readableNodes(hidden)).toEqual([]);
	expect(readableNodes(document.createElement("p"))).toEqual([]);
});
