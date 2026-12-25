import { type IAudioMetadata, parseBlob } from "music-metadata";

export type AudioTags = Pick<IAudioMetadata, "common" | "format">;

/** What a file says of itself, or nothing if it cannot be understood. */
export async function readTags(
	file: Blob,
	{ skipCovers = false } = {},
): Promise<AudioTags | undefined> {
	const read = (blob: Blob) =>
		parseBlob(blob, {
			includeChapters: true,
			skipPostHeaders: true,
			skipCovers,
		});
	try {
		return await read(file).catch(async (error) => {
			const mended = await withLooseEnd(file);
			if (!mended) throw error;
			return read(mended);
		});
	} catch (error) {
		// It plays: what it says of itself is the least important.
		console.error(error);
		return undefined;
	}
}

/** The boxes that an MP4 file is made of. */
const BOXES = new Set(
	"emsg free ftyp mdat meta mfra moof moov pnot prft sidx skip styp udta uuid wide".split(
		" ",
	),
);

/**
 * QuickTime leaves the cover and the names of the chapters after the box of the
 * sound, in none of their own: LibriVox's .m4b files are like that. This gives
 * the same file with that box, "mdat", reaching the end, without copying it.
 */
async function withLooseEnd(file: Blob): Promise<Blob | undefined> {
	let sound: number | undefined;
	for (let at = 0; at + 16 <= file.size; ) {
		const head = await file.slice(at, at + 16).arrayBuffer();
		const name = String.fromCharCode(...new Uint8Array(head, 4, 4));
		if (!BOXES.has(name)) {
			if (sound === undefined) return undefined;
			const toTheEnd = new Uint8Array(4);
			return new Blob([file.slice(0, sound), toTheEnd, file.slice(sound + 4)], {
				type: file.type,
			});
		}
		const view = new DataView(head);
		const isLong = view.getUint32(0) === 1;
		const size = isLong ? Number(view.getBigUint64(8)) : view.getUint32(0);
		if (size < 8) return undefined;
		sound = name === "mdat" ? at : undefined;
		at += size;
	}
	return undefined;
}
