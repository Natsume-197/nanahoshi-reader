import { expect, test } from "bun:test";
import { readStyleRules } from "./css-rules";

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
