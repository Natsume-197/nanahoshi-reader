import type { LibraryBook, LibraryPlace } from "./place";

/** For tests: a place that keeps nothing once they end. */
export function memoryPlace(): LibraryPlace {
	const books = new Map<string, LibraryBook>();
	const files = new Map<string, Blob>();
	return {
		list: async () => [...books.values()],
		async read(id) {
			const file = files.get(id);
			if (!file) throw new Error(`There is no book ${id}`);
			return file;
		},
		async save(book, file) {
			const present = books.get(book.id);
			if (!present && !file) return;
			books.set(book.id, { ...present, ...book } as LibraryBook);
			if (file) files.set(book.id, file);
		},
		async remove(id) {
			books.delete(id);
			for (const key of files.keys())
				if (key === id || key.startsWith(`${id}/`)) files.delete(key);
		},
		extras: {
			async read(id, name) {
				const file = files.get(`${id}/${name}`);
				if (!file) throw new Error(`There is no ${name} in ${id}`);
				return file;
			},
			async save(book, extras) {
				const present = books.get(book.id);
				if (!present) return;
				books.set(book.id, { ...present, ...book });
				for (const [name, file] of Object.entries(extras))
					if (file) files.set(`${book.id}/${name}`, file);
					else files.delete(`${book.id}/${name}`);
			},
		},
	};
}

export const fakeBook = (book: Partial<LibraryBook> = {}): LibraryBook => ({
	id: "book",
	filename: "book.epub",
	title: "Book",
	authors: [],
	size: 4,
	addedAt: 1,
	...book,
});
