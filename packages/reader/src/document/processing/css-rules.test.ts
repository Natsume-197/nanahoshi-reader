import { expect, test } from "bun:test";
import { readInlineStyle, readStyleRules } from "./css-rules";

/** Each rule as "selectors { property: value; … }". */
const read = (css: string) =>
	readStyleRules(css).map(
		({ selectors, declarations }) =>
			`${selectors.join(" | ")} { ${declarations
				.map(({ property, value }) => `${property}: ${value}`)
				.join("; ")} }`,
	);

test("rules come in order, with each selector apart", () => {
	expect(read("p,\n h1 > a { margin : 0 auto; COLOR:red }\n.a{top:0}")).toEqual(
		["p | h1 > a { margin: 0 auto; color: red }", ".a { top: 0 }"],
	);
});

test("strings and brackets do not cut anything", () => {
	expect(
		read(
			`p:is(.a, .b), q[title="x, {y}"] { background: url(data:a;b,c); content: "a;b}\\"" }
			.after { left: 0 }`,
		),
	).toEqual([
		`p:is(.a, .b) | q[title="x, {y}"] { background: url(data:a;b,c); content: "a;b}\\"" }`,
		".after { left: 0 }",
	]);
});

test("comments are not there, unless they are in a string", () => {
	expect(
		read(
			`/* don't { */ p /* , q */ { color: /* red; */ blue; content: "/*" } /*`,
		),
	).toEqual([`p { color: blue; content: "/*" }`]);
});

test("at-rules stay out, whole", () => {
	expect(
		read(
			`@charset "utf-8"; @import url("a;b.css"); @layer x, y;
			@media print { p { color: red } .a { top: 0 } }
			@font-face { font-family: X }
			p { left: 0 }`,
		),
	).toEqual(["p { left: 0 }"]);
});

test("what nobody understands does not take the rest with it", () => {
	expect(
		read(
			"} p { nonsense; *zoom: 1; color: ; top: 0 } { left: 0 } q { right: 0",
		),
	).toEqual(["p { top: 0 }", "q { right: 0 }"]);
});

test("only names made up by the book keep their capitals", () => {
	expect(read("p { --Mine: 1; Top: var(--Mine) }")).toEqual([
		"p { --Mine: 1; top: var(--Mine) }",
	]);
});

test("nothing is left open, nor closed before its time", () => {
	for (const [css, rules] of [
		// Browsers end a string at the line, whatever ends the line.
		[`p { left: 0; content: "a\n; top: 0 }`, ["p { left: 0; top: 0 }"]],
		[`p { content: "a\r} q { top: 0 }`, ["p {  }", "q { top: 0 }"]],
		[`p { content: "a\f} q { top: 0 }`, ["p {  }", "q { top: 0 }"]],
		// For them this address is wrong and ends at the first bracket.
		["p { background: url(data:a(b)} q { left: 0) }", ["p {  }"]],
		// Without the comment, what was around it would be the start of another.
		["p { color: a//**/*; top: 0 }", ["p { top: 0 }"]],
		["p { color: a\\ ; top: 0 }", ["p { top: 0 }"]],
		["p { --a: {b}; top: 0 }", ["p { top: 0 }"]],
		["p\\ { top: 0 } q { top: 0 }", ["q { top: 0 }"]],
		['a[title="b\n] { top: 0 } q { top: 0 }', ["q { top: 0 }"]],
		["+ p { top: 0 } ~ p { top: 0 } q { top: 0 }", ["q { top: 0 }"]],
	] as [string, string[]][])
		expect([css, read(css)]).toEqual([css, rules]);
});

test("a style attribute is read the same way", () => {
	expect(readInlineStyle("COLOR: red; /* top: 0; */ left:0;;")).toEqual([
		{ property: "color", value: "red" },
		{ property: "left", value: "0" },
	]);
});
