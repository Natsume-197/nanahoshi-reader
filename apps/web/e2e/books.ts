import { createHash } from "node:crypto";
import {
	comicBook,
	epubBook,
	pdfBook,
	png,
	wavAudio,
} from "@nanahoshi/test-utils/books";
import { bookFile } from "./kit";

const paragraphs = (chapter: number, count: number) =>
	Array.from(
		{ length: count },
		(_, index) =>
			`${chapter}章の${index + 1}番目の段落。雨が静かに降っていた。<ruby>彼<rt>かれ</rt></ruby>は傘を持たずに歩き出し、遠くの駅まで急いだ。朝になれば、すべてが変わっているはずだった。`,
	);

/** Eight chapters; long enough to need scrolling, pages and a contents list. */
export const novel = bookFile(
	"夜の駅.epub",
	epubBook({
		title: "夜の駅",
		chapters: Array.from({ length: 8 }, (_, index) => ({
			title: `第${index + 1}章`,
			body: paragraphs(index + 1, 40),
		})),
	}),
);

/** Three words with furigana, and one of them read in its own way. */
export const annotated = bookFile(
	"ふりがな.epub",
	epubBook({
		title: "ふりがな",
		chapters: [
			{
				title: "第1章",
				body: Array.from(
					{ length: 30 },
					(_, index) =>
						`${index + 1}番目の段落。<ruby>彼<rt>かれ</rt></ruby>は<ruby>傘<rt>かさ</rt></ruby>を持って、<ruby>家<rt>うち</rt></ruby>へ帰った。`,
				),
			},
		],
	}),
);

/** A picture in the middle of the text, with its size only known on load. */
export const illustrated = bookFile(
	"挿絵.epub",
	epubBook({
		title: "挿絵",
		chapters: [
			{
				title: "絵のある章",
				body: [
					...paragraphs(1, 30),
					'<img src="images/map.png" alt="地図"/>',
					...paragraphs(1, 30),
				],
			},
		],
		images: { "map.png": png(320, 240, [90, 90, 160]) },
	}),
);

/** Small ones to fill a shelf, with a cover or without it. */
export const small = (title: string, cover?: [number, number, number]) =>
	bookFile(
		`${title}.epub`,
		epubBook({
			title,
			chapters: [{ title: "第1章", body: paragraphs(1, 12) }],
			cover: cover && png(200, 300, cover),
		}),
	);

export const comic = bookFile("comic.cbz", comicBook(12));
export const paper = bookFile("paper.pdf", pdfBook(24));

/** Read aloud in two files, one for each half, at two seconds a sentence. */
const SENTENCE_SECONDS = 2;
const SENTENCES = 15;
const sentence = (chapter: number, index: number) =>
	`${chapter}章の${index + 1}番目の文は、駅の灯りを数えている。`;
export const narrated = bookFile(
	"朗読.epub",
	epubBook({
		title: "朗読",
		chapters: [1, 2, 3, 4].map((chapter) => ({
			title: `第${chapter}章`,
			body: Array.from({ length: SENTENCES }, (_, index) =>
				sentence(chapter, index),
			),
		})),
		cover: png(200, 300, [70, 60, 120]),
	}),
);
const HALF_SECONDS = SENTENCES * 2 * SENTENCE_SECONDS;
export const narration = ["disc 1.wav", "disc 2.wav"].map((name) =>
	bookFile(name, wavAudio(HALF_SECONDS)),
);

const sha256 = (bytes: Uint8Array) =>
	createHash("sha256").update(bytes).digest("hex");

/** Says when each sentence is heard, as Honomiya does. */
export const syncedText = bookFile(
	"朗読.honomiya.alignment.json",
	Buffer.from(
		JSON.stringify({
			schema: "honomiya.read-listen.v1",
			createdAt: "2026-12-01T00:00:00Z",
			generator: { name: "honomiya", version: "1.0.0" },
			granularity: "sentence",
			sources: {
				ebook: { sha256: sha256(narrated.buffer) },
				audioFiles: narration.map(({ name, buffer }, index) => ({
					index,
					sha256: sha256(buffer),
					filename: name,
					durationMs: HALF_SECONDS * 1000,
				})),
			},
			cues: [1, 2, 3, 4].flatMap((chapter) =>
				Array.from({ length: SENTENCES }, (_, index) => {
					const before = ((chapter - 1) % 2) * SENTENCES + index;
					return {
						id: `${chapter}-${index}`,
						text: {
							kind: "text-quote",
							sectionRef: `chapter-${chapter}`,
							exact: sentence(chapter, index),
						},
						audioFileIndex: chapter > 2 ? 1 : 0,
						startMs: before * SENTENCE_SECONDS * 1000,
						endMs: (before + 1) * SENTENCE_SECONDS * 1000,
					};
				}),
			),
		}),
	),
);
