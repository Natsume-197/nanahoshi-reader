import {
	type ReaderBook,
	type ReaderFile,
	readerHost,
} from "../host/reader-host";
import { fetchReaderFile } from "./fetch-reader-file";
import { readBlobWithProgress } from "./processing/fetch-with-progress";
import {
	putCachedReaderBookFile,
	readerBookCacheKey,
} from "./reader-book-cache";

/** The whole file: the bytes the host already had, or a download kept for next time. */
export async function readBookFile({
	book,
	file,
	cacheGeneration,
	signal,
	onDownloadProgress,
}: {
	book: ReaderBook;
	file: ReaderFile;
	/** Captured before the load, so a sign-out meanwhile leaves nothing cached. */
	cacheGeneration: number;
	signal?: AbortSignal;
	onDownloadProgress: (progress: number | undefined) => void;
}): Promise<Blob> {
	if (file.blob) return file.blob;
	onDownloadProgress(0);
	const response = await fetchReaderFile(file.url, signal);
	if (!response.ok) {
		throw new Error(`Download failed with status ${response.status}`);
	}
	const blob = await readBlobWithProgress(
		response,
		onDownloadProgress,
		book.size ?? undefined,
	);
	signal?.throwIfAborted();
	const cacheKey = readerBookCacheKey(book);
	if (cacheKey && readerHost().cacheFiles !== false)
		void putCachedReaderBookFile(cacheKey, blob, cacheGeneration);
	return blob;
}
