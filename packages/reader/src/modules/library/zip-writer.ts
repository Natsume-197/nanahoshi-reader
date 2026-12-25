import { LibraryTooBigError } from "./place";

/**
 * Puts files together in a ZIP as they are, without compressing: books already
 * are. They are pointed to and not copied, so a library bigger than the memory
 * of a phone still fits in one.
 */
export async function writeZip(
	files: { name: string; blob: Blob }[],
): Promise<Blob> {
	const encoder = new TextEncoder();
	const parts: BlobPart[] = [];
	const directory: BlobPart[] = [];
	let offset = 0;
	let directorySize = 0;
	for (const { name, blob } of files) {
		const path = encoder.encode(name);
		const checksum = await crc32(blob);
		// What both records of a file have in common.
		const common = (view: DataView, at: number) => {
			view.setUint16(at, 20, true); // Version that can read it.
			view.setUint16(at + 2, 0x0800, true); // The name is UTF-8.
			view.setUint16(at + 8, 0x21, true); // 1 January 1980: no date.
			view.setUint32(at + 10, checksum, true);
			view.setUint32(at + 14, blob.size, true);
			view.setUint32(at + 18, blob.size, true);
			view.setUint16(at + 22, path.length, true);
		};
		const local = new DataView(new ArrayBuffer(30));
		local.setUint32(0, 0x04034b50, true);
		common(local, 4);
		const entry = new DataView(new ArrayBuffer(46));
		entry.setUint32(0, 0x02014b50, true);
		entry.setUint16(4, 20, true);
		common(entry, 6);
		entry.setUint32(42, offset, true);
		parts.push(local.buffer, path, blob);
		directory.push(entry.buffer, path);
		offset += 30 + path.length + blob.size;
		directorySize += 46 + path.length;
	}
	if (offset + directorySize > MAX_ZIP_SIZE || files.length > 0xfffe)
		throw new LibraryTooBigError();
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, files.length, true);
	end.setUint16(10, files.length, true);
	end.setUint32(12, directorySize, true);
	end.setUint32(16, offset, true);
	return new Blob([...parts, ...directory, end.buffer], {
		type: "application/zip",
	});
}

/** Beyond it a ZIP needs another shape, which not every program opens. */
export const MAX_ZIP_SIZE = 0xfffffffe;

const TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
	let value = byte;
	for (let bit = 0; bit < 8; bit++)
		value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
	return value;
});

async function crc32(blob: Blob) {
	let value = 0xffffffff;
	const reader = blob.stream().getReader();
	for (;;) {
		const { done, value: bytes } = await reader.read();
		if (done) return (value ^ 0xffffffff) >>> 0;
		for (let index = 0; index < bytes.length; index++)
			value =
				(value >>> 8) ^
				(TABLE[(value ^ (bytes[index] as number)) & 0xff] as number);
	}
}
