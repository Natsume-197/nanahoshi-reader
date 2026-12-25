import { m } from "../../i18n/paraglide/messages";
import type { HonomiyaManifest } from "../read-listen/manifest";
import { inOrder, namesOf, SYNCED_TEXT } from "./audio-files";
import type { LibraryAudio, LibraryBook, LibraryPlace } from "./place";
import { readAudio, UnplayableError } from "./read-audio";
import { fits, namedBy, readSyncedText } from "./synced-text";

interface Adding {
	place: LibraryPlace;
	/** Everything that came at once and is not a book. */
	audio: File[];
	texts: File[];
	books: LibraryBook[];
	/** The one they are for, if it is known: the open one, or the only one added. */
	into: LibraryBook | undefined;
	/** Asks whose they are; nothing if nobody wants to say. */
	choose: (files: File[]) => Promise<LibraryBook | undefined>;
	/** A file nobody can do anything with. */
	unsupported: (name: string) => string;
}

/** Keeps audiobooks next to their books, and what makes the text follow them. */
export async function addAudio({
	place,
	audio,
	texts,
	books,
	into,
	choose,
	unsupported,
}: Adding): Promise<{
	problems: string[];
	/** The books with new audio and no text that follows it. */
	unsynced: LibraryBook[];
}> {
	const problems: string[] = [];
	const byId = new Map(books.map((book) => [book.id, book]));
	const unsynced = new Map<string, LibraryBook>();
	let rest = inOrder(audio);
	const keep = async (
		book: LibraryBook,
		files: File[],
		text?: { file: File; manifest: HonomiyaManifest },
	) => {
		rest = rest.filter((file) => !files.includes(file));
		// What was just kept counts for the next one.
		const now = byId.get(book.id) ?? book;
		const result = await attach(place, now, files, text);
		const after = { ...now, audio: result.audio };
		byId.set(book.id, after);
		if (after.audio && !after.audio.syncedText) unsynced.set(book.id, after);
		else unsynced.delete(book.id);
		problems.push(...result.problems);
	};

	const manifests: { file: File; manifest: HonomiyaManifest }[] = [];
	for (const file of texts) {
		const manifest = await readSyncedText(file);
		if (manifest) manifests.push({ file, manifest });
		else problems.push(unsupported(file.name));
	}
	for (const text of manifests) {
		const book =
			byId.get(text.manifest.sources.ebook.sha256) ??
			// Without https there was no telling what is inside the book.
			(into && !/^[a-f0-9]{64}$/.test(into.id) ? into : undefined);
		if (!book) {
			problems.push(m["library.synced_text_other_book"](text.file));
			continue;
		}
		const files =
			namedBy(text.manifest, rest) ?? (manifests.length === 1 ? rest : []);
		await keep(book, files, text);
	}

	// "Book.m4b" is the audio of "Book.epub".
	for (const file of [...rest]) {
		const alike = books.filter(
			(book) => bare(book.filename) === bare(file.name),
		);
		if (alike.length === 1 && alike[0]) await keep(alike[0], [file]);
	}

	if (rest.length) {
		const book = into ?? (books.length ? await choose(rest) : undefined);
		if (book) await keep(book, rest);
		else if (!books.length)
			problems.push(
				...rest.map(({ name }) => m["library.audio_needs_book"]({ name })),
			);
	}
	return { problems, unsynced: [...unsynced.values()] };
}

async function attach(
	place: LibraryPlace,
	book: LibraryBook,
	files: File[],
	text?: { file: File; manifest: HonomiyaManifest },
): Promise<{ audio: LibraryAudio | undefined; problems: string[] }> {
	const unchanged = (problem: string) => ({
		audio: book.audio,
		problems: [problem],
	});
	const [first] = files;
	if (!first && !book.audio && text)
		return unchanged(m["library.synced_text_needs_audio"](text.file));
	const { extras } = place;
	try {
		const read = first ? await readAudio(files, Date.now()) : undefined;
		const audio = read?.audio ?? book.audio;
		if (!extras || !audio) return { audio, problems: [] };
		const follows = text && fits(text.manifest, audio.files);
		const problems =
			text && !follows ? [m["library.synced_text_other_audio"](text.file)] : [];
		if (!read && !follows) return { audio, problems };
		const kept = {
			...audio,
			...(follows && { syncedText: SYNCED_TEXT }),
		};
		await extras.save(
			{ id: book.id, audio: kept },
			{
				...(read &&
					Object.fromEntries(namesOf(book.audio).map((name) => [name, null]))),
				...read?.blobs,
				...(follows && { [SYNCED_TEXT]: text.file }),
			},
		);
		return { audio: kept, problems };
	} catch (error) {
		console.error(error);
		const name = first?.name ?? text?.file.name ?? "";
		if (error instanceof UnplayableError)
			return unchanged(m["library.audio_unplayable"]({ name: error.filename }));
		return unchanged(
			error instanceof DOMException && error.name === "QuotaExceededError"
				? m["library.no_space"]({ name })
				: m["library.unreadable"]({ name }),
		);
	}
}

const bare = (filename: string) =>
	filename.replace(/((\.kepub)?\.[^.]+|\.fb2\.zip)$/i, "").normalize("NFC");
