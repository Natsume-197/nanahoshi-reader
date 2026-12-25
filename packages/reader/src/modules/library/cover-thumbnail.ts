/** Twice the widest a cover is drawn on the shelf. */
const COVER_WIDTH = 440;

/** A small copy of a picture: the shelf never needs the whole one. */
export async function thumbnail({
	data,
	mediaType,
}: {
	data: Uint8Array;
	mediaType: string;
}) {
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
