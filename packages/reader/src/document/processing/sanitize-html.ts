import createCleaner, { type Config, type DOMPurify } from "dompurify";
import { readInlineStyle } from "./css-rules";
import { isOutside, loadsOutside } from "./outside";

/**
 * The profile both sanitizers share. The default DOMPurify profile keeps
 * everything the nanahoshi-parity reader relies on — HTML + SVG (cover images),
 * ruby/rt/rp (furigana), inline `style`, and `data-*` attributes — while
 * stripping script/handler/`javascript:` vectors. `epub:type` is preserved
 * since some EPUB structural styling keys off it.
 */
const CONFIG: Config = {
	ADD_ATTR: ["epub:type"],
	// The one way to send what somebody types without running any code.
	FORBID_TAGS: ["form"],
	// DOMPurify's default URI allowlist drops `blob:`, but book images are
	// injected as blob: object URLs by getHtmlWithImageSource — without this
	// every image would lose its src. blob: URLs are same-origin, page-created
	// references, so they're safe to allow; javascript:/vbscript: stay blocked.
	// (Default schemes + blob.)
	ALLOWED_URI_REGEXP:
		/^(?:(?:(?:f|ht)tps?|mailto|tel|callto|cid|xmpp|data|blob):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
};

/** Attributes with an address that is loaded with the page, unless it is a link. */
const ADDRESS = /^(?:src|poster|background|(?:xlink:)?href)$/;
/** Those of a drawing that may take their value from an address. */
const PAINT =
	/^(?:fill|stroke|filter|mask|clip-path|marker-(?:start|mid|end))$/;

let cleaner: DOMPurify | undefined;

/** One of our own: these rules are not for whatever else the app cleans. */
function bookCleaner(): DOMPurify {
	if (cleaner) return cleaner;
	cleaner = createCleaner(window);
	cleaner.addHook("uponSanitizeElement", (node, { tagName }) => {
		if (tagName === "style") turnOffStyle(node as Element);
	});
	cleaner.addHook("uponSanitizeAttribute", (element, attribute) => {
		const { attrName: name, attrValue: value } = attribute;
		if (name === "style") {
			if (loadsOutside(value)) attribute.attrValue = withoutOutside(value);
		} else if (name === "srcset") {
			// The packed pictures are in `src`, and nobody resolves these.
			attribute.keepAttr = false;
		} else if (ADDRESS.test(name)) {
			if (isOutside(value) && !element.matches("a, area"))
				attribute.keepAttr = false;
		} else if (PAINT.test(name) && loadsOutside(value))
			attribute.keepAttr = false;
	});
	return cleaner;
}

const withoutOutside = (style: string) =>
	readInlineStyle(style)
		.filter(({ value }) => !loadsOutside(value))
		.map(({ property, value }) => `${property}:${value}`)
		.join(";");

/**
 * A style among the text would be for the whole page, so the browser must not
 * take it. It stays there because the places kept of a book count its letters.
 */
export function turnOffStyle(element: Element) {
	element.setAttribute("type", "off");
}

/**
 * Sanitize untrusted book/EPUB HTML before it is injected into the live app DOM.
 * Book files are attacker-controlled (any user can upload one), so a malicious
 * book must not be able to run `<script>`, inline event handlers
 * (`onerror`/`onload`/…), or `javascript:` URLs in the app's own origin, nor to
 * load or send anything outside of it.
 *
 * DOMPurify already builds a DOM internally, so taking the fragment skips its
 * serialize plus the caller's re-parse of the whole book.
 */
export function sanitizeBookHtmlToFragment(html: string): DocumentFragment {
	return bookCleaner().sanitize(html, {
		...CONFIG,
		RETURN_DOM_FRAGMENT: true,
	});
}

/**
 * Sanitize freshly parsed book HTML in place, before it is cached, so that
 * opening the cached copy doesn't have to run DOMPurify over the whole book
 * again. Callers must record BOOK_SANITIZE_VERSION alongside the result.
 *
 * Packed images are still `nanahoshi:`/dummy-data-URI references at this point (the
 * blob: object URLs only exist per-open), so the internal `nanahoshi:` scheme is
 * allowed here — it is resolved to a same-origin blob URL by
 * getHtmlWithImageSource and never reaches the network. javascript:/vbscript:
 * stay blocked exactly as in the read-time profile.
 *
 * No-ops during SSR (no `window`); the reader only injects content client-side.
 */
export function sanitizeStoredBookHtml(element: HTMLElement): HTMLElement {
	if (typeof window === "undefined") return element;
	bookCleaner().sanitize(element, {
		...CONFIG,
		ALLOWED_URI_REGEXP:
			/^(?:(?:(?:f|ht)tps?|mailto|tel|callto|cid|xmpp|data|blob|Nanahoshi):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
		IN_PLACE: true,
	});
	return element;
}
