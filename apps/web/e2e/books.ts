import { comicBook, epubBook, pdfBook, png } from "@reader/test-utils/books";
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
