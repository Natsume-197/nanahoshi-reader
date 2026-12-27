import { readStyleRules, type StyleDeclaration } from "./css-rules";
import { loadsOutside } from "./outside";

/** What the reader decides for every book, whatever each one says. */
const DECIDED_BY_THE_READER = /(line-height|text-indent|writing-mode)$/;
/** The book is inside a page of the app, and has none of its own. */
const OF_THE_WHOLE_PAGE = /(^|[\s>+~])(html|body)(?![\w-])/i;

/** The style sheet of a book, only for what is inside `scope`. */
export function bookStyleSheet(css: string, scope: string): string {
	const rules = readStyleRules(css)
		.filter(
			({ selectors }) =>
				!selectors.some((selector) => OF_THE_WHOLE_PAGE.test(selector)),
		)
		.map(({ selectors, declarations }) => ({
			selectors,
			declarations: adapt(declarations),
		}));
	rules.push({
		selectors: ["br"],
		// As a block, Firefox gives it no height and Chrome does.
		declarations: [{ property: "display", value: "inline!important" }],
	});
	return rules
		.filter(({ declarations }) => declarations.length)
		.map(({ selectors, declarations }) => {
			const scoped = selectors.map((selector) => `${scope} ${selector}`);
			const body = declarations.map(
				({ property, value }) => `${property}:${value};`,
			);
			return `${scoped.join(",")}{${body.join("")}}`;
		})
		.join("");
}

function adapt(declarations: StyleDeclaration[]): StyleDeclaration[] {
	const kept = declarations.filter(
		({ property, value }) =>
			!DECIDED_BY_THE_READER.test(property) && !loadsOutside(value),
	);
	const breaksLines = kept.some(({ property }) => property === "line-break");
	// They go last, so what the book says of the same thing does not win.
	const added = new Map<string, string>();
	for (const { property, value } of kept) {
		const standard = property.replace(/^-(epub|webkit)-/, "");
		if (standard !== property) added.set(standard, value);
		if (property === "font-family") added.set(property, readerFont(value));
		// Otherwise a long row of dots would never be broken.
		if (
			standard === "word-break" &&
			value === "break-all" &&
			!breaksLines &&
			!added.has("line-break")
		)
			added.set("line-break", "loose");
	}
	return [
		...kept,
		...Array.from(added, ([property, value]) => ({ property, value })),
	];
}

/** The font chosen in the settings, for the kind of letter the book asks for. */
function readerFont(value: string): string {
	const kind = /sans-serif/.test(value)
		? { name: "sans-serif", fallback: "Noto Sans JP" }
		: /serif/.test(value) && { name: "serif", fallback: "Noto Serif JP" };
	if (!kind) return value;
	return `var(--font-family-${kind.name}, ${kind.fallback}, ${kind.name})`;
}
