/** What came inside the book, what the page makes, or a part of itself. */
const OWN = /^(?:#|blob:|data:|nanahoshi:)/i;

/**
 * Whether showing the page would ask somebody for it. A book brings all it
 * needs: one that asks for more tells its author who reads it, and when.
 */
export const isOutside = (address: string) => !OWN.test(address);

/**
 * Everything that loads in a style, looking at how each address starts: there
 * may be another one inside. The spaces are only those of CSS, since any other
 * is already part of the address.
 */
const LOADS =
	/(url|src|image|image-set)\((?=[ \t\n\r\f]*["']?([^"')]{0,10}))/gi;
/** Any letter can be written as its number: `\75rl(…)` is `url(…)`. */
const ESCAPE = /\\(?:([\da-f]{1,6})\s?|(.))/gis;

/** Whether the value of a property loads something from outside. */
export function loadsOutside(value: string): boolean {
	const plain = value.replace(ESCAPE, (_, code?: string, letter = "") => {
		const point = code ? Number.parseInt(code, 16) : 0;
		return code && point <= 0x10ffff ? String.fromCodePoint(point) : letter;
	});
	// Books only know `url()`, and write it plainly.
	for (const [, name, address = ""] of plain.matchAll(LOADS))
		if (name?.toLowerCase() !== "url" || plain !== value || isOutside(address))
			return true;
	return false;
}
