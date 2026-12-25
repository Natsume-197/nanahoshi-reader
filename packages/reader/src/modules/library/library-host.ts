import type {
	ReaderHost,
	ReaderProgressStore,
	ReaderProgressUpdate,
} from "../../host/reader-host";
import { audiobookId } from "./audio-files";
import type { LibraryBook, LibraryPlace, LibraryProgress } from "./place";

/** What the reader needs to open the books of a place and keep their pages. */
export function libraryHost(
	place: LibraryPlace,
): Pick<ReaderHost, "openFile" | "cacheFiles" | "progress"> {
	return {
		async openFile(book) {
			const blob = await place.read(book.id);
			// It only orders the shelf: the book opens even if it cannot be noted.
			void place
				.save({ id: book.id, openedAt: Date.now() })
				.catch(console.error);
			return { filename: book.filename ?? "", blob };
		},
		cacheFiles: false,
		progress: libraryProgress(place),
	};
}

export function libraryProgress(place: LibraryPlace): ReaderProgressStore {
	// Remembered, so that saving on the way out is a single step.
	const known = new Map<string, LibraryProgress>();
	return {
		async load(id) {
			const book = (await place.list()).find((book) => book.id === id);
			if (!book?.progress) return null;
			known.set(id, book.progress);
			return book.progress;
		},
		async save(id, update) {
			const progress = nextProgress(known.get(id), update);
			if (!progress) return;
			known.set(id, progress);
			await place.save({ id, progress });
		},
	};
}

/** Nothing when the update does not move the book on from where it was. */
export function nextProgress(
	before: LibraryProgress | undefined,
	{
		exploredCharCount,
		bookCharCount,
		modifiedAt,
		status,
	}: ReaderProgressUpdate,
): LibraryProgress | undefined {
	// Leaving a book just marked as finished also says "reading", but no place.
	if (exploredCharCount === undefined || modifiedAt === undefined) return;
	if (before && modifiedAt < before.modifiedAt) return;
	const finished = status === "completed";
	return {
		exploredCharCount,
		bookCharCount,
		modifiedAt,
		finished,
		...(finished && { finishedAt: finishedAt(before) ?? modifiedAt }),
	};
}

const finishedAt = (progress: LibraryProgress | undefined) =>
	progress?.finished ? (progress.finishedAt ?? progress.modifiedAt) : undefined;

/** The books as the statistics name them. Each cover keeps one address. */
export function libraryBooks(place: LibraryPlace) {
	const covers = new Map<string, string>();
	return async () =>
		(await place.list()).flatMap(
			({ id, title, cover, progress, audio, listening }) => {
				if (cover && !covers.has(id))
					covers.set(id, URL.createObjectURL(cover));
				const book = { title, cover: covers.get(id) };
				return [
					{ id, ...book, finishedAt: finishedAt(progress) },
					// It stays known without its files: what was heard of it remains.
					...(audio || listening
						? [
								{
									id: audiobookId(id),
									...book,
									finishedAt: listening?.finishedAt,
									mediaType: "audiobook" as const,
								},
							]
						: []),
				];
			},
		);
}

/** How far it is, by whatever was done last: reading it or listening to it. */
export function goneThrough({
	progress,
	listening,
}: LibraryBook):
	| { medium: "reading" | "listening"; finished: boolean; share?: number }
	| undefined {
	const read = readShare(progress);
	if (
		listening?.duration &&
		listening.seconds > 0 &&
		listening.modifiedAt > (progress?.modifiedAt ?? 0)
	)
		return {
			medium: "listening",
			finished: listening.finished,
			share: Math.min(1, listening.seconds / listening.duration),
		};
	return (
		progress && {
			medium: "reading",
			finished: progress.finished,
			share: read,
		}
	);
}

/** From 0 to 1; nothing for a book nobody has begun. */
export function readShare(progress: LibraryProgress | undefined) {
	if (!progress?.bookCharCount || !progress.exploredCharCount) return undefined;
	return Math.min(1, progress.exploredCharCount / progress.bookCharCount);
}
