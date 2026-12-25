import { type EbookResource, openEbook } from "@reader/parser";
import type { LibraryBook } from "./place";

/** Twice the widest a cover is drawn on the shelf. */
const COVER_WIDTH = 440;

/** What the shelf shows of a file. Fails when it is not really a book. */
export async function readFile(
	file: File,
	addedAt: number,
): Promise<{ book: LibraryBook; file: Blob }> {
	// Copied into memory: one changed or moved on disk would stop opening.
	const bytes = await file.arrayBuffer();
	const blob = new Blob([bytes], { type: file.type });
	const document = await openEbook(blob, { filename: file.name });
	try {
		const { title, authors } = document.metadata;
		return {
			book: {
				id: await fingerprint(bytes, file),
				filename: file.name,
				title: bookTitle(title, file.name),
				authors,
				cover: await document
					.openCover()
					.then((cover) => cover && thumbnail(cover))
					// A book without its picture is still a book.
					.catch(() => undefined),
				size: file.size,
				addedAt,
			},
			file: blob,
		};
	} finally {
		await document.close();
	}
}

/** The one the book says, unless a program left there the name of its own file. */
export function bookTitle(title: string, filename: string) {
	const named = title.trim();
	const leftover =
		/^(microsoft \w+ - .*|untitled.*|.*\.(docx?|rtf|odt|indd|qxd|tex|dvi|pdf))$/i;
	return named && !leftover.test(named)
		? named
		: filename.replace(/((\.kepub)?\.[^.]+|\.fb2\.zip)$/i, "") || filename;
}

async function fingerprint(bytes: ArrayBuffer, file: File) {
	// Browsers only offer it over https or on this same computer.
	if (!globalThis.crypto?.subtle)
		return `${file.name}-${file.size}-${file.lastModified}`;
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

async function thumbnail({ data, mediaType }: EbookResource) {
	const url = URL.createObjectURL(
		new Blob([data as BlobPart], { type: mediaType }),
	);
	try {
		// An <img> and not createImageBitmap, which does not draw SVG.
		const image = new Image();
		image.src = url;
		await image.decode();
		const width = Math.min(COVER_WIDTH, image.naturalWidth || COVER_WIDTH);
		const height = Math.round(
			(width * (image.naturalHeight || 1.5)) / (image.naturalWidth || 1),
		);
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext("2d");
		if (!context) return undefined;
		// JPEG has no transparency; without this it would turn black.
		context.fillStyle = "white";
		context.fillRect(0, 0, width, height);
		context.drawImage(image, 0, 0, width, height);
		return await new Promise<Blob | undefined>((resolve) =>
			canvas.toBlob((blob) => resolve(blob ?? undefined), "image/jpeg", 0.85),
		);
	} finally {
		URL.revokeObjectURL(url);
	}
}
