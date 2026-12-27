import postcss, { type AtRule, type ChildNode, type Rule } from "postcss";
import type { Plugin } from "vite";

const BOX = "[data-nanahoshi]";
const INSIDE = `:where(${BOX},${BOX} *)`;
/** What stands for the page itself, that here is only a box. */
const PAGE = /^(:root|:host|html|body)(?![\w-])/;
const THE_BOX = [
	// Nor does it inherit from the page. Its language is that of its `lang`.
	`${BOX}{all:initial;-webkit-locale:revert-layer;display:block;--app-height:auto}`,
	// The shelf is as tall as the element it is in, when that has a height.
	`${BOX}[data-fills]{display:flex;flex:1 0 auto;flex-direction:column;min-height:100%}`,
].join("");
/** Classes that an open book puts on the page around it. */
const ON_THE_PAGE =
	/^(html)?\.(reader-scrollbar-concealed|expanded-player-open)/;

/**
 * The same styles, only for the boxes that `mount` leaves in a page of somebody
 * else's: elements with `data-nanahoshi`, which says "dark" or "light".
 *
 * They go in a layer, and one rule out of it makes those of the page count for
 * nothing inside: what is left is what the web itself would look like.
 */
export function stylesInABox(): Plugin {
	return {
		name: "styles-in-a-box",
		enforce: "post",
		generateBundle(_, bundle) {
			for (const file of Object.values(bundle))
				if (file.type === "asset" && file.fileName.endsWith(".css"))
					file.source = boxed(String(file.source));
		},
	};
}

export function boxed(css: string): string {
	// The page may have another version of Tailwind, with other ideas for these.
	const root = postcss.parse(css.replaceAll("--tw-", "--nanahoshi-tw-"));
	ownKeyframes(root);

	// Not of any element: a layer changes nothing in them.
	const global: ChildNode[] = [];
	const onThePage: Rule[] = [];
	root.walkAtRules(/^(property|font-face|keyframes)$/, (rule) => {
		global.push(rule.remove());
	});
	root.walkRules((rule) => {
		if (rule.selectors.some((selector) => ON_THE_PAGE.test(selector)))
			onThePage.push(rule.clone());
		rule.selectors = [...new Set(rule.selectors.map(inside))];
	});

	const everything = ["", "::before", "::after", "::marker", "::placeholder"]
		.concat("::selection", "::backdrop", "::file-selector-button")
		.map((part) => `:is(${BOX},${BOX} *)${":not(#\\#)".repeat(3)}${part}`);
	return [
		...global,
		`${everything}{all:revert-layer}`,
		`@layer nanahoshi{@layer box{${THE_BOX}}${root}}`,
		...onThePage,
		"body.overflow-hidden{overflow:hidden}",
	].join("");
}

/** The element that a selector paints has to be in a box. */
function inside(selector: string): string {
	const own = selector
		.replace(/\.dark(?![\w\\-])/g, `[data-nanahoshi="dark"]`)
		// Another one of the page, hovered, is not that of a button of ours.
		.replaceAll(":where(.group)", `:where(${BOX} .group)`);
	if (own.startsWith('[data-nanahoshi="dark"]')) return own;
	if (own.startsWith("body.")) return `${own.slice("body".length)} ${BOX}`;
	if (PAGE.test(own))
		return own.replace(PAGE, (page) =>
			// As much weight as it had.
			page.startsWith(":") ? BOX : `:where(${BOX})`,
		);
	const end = pseudoElementOf(own);
	return `${own.slice(0, end)}${INSIDE}${own.slice(end)}`;
}

/** The ones from before "::" existed; the build writes them short. */
const PSEUDO_ELEMENT = /^:(:|(before|after|first-(letter|line))(?![\w-]))/;

/** Where its "::before" starts, or its end. */
function pseudoElementOf(selector: string): number {
	let depth = 0;
	for (let at = 0; at < selector.length; at++) {
		const letter = selector[at];
		if (letter === "\\") at++;
		else if (letter === "(" || letter === "[") depth++;
		else if (letter === ")" || letter === "]") depth--;
		else if (!depth && PSEUDO_ELEMENT.test(selector.slice(at))) return at;
	}
	return selector.length;
}

/** A name of an animation is for the whole page. */
function ownKeyframes(root: postcss.Root) {
	const names: string[] = [];
	root.walkAtRules("keyframes", (rule: AtRule) => {
		names.push(rule.params);
		rule.params = `nanahoshi-${rule.params}`;
	});
	const name = new RegExp(`(?<![\\w-])(${names.join("|")})(?![\\w-])`, "g");
	root.walkDecls(/^(animation|animation-name|--animate-.*)$/, (declared) => {
		declared.value = declared.value.replace(name, "nanahoshi-$1");
	});
}
