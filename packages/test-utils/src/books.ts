/**
 * Small books made on the spot, so the tests need no files nor anybody's work.
 */
import { deflateSync } from "node:zlib";
import { strToU8, type Zippable, zipSync } from "fflate";

export interface FixtureChapter {
	title: string;
	/** XHTML of the chapter's body, or the text of each paragraph. */
	body: string | string[];
}

export function epubBook({
	title,
	language = "ja",
	chapters,
	images = {},
	cover,
	style,
}: {
	title: string;
	language?: string;
	chapters: FixtureChapter[];
	/** PNG files by name; a chapter shows them as `images/<name>`. */
	images?: Record<string, Uint8Array>;
	cover?: Uint8Array;
	/** The style sheet of every chapter. */
	style?: string;
}): Uint8Array<ArrayBuffer> {
	const pages = chapters.map((chapter, index) => ({
		id: `chapter-${index + 1}`,
		title: chapter.title,
		body:
			typeof chapter.body === "string"
				? chapter.body
				: chapter.body.map((text) => `<p>${text}</p>`).join("\n"),
	}));
	const pictures = { ...images, ...(cover && { "cover.png": cover }) };
	const files: Zippable = {
		// The format wants this one first and stored as it is.
		mimetype: [strToU8("application/epub+zip"), { level: 0 }],
		"META-INF/container.xml": strToU8(
			`<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
		),
		"OEBPS/content.opf": strToU8(`<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
	<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
		<dc:identifier id="uid">urn:fixture:${title}</dc:identifier>
		<dc:title>${title}</dc:title>
		<dc:language>${language}</dc:language>
	</metadata>
	<manifest>
		<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
		${pages.map(({ id }) => `<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`).join("\n\t\t")}
		${Object.keys(pictures)
			.map(
				(name, index) =>
					`<item id="image-${index}" href="images/${name}" media-type="image/png"${name === "cover.png" ? ' properties="cover-image"' : ""}/>`,
			)
			.join("\n\t\t")}
		${style === undefined ? "" : '<item id="style" href="style.css" media-type="text/css"/>'}
	</manifest>
	<spine>${pages.map(({ id }) => `<itemref idref="${id}"/>`).join("")}</spine>
</package>`),
		"OEBPS/nav.xhtml": strToU8(
			`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${pages.map((page) => `<li><a href="${page.id}.xhtml">${page.title}</a></li>`).join("")}</ol></nav></body></html>`,
		),
	};
	for (const page of pages)
		files[`OEBPS/${page.id}.xhtml`] = strToU8(
			`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${page.title}</title></head><body><h1>${page.title}</h1>${page.body}</body></html>`,
		);
	for (const [name, data] of Object.entries(pictures))
		files[`OEBPS/images/${name}`] = data;
	if (style !== undefined) files["OEBPS/style.css"] = strToU8(style);
	return zipSync(files) as Uint8Array<ArrayBuffer>;
}

/** Comic pages of plain colours, each one different. */
export function comicBook(pageCount: number): Uint8Array<ArrayBuffer> {
	const files: Zippable = {};
	for (let index = 0; index < pageCount; index++)
		files[`page-${String(index + 1).padStart(3, "0")}.png`] = png(300, 440, [
			40 + ((index * 60) % 200),
			90,
			200 - ((index * 45) % 160),
		]);
	return zipSync(files) as Uint8Array<ArrayBuffer>;
}

/** A PDF with real text on every page: "Page 1", "Page 2"… */
export function pdfBook(pageCount: number): Uint8Array<ArrayBuffer> {
	const pages = Array.from({ length: pageCount }, (_, index) => index);
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		`<< /Type /Pages /Count ${pageCount} /Kids [${pages.map((index) => `${4 + index * 2} 0 R`).join(" ")}] >>`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
		...pages.flatMap((index) => {
			const text = `BT /F1 36 Tf 72 700 Td (Page ${index + 1}) Tj ET`;
			return [
				`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + index * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
				`<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
			];
		}),
	];
	let file = "%PDF-1.4\n";
	const offsets = objects.map((object, index) => {
		const offset = file.length;
		file += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return offset;
	});
	const table = file.length;
	file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`;
	return strToU8(file) as Uint8Array<ArrayBuffer>;
}

export function png(
	width: number,
	height: number,
	[red, green, blue]: [number, number, number],
): Uint8Array {
	const rows = new Uint8Array((width * 3 + 1) * height);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			// A lighter frame, to see where the page ends.
			const edge = Math.min(x, y, width - 1 - x, height - 1 - y) < 12 ? 50 : 0;
			rows.set(
				[red + edge, green + edge, blue + edge],
				y * (width * 3 + 1) + 1 + x * 3,
			);
		}
	const header = new Uint8Array(13);
	const view = new DataView(header.buffer);
	view.setUint32(0, width);
	view.setUint32(4, height);
	header.set([8, 2, 0, 0, 0], 8);
	return concat(
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		pngChunk("IHDR", header),
		pngChunk("IDAT", new Uint8Array(deflateSync(rows))),
		pngChunk("IEND", new Uint8Array()),
	);
}

function pngChunk(type: string, data: Uint8Array) {
	const body = concat(strToU8(type), data);
	const chunk = new Uint8Array(body.length + 8);
	const view = new DataView(chunk.buffer);
	view.setUint32(0, data.length);
	chunk.set(body, 4);
	view.setUint32(body.length + 4, crc32(body));
	return chunk;
}

function crc32(data: Uint8Array) {
	let crc = 0xffffffff;
	for (const byte of data) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++)
			crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

function concat(...parts: Uint8Array[]) {
	const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let offset = 0;
	for (const part of parts) {
		all.set(part, offset);
		offset += part.length;
	}
	return all;
}

/** A quiet note for as long as asked: small, and any browser plays it. */
export function wavAudio(seconds: number): Uint8Array {
	const rate = 8000;
	const samples = Math.round(rate * seconds);
	const bytes = new Uint8Array(44 + samples).fill(128);
	const view = new DataView(bytes.buffer);
	const text = (at: number, value: string) =>
		bytes.set(new TextEncoder().encode(value), at);
	text(0, "RIFF");
	view.setUint32(4, 36 + samples, true);
	text(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, rate, true);
	view.setUint32(28, rate, true);
	view.setUint16(32, 1, true);
	view.setUint16(34, 8, true);
	text(36, "data");
	view.setUint32(40, samples, true);
	for (let index = 0; index < samples; index++)
		bytes[44 + index] = 128 + Math.round(6 * Math.sin((index / rate) * 1382));
	return bytes;
}
