import { describe, expect, test } from "bun:test";
import { boxed } from "./styles-in-a-box";

const BOX = "[data-nanahoshi]";
const INSIDE = `:where(${BOX},${BOX} *)`;

/** What it makes of the styles, without what it always adds around. */
function layered(css: string) {
	const [, inside] =
		boxed(css).match(/@layer box\{.*?\}\}(.*)\}body\.overflow-hidden/s) ?? [];
	return inside;
}

describe("the styles of the web, for a page of somebody else's", () => {
	test.each([
		[".flex", `.flex${INSIDE}`],
		["main > .row p", `main > .row p${INSIDE}`],
		[".a:hover", `.a:hover${INSIDE}`],
		// What comes after a pseudo-element has to stay the last thing.
		["*::before", `*${INSIDE}::before`],
		[".a:before", `.a${INSIDE}:before`],
		[".a:first-letter", `.a${INSIDE}:first-letter`],
		[".a:first-child", `.a:first-child${INSIDE}`],
		["::selection", `${INSIDE}::selection`],
		[
			".bar::-webkit-scrollbar-thumb:hover",
			`.bar${INSIDE}::-webkit-scrollbar-thumb:hover`,
		],
		// A colon in the name of a class, or inside something, is another thing.
		[".sm\\:\\:before", `.sm\\:\\:before${INSIDE}`],
		['[data-a="::before"]', `[data-a="::before"]${INSIDE}`],
		[":is(a::before,b) i", `:is(a::before,b) i${INSIDE}`],
	])("%s is only that of a box", (selector, expected) => {
		expect(layered(`${selector}{color:red}`)).toBe(`${expected}{color:red}`);
	});

	test.each([
		[":root", BOX],
		["html", `:where(${BOX})`],
		["body", `:where(${BOX})`],
		["html .a", `:where(${BOX}) .a`],
		[":root .a", `${BOX} .a`],
		// It is still the page that gets that class.
		["body.reader-route-font", `.reader-route-font ${BOX}`],
		["bodyguard", `bodyguard${INSIDE}`],
	])("the box is the page: %s", (selector, expected) => {
		expect(layered(`${selector}{color:red}`)).toBe(`${expected}{color:red}`);
	});

	test("the same rule is not said twice", () => {
		expect(layered(":root,:host{--a:1}")).toBe(`${BOX}{--a:1}`);
	});

	test("the box says whether it is dark, and not the page", () => {
		expect(layered(".dark{--a:1}")).toBe('[data-nanahoshi="dark"]{--a:1}');
		expect(layered(".dark\\:b:is(.dark *){color:red}")).toBe(
			`.dark\\:b:is([data-nanahoshi="dark"] *)${INSIDE}{color:red}`,
		);
		expect(layered(".darker{color:red}")).toBe(`.darker${INSIDE}{color:red}`);
	});

	test("only a group of ours counts as one", () => {
		expect(layered(".b:is(:where(.group):hover *){color:red}")).toBe(
			`.b:is(:where(${BOX} .group):hover *)${INSIDE}{color:red}`,
		);
	});

	test("rules inside others are still found", () => {
		expect(
			layered("@layer a{@media print{.b{color:red}}}@supports (a:b){p{c:d}}"),
		).toBe(
			`@layer a{@media print{.b${INSIDE}{color:red}}}@supports (a:b){p${INSIDE}{c:d}}`,
		);
	});

	test("what is of the whole page has a name nobody else uses", () => {
		const css = boxed(
			'@property --tw-a{syntax:"*";inherits:false}@keyframes spin{to{rotate:1turn}}@keyframes spin-in{to{opacity:1}}.a{--tw-a:1;animation:1s spin,spin-in 2s;--animate-spin:spin 1s}.spin{content:"spin"}',
		);
		expect(css).toStartWith(
			'@property --nanahoshi-tw-a{syntax:"*";inherits:false}@keyframes nanahoshi-spin{to{rotate:1turn}}@keyframes nanahoshi-spin-in{to{opacity:1}}',
		);
		expect(css).toContain(
			`.a${INSIDE}{--nanahoshi-tw-a:1;animation:1s nanahoshi-spin,nanahoshi-spin-in 2s;--animate-spin:nanahoshi-spin 1s}.spin${INSIDE}{content:"spin"}`,
		);
	});

	test("a font is of the whole page, and keeps its name", () => {
		const font = "@font-face{font-family:Geist;src:url(a.woff2)}";
		expect(boxed(`@layer base{${font}}`)).toStartWith(font);
	});

	test("the classes that an open book puts on the page reach the page", () => {
		const css = boxed(
			".reader-scrollbar-concealed{color:red}html.expanded-player-open body{color:blue}",
		);
		expect(css).toEndWith(
			".reader-scrollbar-concealed{color:red}html.expanded-player-open body{color:blue}body.overflow-hidden{overflow:hidden}",
		);
	});
});
