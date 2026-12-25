import { useMemo, useRef, useSyncExternalStore } from "react";
import type { LazyHtmlBook } from "../document/lazy-html-book";
import {
	type LoadedReaderBook,
	loadBookForReader,
} from "../document/load-book";
import { loadPdfBytes } from "../document/load-pdf-bytes";
import { openErrorMessage } from "../document/open-error";
import {
	createPdfSections,
	type PdfReaderSource,
} from "../document/pdf-source";
import { formatBookDataHtml } from "../document/processing/format-book-data-html";
import type {
	ReaderBookData,
	ReaderPosition,
	ReaderSourceFormat,
} from "../document/types";
import { type ReaderBook, readerHost } from "../host/reader-host";
import type { ReaderSettings } from "../presentation/settings";
import { readerColumnHeight } from "../renderers/shared/viewport";
import { resolveReadingPosition } from "../session/reader-position";
import { loadLocalReadingPosition } from "../session/reader-session";

export type LoadState =
	| { phase: "loading" | "parsing" }
	/** `progress` is 0–1, or undefined while the download size is unknown. */
	| { phase: "downloading"; progress: number | undefined }
	| { phase: "error"; message: string }
	| {
			phase: "ready";
			data: ReaderBookData;
			html: string;
			position: ReaderPosition | undefined;
			pdfSource?: PdfReaderSource;
			lazyBook?: LazyHtmlBook;
	  };

interface UseBookLoaderArgs {
	book: ReaderBook;
	bookTitle: string;
	sourceFormat?: ReaderSourceFormat;
	/** Paginated and virtualized continuous consume lazy sections. */
	allowLazySections: boolean;
	readerSettings: Pick<
		ReaderSettings,
		"writingMode" | "secondDimensionMaxValue"
	>;
	/** Called once the book is parsed and the restore position is resolved,
	 *  before the reader renders. */
	onLoaded: (result: {
		data: ReaderBookData;
		position: ReaderPosition | undefined;
		positionClockAt: number;
	}) => void;
}

/**
 * Downloads and parses a book for the active reader session, formats the HTML,
 * and resolves the reading marker and automatic position against saved progress.
 */
export function useBookLoader({
	book,
	bookTitle,
	sourceFormat,
	allowLazySections,
	readerSettings,
	onLoaded,
}: UseBookLoaderArgs): LoadState {
	const { id: uuid } = book;
	const onLoadedRef = useRef(onLoaded);
	onLoadedRef.current = onLoaded;

	// The reader may change engine without leaving the route. Re-run only when
	// its required document form changes: lazy sections for paginated/continuous,
	// complete HTML for Focus and Read & Listen.
	// biome-ignore lint/correctness/useExhaustiveDependencies: all other inputs identify the same book and are stable for this route
	const store = useMemo(() => {
		const initialState: LoadState = { phase: "loading" };
		let state: LoadState = initialState;
		return {
			getSnapshot: () => state,
			getServerSnapshot: () => initialState,
			subscribe: (notify: () => void) => {
				const setLoadState = (next: LoadState) => {
					state = next;
					notify();
				};
				let cancelled = false;
				const controller = new AbortController();
				const { signal } = controller;
				const objectUrls: string[] = [];
				let bookSession: LoadedReaderBook | undefined;

				(async () => {
					try {
						const localPosition = loadLocalReadingPosition(uuid);
						// Fetched in parallel with download and parsing.
						const savedProgressPromise = loadSavedProgress(uuid, signal);

						if (sourceFormat === "pdf") {
							const pdfData = await loadPdfBytes({
								book,
								signal,
								onDownloadProgress: (progress) => {
									if (!cancelled)
										setLoadState({ phase: "downloading", progress });
								},
							});
							if (cancelled) return;
							setLoadState({ phase: "parsing" });
							const savedProgress = await savedProgressPromise;
							if (cancelled) return;
							const expectedPageCount = Math.max(1, book.pageCount ?? 1);
							const position = resolveReadingPosition(
								localPosition,
								savedProgress,
								// Unknown is not one page: that would turn 13 of 24 into 1 of 1.
								book.pageCount ?? undefined,
							);
							const sections = createPdfSections(expectedPageCount);
							const data: ReaderBookData = {
								uuid,
								sourceFormat: "pdf",
								contentForm: book.contentForm ?? "text",
								title: bookTitle,
								cover: book.cover,
								language: book.language ?? "",
								elementHtml: "",
								styleSheet: "",
								blobs: {},
								characters: expectedPageCount,
								sections,
							};
							onLoadedRef.current({
								data,
								position,
								positionClockAt: Math.max(
									savedProgress.modifiedAt,
									localPosition?.modifiedAt ?? 0,
								),
							});
							setLoadState({
								phase: "ready",
								data,
								html: "",
								position,
								pdfSource: {
									data: pdfData,
									name: book.filename ?? `${bookTitle}.pdf`,
									previewUrl: book.cover ?? undefined,
								},
							});
							return;
						}

						bookSession = await loadBookForReader({
							book,
							bookTitle,
							sourceFormat,
							allowLazySections,
							signal,
							callbacks: {
								onDownloadProgress: (progress) => {
									if (!cancelled)
										setLoadState({ phase: "downloading", progress });
								},
								onParsing: () => {
									if (!cancelled) setLoadState({ phase: "parsing" });
								},
							},
						});
						if (cancelled) {
							await bookSession.dispose();
							return;
						}
						const { data, lazyBook } = bookSession;

						// Formatting does not depend on progress, so it overlaps that request.
						// Mirrors the max-height caps in reader.css (100vh, and
						// --book-content-child-height in vertical mode).
						const imageFitHeight = readerColumnHeight(
							readerSettings.writingMode === "vertical-rl",
							readerSettings.secondDimensionMaxValue,
						);
						const formatted = lazyBook
							? undefined
							: await formatBookDataHtml(data, document, imageFitHeight);
						const renderedData = formatted
							? { ...data, styleSheet: formatted.styleSheet }
							: data;
						if (formatted) objectUrls.push(...formatted.objectUrls);
						if (cancelled) {
							for (const url of objectUrls) {
								URL.revokeObjectURL(url);
							}
							return;
						}
						const savedProgress = await savedProgressPromise;
						if (cancelled) return;
						const position = resolveReadingPosition(
							localPosition,
							savedProgress,
							data.characters,
						);

						onLoadedRef.current({
							data: renderedData,
							position,
							positionClockAt: Math.max(
								savedProgress.modifiedAt,
								localPosition?.modifiedAt ?? 0,
							),
						});
						setLoadState({
							phase: "ready",
							data: renderedData,
							html: formatted?.elementHtml ?? "",
							position,
							lazyBook,
						});
					} catch (error) {
						if (!cancelled) {
							setLoadState({
								phase: "error",
								message: openErrorMessage(error),
							});
						}
					}
				})();

				return () => {
					cancelled = true;
					controller.abort();
					for (const url of objectUrls) {
						URL.revokeObjectURL(url);
					}
					void bookSession?.dispose();
				};
			},
		};
	}, [uuid, allowLazySections, book.source]);

	return useSyncExternalStore(
		store.subscribe,
		store.getSnapshot,
		store.getServerSnapshot,
	);
}

const NO_PROGRESS = { exploredCharCount: 0, bookCharCount: 0, modifiedAt: 0 };

/** Unreachable progress never stops a book from opening at its local position. */
async function loadSavedProgress(bookId: string, signal: AbortSignal) {
	try {
		return (
			(await readerHost().progress?.load(bookId, { signal })) ?? NO_PROGRESS
		);
	} catch {
		return NO_PROGRESS;
	}
}
