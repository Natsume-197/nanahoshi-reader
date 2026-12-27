/** What a dictionary said of the sentences of a book, without the text. */
export interface KnownBook {
	id: string;
	/** When it was finished or last added to. */
	at: number;
	/** All of the book is here, and not only what was read. */
	whole: boolean;
	/** The fingerprint of each sentence, and its words in the same order. */
	sentences: number[];
	words: number[][];
	/** How the words of each sentence are read there, one on each line. */
	readings: (string | undefined)[];
}

const BOOKS = "books";
/** Dictionaries get better: later, a book is asked about again. */
const OLDEST = 30 * 24 * 60 * 60 * 1000;
/** Books are removed elsewhere, so the ones not opened lately go. */
const MOST = 40;

let opened: Promise<IDBDatabase> | undefined;

function open() {
	opened ??= new Promise((resolve, reject) => {
		const opening = indexedDB.open("reader-words", 1);
		opening.onupgradeneeded = () =>
			opening.result
				.createObjectStore(BOOKS, { keyPath: "id" })
				.createIndex("at", "at");
		opening.onerror = () => reject(opening.error);
		opening.onsuccess = () => resolve(opening.result);
	});
	return opened;
}

const done = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

/** Private windows may have nowhere to keep it: then it is asked every time. */
export async function readKnownBook(id: string) {
	try {
		const books = (await open()).transaction(BOOKS).objectStore(BOOKS);
		const found: KnownBook | undefined = await done(books.get(id));
		// There are books from before the readings: they are asked again.
		if (!found?.readings || Date.now() - found.at > OLDEST) return undefined;
		return found;
	} catch {
		return undefined;
	}
}

export async function keepKnownBook(book: KnownBook) {
	try {
		const work = (await open()).transaction(BOOKS, "readwrite");
		const books = work.objectStore(BOOKS);
		books.put(book);
		const keys = await done(books.index("at").getAllKeys());
		for (const key of keys.slice(0, -MOST)) books.delete(key);
	} catch {
		// The next time it is asked again.
	}
}

/** 53 bits of a text: the same sentence is found again without keeping it. */
export function fingerprint(text: string) {
	let high = 0xdeadbeef;
	let low = 0x41c6ce57;
	for (let index = 0; index < text.length; index++) {
		const code = text.charCodeAt(index);
		high = Math.imul(high ^ code, 2654435761);
		low = Math.imul(low ^ code, 1597334677);
	}
	high = Math.imul(high ^ (high >>> 16), 2246822507);
	high ^= Math.imul(low ^ (low >>> 13), 3266489909);
	low = Math.imul(low ^ (low >>> 16), 2246822507);
	low ^= Math.imul(high ^ (high >>> 13), 3266489909);
	return 4294967296 * (2097151 & low) + (high >>> 0);
}
