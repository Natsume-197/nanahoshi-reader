export interface StyleDeclaration {
	property: string;
	value: string;
}

export interface StyleRule {
	selectors: string[];
	declarations: StyleDeclaration[];
}

const STRING = /"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/;
const STRING_OR_COMMENT = new RegExp(
	`${STRING.source}|/\\*.*?(?:\\*/|$)`,
	"gs",
);
const MARK = new RegExp(`${STRING.source}|\\\\.|[()[\\]{},;:]`, "gs");

/**
 * The plain rules of a style sheet, in their order. What is inside an at-rule
 * (`@media`, `@font-face`…) stays out, and a declaration nobody understands is
 * skipped without losing the ones around it, as browsers do.
 */
export function readStyleRules(css: string): StyleRule[] {
	const text = css.replace(STRING_OR_COMMENT, (piece) =>
		piece.startsWith("/*") ? "" : piece,
	);
	const rules: StyleRule[] = [];
	let from = 0;
	while (from < text.length) {
		const isAtRule = text.slice(from).trimStart().startsWith("@");
		const end = find(text, isAtRule ? "{;" : "{}", from);
		if (text[end] !== "{") {
			from = end + 1;
			continue;
		}
		const close = findClosing(text, end);
		const selectors = split(text.slice(from, end), ",");
		if (!isAtRule && selectors.length)
			rules.push({
				selectors,
				declarations: readDeclarations(text.slice(end + 1, close)),
			});
		from = close + 1;
	}
	return rules;
}

function readDeclarations(block: string): StyleDeclaration[] {
	return split(block, ";").flatMap((piece) => {
		const colon = find(piece, ":");
		const name = piece.slice(0, colon).trim();
		const value = piece.slice(colon + 1).trim();
		if (!value || !/^[-\w]+$/.test(name)) return [];
		// Only the names that a book makes up tell capitals apart.
		const property = name.startsWith("--") ? name : name.toLowerCase();
		return [{ property, value }];
	});
}

/** The first of some characters that is not in a string or in brackets. */
function find(text: string, characters: string, from = 0): number {
	const marks = new RegExp(MARK);
	marks.lastIndex = from;
	let depth = 0;
	for (let found = marks.exec(text); found; found = marks.exec(text)) {
		const [mark] = found;
		if (!depth && characters.includes(mark)) return found.index;
		if (mark === "(" || mark === "[") depth += 1;
		else if (mark === ")" || mark === "]") depth = Math.max(0, depth - 1);
	}
	return text.length;
}

function findClosing(text: string, opening: number): number {
	let at = opening;
	for (let depth = 1; depth; ) {
		at = find(text, "{}", at + 1);
		if (at === text.length) break;
		depth += text[at] === "{" ? 1 : -1;
	}
	return at;
}

function split(text: string, separator: string): string[] {
	const pieces: string[] = [];
	for (let from = 0; from <= text.length; ) {
		const end = find(text, separator, from);
		pieces.push(text.slice(from, end).trim());
		from = end + 1;
	}
	return pieces.filter(Boolean);
}
