import { afterEach, expect, spyOn, test } from "bun:test";
import { EncryptedEbookError, openEbook } from "@nanahoshi/parser";
import { openErrorMessage } from "./open-error";

const log = spyOn(console, "error").mockImplementation(() => {});
afterEach(() => log.mockClear());

test("a file that is not what its name says", async () => {
	const error = await openEbook(new Blob(["not a zip"]), {
		filename: "book.epub",
	}).catch((reason) => reason);

	expect(openErrorMessage(error)).toBe(
		"This file is damaged, or it is not really a book.",
	);
	// Whoever looks into it still finds what really happened.
	expect(log).toHaveBeenCalledWith(error);
});

test("a protected book", () => {
	const error = new EncryptedEbookError("password required");

	expect(openErrorMessage(error)).toBe(
		"This book is protected by a password or DRM, so it cannot be opened here.",
	);
});

test("what the host says when it cannot hand over the file", () => {
	expect(openErrorMessage(new Error("Server asleep"))).toBe("Server asleep");
});
