import {
	ebookSourceFormatForFilename,
	openEbook,
	openEpubSource,
} from "@nanahoshi/parser";
import {
	type ReaderBook,
	type ReaderFile,
	readerHost,
} from "../host/reader-host";
import {
	createReaderBookSession,
	type ReaderBookSession,
} from "../session/reader-book-session";
import { openHttpRangeZipSource } from "./http-range-zip-source";
import { openLazyHtmlBook } from "./lazy-html-book";
import { loadEbook } from "./load-ebook";
import { readBookFile } from "./read-book-file";
import {
	getCachedReaderBookFile,
	getReaderBookCacheGeneration,
	getReaderBookFacts,
	putReaderBookFacts,
	readerBookCacheKey,
	readerBookFactsFromData,
} from "./reader-book-cache";
import {
	getReaderBookMemoryCache,
	putReaderBookMemoryCache,
} from "./reader-book-memory-cache";
import type { ReaderSourceFormat } from "./types";

export interface LoadBookCallbacks {
	/** 0–1, or undefined while the size is unknown. */
	onDownloadProgress?: (progress: number | undefined) => void;
	onParsing?: () => void;
}

export type LoadedReaderBook = ReaderBookSession;

/** Downloads and parses one ebook for the active reading session. */
export async function loadBookForReader({
	book,
	bookTitle,
	sourceFormat,
	allowLazySections = false,
	callbacks = {},
	signal,
}: {
	book: ReaderBook;
	/** Shown when the file does not name itself. */
	bookTitle: string;
	sourceFormat?: ReaderSourceFormat;
	/** Only paginated text can consume section HTML independently. */
	allowLazySections?: boolean;
	callbacks?: LoadBookCallbacks;
	/** Owned by this opening; shared cache reads and writes are never aborted. */
	signal?: AbortSignal;
}): Promise<LoadedReaderBook> {
	signal?.throwIfAborted();

	const { id: uuid, cover } = book;
	const cacheGeneration = getReaderBookCacheGeneration();
	const cacheKey = readerBookCacheKey(book);
	let filename = book.filename ?? undefined;
	const cached =
		cacheKey && !allowLazySections
			? getReaderBookMemoryCache(cacheKey)
			: undefined;
	// A known filename lets an in-memory hit avoid storage and network entirely.
	if (filename) {
		const format = ebookSourceFormatForFilename(filename);
		if (!format || (sourceFormat && format !== sourceFormat)) {
			throw new Error(`Unsupported ebook format: ${filename}`);
		}
		if (cached) {
			cached.cover = cover ?? null;
			return createReaderBookSession({ data: cached });
		}
	}
	let [blob, facts] = cacheKey
		? await Promise.all([
				getCachedReaderBookFile(cacheKey),
				getReaderBookFacts(cacheKey),
			])
		: [undefined, undefined];
	signal?.throwIfAborted();
	let file: ReaderFile | undefined;

	if (!filename || (!blob && facts)) {
		file = await readerHost().openFile(book, { signal });
		filename ??= file.filename;
		blob ??= file.blob;
	}
	signal?.throwIfAborted();
	const resolvedFormat = filename
		? ebookSourceFormatForFilename(filename)
		: undefined;
	if (!resolvedFormat || (sourceFormat && resolvedFormat !== sourceFormat)) {
		throw new Error(`Unsupported ebook format: ${filename ?? "unknown"}`);
	}
	if (cached && cacheGeneration === getReaderBookCacheGeneration()) {
		cached.cover = cover ?? null;
		return createReaderBookSession({ data: cached });
	}

	// Facts make the outline and absolute character coordinates available without
	// walking every chapter again. If bytes are not cached, the same session is
	// backed by HTTP Range instead of a whole-file download.
	const source = blob ?? file?.url;
	if (
		allowLazySections &&
		facts &&
		source &&
		(resolvedFormat === "epub" || resolvedFormat === "kepub")
	) {
		let ebook: Awaited<ReturnType<typeof openEbook>> | undefined;
		try {
			callbacks.onParsing?.();
			ebook =
				typeof source === "string"
					? await openEpubSource(
							await openHttpRangeZipSource(source, signal),
							resolvedFormat,
						)
					: await openEbook(source, { filename });
			signal?.throwIfAborted();
			const lazyBook = await openLazyHtmlBook({
				ebook,
				uuid,
				fallbackTitle: bookTitle,
				document,
				facts,
			});
			signal?.throwIfAborted();
			lazyBook.data.cover = cover ?? null;
			return createReaderBookSession({ data: lazyBook.data, lazyBook });
		} catch {
			// Ownership transfers to the session only after lazy setup succeeds.
			// Cleanup errors must not turn cancellation into a full download.
			await ebook?.close().catch(() => {});
			signal?.throwIfAborted();
			// An old cache or a Range-stripping proxy must never make the book
			// unreadable. The established complete-download path remains the
			// conservative fallback and refreshes the facts below.
		}
	}

	blob ??= await readBookFile({
		book,
		file: file ?? (await readerHost().openFile(book, { signal })),
		cacheGeneration,
		signal,
		onDownloadProgress: (progress) => callbacks.onDownloadProgress?.(progress),
	});
	signal?.throwIfAborted();
	callbacks.onParsing?.();
	const data = await loadEbook(
		uuid,
		blob,
		filename ?? "",
		bookTitle,
		document,
		facts,
		signal,
	);
	signal?.throwIfAborted();
	data.cover = cover ?? null;
	if (cacheKey && cacheGeneration === getReaderBookCacheGeneration()) {
		// Applying valid facts preserves this array, so there is nothing to rewrite.
		if (data.sectionCharacterCounts !== facts?.sectionCharacterCounts) {
			const freshFacts = readerBookFactsFromData(data);
			if (freshFacts)
				void putReaderBookFacts(cacheKey, freshFacts, cacheGeneration);
		}
		if (!allowLazySections) putReaderBookMemoryCache(cacheKey, data);
	}
	return createReaderBookSession({ data });
}
