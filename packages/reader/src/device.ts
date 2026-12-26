import { clearReaderBookCache } from "./document/reader-book-cache";
import { clearReaderStorage } from "./presentation/reader-storage";

/**
 * Forgets what the reader keeps on this device for whoever is leaving it: their
 * settings and themes, their reading points and the files of their books. For
 * an app with accounts, when somebody signs out. The place in each book, a
 * library kept on the device and the sessions still to be sent are not touched.
 */
export async function forgetReaderData(): Promise<void> {
	await clearReaderBookCache();
	clearReaderStorage();
}
