import type { LibraryAudio } from "./place";

const TYPES: Record<string, string> = {
	mp3: "audio/mpeg",
	m4a: "audio/mp4",
	m4b: "audio/mp4",
	mp4: "audio/mp4",
	aac: "audio/aac",
	ogg: "audio/ogg",
	oga: "audio/ogg",
	opus: "audio/ogg",
	flac: "audio/flac",
	wav: "audio/wav",
	webm: "audio/webm",
};

const extension = (filename: string) =>
	filename.split(".").pop()?.toLowerCase() ?? "";

export const isAudio = (filename: string) => extension(filename) in TYPES;
export const audioType = (filename: string) =>
	TYPES[extension(filename)] ?? "audio/mpeg";

/** Track 2 before track 10. */
export const inOrder = <T extends { name: string }>(files: T[]) => {
	const { compare } = new Intl.Collator(undefined, { numeric: true });
	return [...files].sort((a, b) => compare(a.name, b.name));
};

const PREFIX = "audio-";
export const SYNCED_TEXT = "synced-text.json";
export const trackName = (index: number) => `${PREFIX}${index + 1}`;

/** The names the audio of a book takes up in its place. */
export const namesOf = (audio: LibraryAudio | undefined) =>
	audio
		? [
				...audio.files.map(({ name }) => name),
				...(audio.syncedText ? [audio.syncedText] : []),
			]
		: [];

export const durationOf = ({ files }: LibraryAudio) =>
	files.reduce((total, { duration }) => total + duration, 0);

export const sizeOf = (audio: LibraryAudio | undefined) =>
	audio?.files.reduce((total, { size }) => total + size, 0) ?? 0;

// The audiobook keeps its own sessions, apart from those of its text.
const SUFFIX = ":audio";
export const audiobookId = (bookId: string) => `${bookId}${SUFFIX}`;
/** The book of an audiobook; nothing when the id is that of a book. */
export const bookOfAudiobook = (id: string) =>
	id.endsWith(SUFFIX) ? id.slice(0, -SUFFIX.length) : undefined;
