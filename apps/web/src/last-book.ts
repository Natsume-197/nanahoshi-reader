import type { DeviceBook } from "./book-file";

/**
 * The last book opened, kept on this device so a reload or tomorrow's visit
 * finds it. Its reading position is the reader's business, not kept here.
 */
const DATABASE = "reader-web";
const STORE = "books";
const LAST = "last";

export async function loadLastBook(): Promise<DeviceBook | undefined> {
	return run("readonly", (store) => store.get(LAST));
}

export async function saveLastBook(book: DeviceBook): Promise<void> {
	await run("readwrite", (store) => store.put(book, LAST));
}

function run<T>(
	mode: IDBTransactionMode,
	act: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	return new Promise((resolve, reject) => {
		const opening = indexedDB.open(DATABASE, 1);
		opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
		opening.onerror = () => reject(opening.error);
		opening.onsuccess = () => {
			const database = opening.result;
			const transaction = database.transaction(STORE, mode);
			const request = act(transaction.objectStore(STORE));
			// A write only counts once the transaction is finished.
			transaction.oncomplete = () => {
				database.close();
				resolve(request.result);
			};
			transaction.onabort = () => {
				database.close();
				reject(transaction.error);
			};
		};
	});
}
