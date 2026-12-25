import { type ReaderBook, readerHost } from "../host/reader-host";
import { readBookFile } from "./read-book-file";
import {
	getCachedReaderBookFile,
	getReaderBookCacheGeneration,
	readerBookCacheKey,
} from "./reader-book-cache";

/**
 * The PDF viewer needs the whole file before its first page, so it is fetched
 * once, shared with every render worker, and kept in the reader cache so a
 * reopen skips the network.
 */
export async function loadPdfBytes({
	book,
	signal,
	onDownloadProgress,
}: {
	book: ReaderBook;
	signal?: AbortSignal;
	onDownloadProgress: (progress: number | undefined) => void;
}): Promise<ArrayBuffer> {
	const cacheGeneration = getReaderBookCacheGeneration();
	const cacheKey = readerBookCacheKey(book);
	const cached = cacheKey ? await getCachedReaderBookFile(cacheKey) : undefined;
	signal?.throwIfAborted();
	if (cached) return cached.arrayBuffer();

	const blob = await readBookFile({
		book,
		file: await readerHost().openFile(book, { signal }),
		cacheGeneration,
		signal,
		onDownloadProgress,
	});
	return blob.arrayBuffer();
}
