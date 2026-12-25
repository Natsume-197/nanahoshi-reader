import { expect, test } from "bun:test";
import { bookTitle } from "./read-file";

test("a book is called what it says, or else like its file", () => {
	expect(bookTitle(" 雪国 ", "file.epub")).toBe("雪国");
	expect(bookTitle("", "My novel.kepub.epub")).toBe("My novel");
	expect(bookTitle("", "Tale.fb2.zip")).toBe("Tale");
	// What programs leave written in a PDF.
	for (const leftover of ["Microsoft Word - thesis.doc", "Untitled", "a.indd"])
		expect(bookTitle(leftover, "Thesis.pdf")).toBe("Thesis");
	expect(bookTitle("Vol. 3.5", "x.epub")).toBe("Vol. 3.5");
});
