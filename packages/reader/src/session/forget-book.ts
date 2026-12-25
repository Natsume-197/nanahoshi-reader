import { READER_STORAGE_KEYS } from "../presentation/reader-storage";
import { positionKey } from "./reader-session";

/** Forgets what the reader remembers of a book on this device. */
export function forgetBook(id: string) {
	try {
		window.localStorage.removeItem(positionKey(id));
		for (const key of [
			READER_STORAGE_KEYS.manualReadingPoints,
			READER_STORAGE_KEYS.pdfViews,
			READER_STORAGE_KEYS.presentationPreferences,
		]) {
			const byBook = JSON.parse(window.localStorage.getItem(key) ?? "{}");
			if (!(id in byBook)) continue;
			delete byBook[id];
			window.localStorage.setItem(key, JSON.stringify(byBook));
		}
	} catch {
		// Private storage may be closed: then there is nothing to forget either.
	}
}
