import { openZip } from "@reader/parser/zip";
import { z } from "zod";
import {
	type CopyPart,
	type LibraryBook,
	type LibraryPlace,
	LibraryTooBigError,
} from "./place";
import { MAX_ZIP_SIZE, writeZip } from "./zip-writer";

const INDEX = "library.json";
const FORMAT = "reader-library";

const entrySchema = z.object({
	id: z.string().min(1),
	filename: z.string().min(1),
	title: z.string(),
	authors: z.array(z.string()),
	addedAt: z.number(),
	openedAt: z.number().optional(),
	progress: z
		.object({
			exploredCharCount: z.number().nonnegative(),
			bookCharCount: z.number().nonnegative(),
			modifiedAt: z.number(),
			finished: z.boolean(),
			finishedAt: z.number().optional(),
		})
		.optional(),
	/** Where the book is inside the copy, and its cover if it has one. */
	file: z.string(),
	picture: z.string().optional(),
});
const indexSchema = z.object({
	format: z.literal(FORMAT),
	books: z.array(entrySchema),
});

export const backupName = (now = new Date()) =>
	`library-${now.toLocaleDateString("sv")}.zip`;

const partFile = ({ name }: CopyPart) => `${name}.json`;

/** A ZIP with every book, to open them anywhere or bring the library back. */
export async function writeBackup(
	place: LibraryPlace,
	parts: CopyPart[] = [],
): Promise<Blob> {
	const books = await place.list();
	// Told at once, and not after reading them all.
	if (books.reduce((total, { size }) => total + size, 0) > MAX_ZIP_SIZE)
		throw new LibraryTooBigError();
	const files: { name: string; blob: Blob }[] = [];
	const entries: z.infer<typeof entrySchema>[] = [];
	const used = new Set<string>();
	for (const { cover, size: _, temporary: __, ...book } of books) {
		const file = `books/${uniqueName(book.filename, used)}`;
		files.push({ name: file, blob: await place.read(book.id) });
		const picture = cover && `covers/${entries.length + 1}.jpg`;
		if (cover && picture) files.push({ name: picture, blob: cover });
		entries.push({ ...book, file, picture });
	}
	const index = { format: FORMAT, books: entries };
	return writeZip([
		{
			name: INDEX,
			blob: new Blob([JSON.stringify(index, null, "\t")]),
		},
		...(await Promise.all(
			parts.map(async (part) => ({
				name: partFile(part),
				blob: new Blob([await part.copy()]),
			})),
		)),
		...files,
	]);
}

/** Brings the books of a copy. The ones already here keep their latest page. */
export async function restoreBackup(
	place: LibraryPlace,
	backup: Blob,
	onProgress: (current: number, total: number) => void,
	parts: CopyPart[] = [],
): Promise<{ books: LibraryBook[]; complete: boolean }> {
	const zip = await openZip(backup);
	const { books } = indexSchema.parse(
		JSON.parse((await zip.text(INDEX)) ?? "null"),
	);
	const here = new Map((await place.list()).map((book) => [book.id, book]));
	const restored: LibraryBook[] = [];
	let complete = true;
	for (const [index, { file, picture, ...entry }] of books.entries()) {
		onProgress(index + 1, books.length);
		const present = here.get(entry.id);
		if (present) {
			if (
				(entry.progress?.modifiedAt ?? 0) > (present.progress?.modifiedAt ?? 0)
			)
				await place.save({ id: entry.id, progress: entry.progress });
			restored.push(present);
			continue;
		}
		const blob = await zip.blob(file, "");
		if (!blob) {
			complete = false;
			continue;
		}
		const book: LibraryBook = {
			...entry,
			size: blob.size,
			cover: picture ? await zip.blob(picture, "image/jpeg") : undefined,
		};
		await place.save(book, blob);
		restored.push(book);
	}
	for (const part of parts) {
		// Copies made before the app had this part come without it.
		const copy = await zip.text(partFile(part));
		if (copy === undefined || copy === null) continue;
		try {
			await part.restore(copy);
		} catch (error) {
			console.error(error);
			complete = false;
		}
	}
	return { books: restored, complete };
}

/** Two books can be called the same; the folder of a ZIP cannot hold both. */
function uniqueName(filename: string, used: Set<string>) {
	const safe = filename.replace(/[/\\:*?"<>|]/g, "_");
	const [, base = safe, extension = ""] =
		safe.match(/^(.+?)((?:\.kepub)?\.[^.]+)$/) ?? [];
	let name = safe;
	for (let copy = 2; used.has(name.toLowerCase()); copy++)
		name = `${base} (${copy})${extension}`;
	used.add(name.toLowerCase());
	return name;
}
