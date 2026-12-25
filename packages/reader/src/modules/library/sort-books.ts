import type { LibraryBook } from "./place";

export const SORTS = ["recent", "title", "author"] as const;
export type Sort = (typeof SORTS)[number];

const KEY = "reader-library-sort";

export function loadSort(): Sort {
	try {
		const kept = localStorage.getItem(KEY) as Sort;
		return SORTS.includes(kept) ? kept : "recent";
	} catch {
		return "recent";
	}
}

export function saveSort(sort: Sort) {
	try {
		localStorage.setItem(KEY, sort);
	} catch {
		// It lasts as long as the page.
	}
}

const lastUsed = ({ addedAt, openedAt = 0 }: LibraryBook) =>
	Math.max(addedAt, openedAt);

export function sortBooks(books: LibraryBook[], sort: Sort, locale: string) {
	const { compare } = new Intl.Collator(locale, { numeric: true });
	const byTitle = (a: LibraryBook, b: LibraryBook) => compare(a.title, b.title);
	return [...books].sort((a, b) => {
		if (sort === "recent") return lastUsed(b) - lastUsed(a) || byTitle(a, b);
		if (sort === "title") return byTitle(a, b);
		const [first, second] = [a.authors[0], b.authors[0]];
		// Those nobody signs go last.
		if (!first || !second)
			return Number(!first) - Number(!second) || byTitle(a, b);
		return compare(first, second) || byTitle(a, b);
	});
}

export function searchBooks(books: LibraryBook[], query: string) {
	const words = plain(query).split(/\s+/).filter(Boolean);
	return books.filter(({ title, authors, filename }) => {
		const text = plain([title, ...authors, filename].join(" "));
		return words.every((word) => text.includes(word));
	});
}

/** Without accents, capitals or wide letters: nobody types them to search. */
const plain = (text: string) =>
	text
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.normalize("NFKC")
		.toLowerCase();

/** With fewer, all of them are in sight and there is nothing to look for. */
export const WORTH_SEARCHING = 7;
