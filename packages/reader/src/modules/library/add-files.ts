import { ebookSourceFormatForFilename } from "@nanahoshi/parser/formats";
import { openErrorMessage } from "../../document/open-error";
import { m } from "../../i18n/paraglide/messages";
import { getLocale } from "../../i18n/paraglide/runtime";
import { isAudio } from "./audio-files";
import type { CopyPart, LibraryBook, LibraryPlace } from "./place";
import { readFile } from "./read-file";

/** The formats people know by name; the rarer ones are added too. */
const FORMAT_NAMES = "EPUB PDF MOBI AZW3 FB2 CBZ CBR CB7".split(" ");

/** Maybe a copy of a library: no book ends like this, but for zipped FB2s. */
export const isBackup = (filename: string) =>
	/\.zip$/i.test(filename) && !/\.fb2\.zip$/i.test(filename);

export interface Adding {
	current: number;
	total: number;
}

const isSyncedText = (filename: string) => /\.json$/i.test(filename);

/** Whose the audio is, for the files that come without their book. */
export interface AudioOwner {
	/** The id of the book they were left on. */
	into?: string;
	choose: (files: File[]) => Promise<LibraryBook | undefined>;
}

/** One after another: opening several big books at once takes too much memory. */
export async function addFiles(
	place: LibraryPlace,
	files: File[],
	onProgress: (progress: Adding) => void,
	{ into, choose }: AudioOwner,
	parts?: CopyPart[],
): Promise<{
	added: LibraryBook[];
	problems: string[];
	/** The book, when all the rest is its audio: it is the one to be read. */
	alone?: LibraryBook;
	/** The books with new audio and no text that follows it. */
	unsynced: LibraryBook[];
}> {
	const added: LibraryBook[] = [];
	const ebooks: LibraryBook[] = [];
	const audio: File[] = [];
	const texts: File[] = [];
	const problems: string[] = [];
	// The same for all, so the volumes of a series stay in their order.
	const now = Date.now();
	const here = new Map((await place.list()).map((book) => [book.id, book]));
	for (const [index, file] of files.entries()) {
		onProgress({ current: index + 1, total: files.length });
		const name = file.name;
		const copy = isBackup(name);
		const extra = place.extras && (isAudio(name) || isSyncedText(name));
		if (!extra && !copy && !ebookSourceFormatForFilename(name)) {
			problems.push(unsupported(name));
			continue;
		}
		if (!(await isReadable(file))) {
			problems.push(m["library.unreadable"]({ name }));
			continue;
		}
		if (extra) {
			// Once the books are in, which may come after them.
			(isAudio(name) ? audio : texts).push(file);
			continue;
		}
		try {
			if (copy) {
				const { restoreBackup } = await import("./backup");
				const { books, complete } = await restoreBackup(
					place,
					file,
					(current, total) => onProgress({ current, total }),
					parts,
				);
				added.push(...books);
				for (const book of books) here.set(book.id, book);
				if (!complete) problems.push(m["library.incomplete"]({ name }));
				continue;
			}
			const read = await readFile(file, now);
			const present = here.get(read.book.id);
			if (!present) {
				await place.save(read.book, read.file);
				here.set(read.book.id, read.book);
			}
			const book = present ?? read.book;
			added.push(book);
			ebooks.push(book);
		} catch (error) {
			const reason = openErrorMessage(error);
			problems.push(
				copy ? unsupported(name) : m["library.broken"]({ name, reason }),
			);
		}
	}
	// Not the only good one of several: the audio may be for the one that failed.
	const alone =
		files.length - audio.length - texts.length === 1 ? ebooks[0] : undefined;
	const unsynced: LibraryBook[] = [];
	if (audio.length || texts.length) {
		const { addAudio } = await import("./add-audio");
		const heard = await addAudio({
			place,
			audio,
			texts,
			books: [...here.values()],
			into: alone ?? (into ? here.get(into) : undefined),
			choose,
			unsupported,
		});
		problems.push(...heard.problems);
		unsynced.push(...heard.unsynced);
	}
	return { added, problems, alone, unsynced };
}

/** Also false for a folder, and for a file that is no longer where it was. */
const isReadable = (file: File) =>
	file
		.slice(0, 1)
		.arrayBuffer()
		.then(
			() => true,
			() => false,
		);

const unsupported = (name: string) =>
	m["library.unsupported"]({
		name,
		formats: new Intl.ListFormat(getLocale(), { type: "disjunction" }).format(
			FORMAT_NAMES,
		),
	});
