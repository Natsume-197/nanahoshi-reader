import { ebookSourceFormatForFilename } from "@reader/parser/formats";
import { openErrorMessage } from "../../document/open-error";
import { m } from "../../i18n/paraglide/messages";
import { getLocale } from "../../i18n/paraglide/runtime";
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

/** One after another: opening several big books at once takes too much memory. */
export async function addFiles(
	place: LibraryPlace,
	files: File[],
	onProgress: (progress: Adding) => void,
	parts?: CopyPart[],
): Promise<{ added: LibraryBook[]; problems: string[] }> {
	const added: LibraryBook[] = [];
	const problems: string[] = [];
	// The same for all, so the volumes of a series stay in their order.
	const now = Date.now();
	const here = new Map((await place.list()).map((book) => [book.id, book]));
	for (const [index, file] of files.entries()) {
		onProgress({ current: index + 1, total: files.length });
		const name = file.name;
		const copy = isBackup(name);
		if (!copy && !ebookSourceFormatForFilename(name)) {
			problems.push(unsupported(name));
			continue;
		}
		if (!(await isReadable(file))) {
			problems.push(m["library.unreadable"]({ name }));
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
				if (!complete) problems.push(m["library.incomplete"]({ name }));
				continue;
			}
			const read = await readFile(file, now);
			const present = here.get(read.book.id);
			if (!present) {
				await place.save(read.book, read.file);
				here.set(read.book.id, read.book);
			}
			added.push(present ?? read.book);
		} catch (error) {
			const reason = openErrorMessage(error);
			problems.push(
				copy ? unsupported(name) : m["library.broken"]({ name, reason }),
			);
		}
	}
	return { added, problems };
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
