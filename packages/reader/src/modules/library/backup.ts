import { openZip } from "@nanahoshi/parser/zip";
import { z } from "zod";
import { audioType, SYNCED_TEXT, sizeOf } from "./audio-files";
import {
	type CopyPart,
	type LibraryAudio,
	type LibraryBook,
	type LibraryPlace,
	LibraryTooBigError,
} from "./place";
import { MAX_ZIP_SIZE, writeZip } from "./zip-writer";

const INDEX = "library.json";
const FORMAT = "reader-library";

/** For the index and the names of the files, which also take up some of it. */
const ROOM_FOR_THE_REST = 64 * 1024 * 1024;

const audioSchema = z.object({
	title: z.string(),
	authors: z.array(z.string()),
	narrators: z.array(z.string()),
	files: z
		.array(
			z.object({
				name: z.string().min(1),
				filename: z.string(),
				duration: z.number().positive(),
				/** Where it is inside the copy, like the ones below. */
				file: z.string(),
			}),
		)
		.min(1),
	chapters: z.array(
		z.object({
			title: z.string().nullable(),
			startTime: z.number(),
			endTime: z.number(),
		}),
	),
	addedAt: z.number(),
	picture: z.string().optional(),
	syncedText: z.string().optional(),
	syncedFile: z.string().optional(),
});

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
	audio: audioSchema.optional(),
	listening: z
		.object({
			seconds: z.number().nonnegative(),
			duration: z.number().nonnegative(),
			speed: z.number().optional(),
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
): Promise<{ copy: Blob; withoutAudio: boolean }> {
	const books = await place.list();
	// Told at once, and not after reading them all.
	const text = books.reduce((total, { size }) => total + size, 0);
	if (text > MAX_ZIP_SIZE) throw new LibraryTooBigError();
	const audioSize = books.reduce(
		(total, book) => total + sizeOf(book.audio),
		0,
	);
	// The books are worth a copy also when the audio does not fit with them.
	const withAudio = text + audioSize < MAX_ZIP_SIZE - ROOM_FOR_THE_REST;
	const files: { name: string; blob: Blob }[] = [];
	const entries: z.infer<typeof entrySchema>[] = [];
	const used = new Set<string>();
	for (const { cover, size: _, temporary: __, audio, ...book } of books) {
		const file = `books/${uniqueName(book.filename, used)}`;
		files.push({ name: file, blob: await place.read(book.id) });
		const picture = cover && `covers/${entries.length + 1}.jpg`;
		if (cover && picture) files.push({ name: picture, blob: cover });
		entries.push({
			...book,
			file,
			picture,
			audio:
				audio && withAudio
					? await copyAudio(place, book.id, audio, entries.length + 1, files)
					: undefined,
		});
	}
	const index = { format: FORMAT, books: entries };
	const copy = await writeZip([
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
	return { copy, withoutAudio: audioSize > 0 && !withAudio };
}

async function copyAudio(
	place: LibraryPlace,
	id: string,
	{ cover, files, ...audio }: LibraryAudio,
	number: number,
	copied: { name: string; blob: Blob }[],
): Promise<z.infer<typeof audioSchema> | undefined> {
	const { extras } = place;
	if (!extras) return;
	const used = new Set<string>();
	const picture = cover && `covers/${number}-audio.jpg`;
	if (cover && picture) copied.push({ name: picture, blob: cover });
	const put = async (name: string, filename: string) => {
		const file = `audio/${number}/${uniqueName(filename, used)}`;
		copied.push({ name: file, blob: await extras.read(id, name) });
		return file;
	};
	const kept = [];
	for (const { size: _, ...track } of files)
		kept.push({ ...track, file: await put(track.name, track.filename) });
	return {
		...audio,
		picture,
		files: kept,
		syncedFile: audio.syncedText && (await put(audio.syncedText, SYNCED_TEXT)),
	};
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
	for (const [
		index,
		{ file, picture, audio: kept, listening, ...entry },
	] of books.entries()) {
		onProgress(index + 1, books.length);
		const present = here.get(entry.id);
		const bringAudio = async (book: LibraryBook) => {
			if ((listening?.modifiedAt ?? 0) > (book.listening?.modifiedAt ?? 0))
				await place.save({ id: book.id, listening });
			if (!kept || book.audio || !place.extras) return;
			// The book is here already: without its audio it is still a book.
			await restoreAudio(place.extras, book.id, kept, zip).catch((error) => {
				console.error(error);
				complete = false;
			});
		};
		if (present) {
			if (
				(entry.progress?.modifiedAt ?? 0) > (present.progress?.modifiedAt ?? 0)
			)
				await place.save({ id: entry.id, progress: entry.progress });
			await bringAudio(present);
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
		await bringAudio(book);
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

async function restoreAudio(
	extras: NonNullable<LibraryPlace["extras"]>,
	id: string,
	{ picture, syncedFile, files, ...audio }: z.infer<typeof audioSchema>,
	zip: Awaited<ReturnType<typeof openZip>>,
) {
	const blobs: Record<string, Blob> = {};
	const take = async (name: string, file: string, type: string) => {
		const blob = await zip.blob(file, type);
		if (!blob) throw new Error(`The copy has no ${file}`);
		blobs[name] = blob;
		return blob.size;
	};
	const tracks: LibraryAudio["files"] = [];
	for (const { file, ...track } of files) {
		const size = await take(track.name, file, audioType(track.filename));
		tracks.push({ ...track, size });
	}
	if (syncedFile && audio.syncedText)
		await take(audio.syncedText, syncedFile, "application/json");
	await extras.save(
		{
			id,
			audio: {
				...audio,
				files: tracks,
				cover: picture ? await zip.blob(picture, "image/jpeg") : undefined,
			},
		},
		blobs,
	);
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
