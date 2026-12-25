import { ebookSourceFormatForFilename } from "@reader/parser/formats";

/** The formats people know by name; the rarer ones open too. */
export const FORMAT_NAMES = [
	"EPUB",
	"PDF",
	"MOBI",
	"AZW3",
	"FB2",
	"CBZ",
	"CBR",
	"CB7",
];

export interface DeviceBook {
	/** Names the content: the same file is the same book, whatever its name. */
	id: string;
	filename: string;
	file: Blob;
}

export const canOpen = (filename: string) =>
	ebookSourceFormatForFilename(filename) !== null;

export const bookName = (filename: string) =>
	filename.replace(/(\.kepub)?\.[^.]+$/i, "") || filename;

export async function readBook(file: File): Promise<DeviceBook> {
	// Copied into memory: a file changed or moved on disk would stop opening.
	const bytes = await file.arrayBuffer();
	return {
		id: await fingerprint(bytes, file),
		filename: file.name,
		file: new Blob([bytes], { type: file.type }),
	};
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
