import type { LibraryBook, LibraryPlace } from "./place";

// Apart, so that listing the shelf never touches the files.
const BOOKS = "books";
const FILES = "files";

/** Keeps the books in this browser. Nothing leaves the device. */
export function devicePlace(database = "reader-library"): LibraryPlace {
	/** The ones the browser had no room for. */
	const temporary = new Map<
		string,
		{ book: LibraryBook; file: Blob; extras: Map<string, Blob> }
	>();
	const listeners = new Set<() => void>();
	const otherWindows =
		typeof BroadcastChannel === "undefined"
			? undefined
			: new BroadcastChannel(database);
	const tell = () => {
		for (const listener of listeners) listener();
	};
	otherWindows?.addEventListener("message", tell);
	const changed = () => {
		tell();
		otherWindows?.postMessage("changed");
	};

	return {
		async list() {
			const kept = await transaction(database, "readonly", (stores) =>
				stores.books.getAll(),
			).catch((error) => {
				// Some private windows forbid storage; the open page still works.
				console.error(error);
				return [];
			});
			return [
				...(kept as LibraryBook[]),
				...[...temporary.values()].map(({ book }) => book),
			];
		},

		async read(id) {
			const file =
				temporary.get(id)?.file ??
				(await transaction(database, "readonly", (stores) =>
					stores.files.get(id),
				));
			if (!file) throw new Error(`There is no book ${id}`);
			return file as Blob;
		},

		async save(book, file) {
			const unkept = temporary.get(book.id);
			if (unkept) {
				unkept.book = { ...unkept.book, ...book };
				changed();
				return;
			}
			try {
				await transaction(database, "readwrite", (stores) => {
					const reading = stores.books.get(book.id);
					reading.onsuccess = () => {
						if (!reading.result && !file) return;
						stores.books.put({ ...reading.result, ...book });
						if (file) stores.files.put(file, book.id);
					};
					return reading;
				});
			} catch (error) {
				if (!file) throw error;
				console.error(error);
				temporary.set(book.id, {
					book: { ...(book as LibraryBook), temporary: true },
					file,
					extras: new Map(),
				});
			}
			// Otherwise the browser may delete them when it runs out of space.
			if (file) void navigator.storage?.persist?.().catch(() => {});
			changed();
		},

		async remove(id) {
			if (!temporary.delete(id))
				await transaction(database, "readwrite", (stores) => {
					stores.files.delete(id);
					// "0" is what comes right after "/".
					stores.files.delete(
						IDBKeyRange.bound(`${id}/`, `${id}0`, false, true),
					);
					return stores.books.delete(id);
				});
			changed();
		},

		extras: {
			async read(id, name) {
				const unkept = temporary.get(id);
				const file = unkept
					? unkept.extras.get(name)
					: await transaction(database, "readonly", (stores) =>
							stores.files.get(`${id}/${name}`),
						);
				if (!file) throw new Error(`There is no ${name} in ${id}`);
				return file as Blob;
			},
			async save(book, extras) {
				const unkept = temporary.get(book.id);
				if (unkept) {
					unkept.book = { ...unkept.book, ...book };
					for (const [name, file] of Object.entries(extras))
						if (file) unkept.extras.set(name, file);
						else unkept.extras.delete(name);
				} else
					await transaction(database, "readwrite", (stores) => {
						const reading = stores.books.get(book.id);
						reading.onsuccess = () => {
							if (!reading.result) return;
							stores.books.put({ ...reading.result, ...book });
							for (const [name, file] of Object.entries(extras)) {
								const key = `${book.id}/${name}`;
								if (file) stores.files.put(file, key);
								else stores.files.delete(key);
							}
						};
						return reading;
					});
				changed();
			},
		},

		// Asked to the browser on the first book, see `save`.
		isSafe: async () => (await navigator.storage?.persisted?.()) ?? false,

		watch(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
	};
}

/** Runs one request, and settles when all that it changed is really kept. */
function transaction<T>(
	name: string,
	mode: IDBTransactionMode,
	act: (stores: {
		books: IDBObjectStore;
		files: IDBObjectStore;
	}) => IDBRequest<T>,
): Promise<T> {
	return new Promise((resolve, reject) => {
		const opening = indexedDB.open(name, 1);
		opening.onupgradeneeded = () => {
			opening.result.createObjectStore(BOOKS, { keyPath: "id" });
			opening.result.createObjectStore(FILES);
		};
		opening.onerror = () => reject(opening.error);
		opening.onsuccess = () => {
			const database = opening.result;
			const work = database.transaction([BOOKS, FILES], mode);
			const request = act({
				books: work.objectStore(BOOKS),
				files: work.objectStore(FILES),
			});
			work.oncomplete = () => {
				database.close();
				resolve(request.result);
			};
			work.onabort = () => {
				database.close();
				reject(work.error);
			};
		};
	});
}
