import type {
	AudiobookPlayerData,
	ListeningUpdate,
	PlayerSource,
} from "../player/source";
import type { ReadListenSource } from "../read-listen/read-listen-context";
import { audiobookId, durationOf } from "./audio-files";
import type { LibraryBook, LibraryListening, LibraryPlace } from "./place";

/** The audiobook of a book of the library, ready for the player. */
export interface OpenAudiobook {
	audiobook: AudiobookPlayerData;
	source: PlayerSource;
	/** When there is a text that follows it, for Read & Listen. */
	readListen?: ReadListenSource;
	/** Frees its files. Nothing plays after it. */
	close(): void;
}

export async function openAudiobook(
	place: LibraryPlace,
	{ id, title, authors, cover, filename }: LibraryBook,
): Promise<OpenAudiobook | undefined> {
	const { extras } = place;
	// What the shelf knew may be from before the last time it was listened to.
	const book = (await place.list()).find((book) => book.id === id);
	const audio = book?.audio;
	if (!extras || !audio) return;
	const files = await Promise.all(
		audio.files.map(({ name }) => extras.read(id, name)),
	);
	const urls = files.map((file) => URL.createObjectURL(file));
	const picture = audio.cover ?? cover;
	const coverUrl = picture && URL.createObjectURL(picture);
	const uuid = audiobookId(id);
	const audiobook: AudiobookPlayerData = {
		uuid,
		title: audio.title || title,
		filename,
		cover: coverUrl ? { src: coverUrl } : null,
		duration: durationOf(audio),
		authors: (audio.authors.length ? audio.authors : authors).map(named),
		narrators: audio.narrators.map(named),
		chapters: audio.chapters.map((chapter, index) => ({ ...chapter, index })),
		audioFiles: audio.files.map(({ duration }, index) => ({ index, duration })),
	};
	const { syncedText } = audio;
	return {
		audiobook,
		source: {
			trackUrl: (_, index) => urls[index] ?? "",
			...listeningProgress(place, id, book.listening),
		},
		readListen: syncedText
			? {
					// Checked when it was added.
					getSession: async () => ({
						pair: { audiobookUuid: uuid },
						alignment: JSON.parse(
							await (await extras.read(id, syncedText)).text(),
						),
					}),
					getAudiobook: async () => audiobook,
				}
			: undefined,
		close() {
			for (const url of urls) URL.revokeObjectURL(url);
			if (coverUrl) URL.revokeObjectURL(coverUrl);
		},
	};
}

const named = (name: string) => ({ name });

/** Remembered, so that saving on the way out is a single step. */
export function listeningProgress(
	place: LibraryPlace,
	id: string,
	known?: LibraryListening,
): Pick<PlayerSource, "loadProgress" | "saveProgress"> {
	let listening = known;
	return {
		loadProgress: async () =>
			listening && {
				currentTimeSeconds: listening.seconds,
				playbackRate: listening.speed,
			},
		async saveProgress(update) {
			listening = nextListening(listening, update, Date.now());
			await place.save({ id, listening });
		},
	};
}

export function nextListening(
	before: LibraryListening | undefined,
	{
		currentTimeSeconds,
		durationSeconds,
		playbackRate,
		status,
	}: ListeningUpdate,
	now: number,
): LibraryListening {
	const seconds = currentTimeSeconds ?? before?.seconds ?? 0;
	const finished = status
		? status === "completed"
		: (before?.finished ?? false);
	return {
		seconds,
		duration: durationSeconds || (before?.duration ?? 0),
		speed: playbackRate ?? before?.speed,
		// Changing the speed, or just opening it, is not going on with it.
		modifiedAt: seconds === before?.seconds ? before.modifiedAt : now,
		finished,
		...(finished && {
			finishedAt: (before?.finished && before.finishedAt) || now,
		}),
	};
}
