import { EbookParserError, EncryptedEbookError } from "@nanahoshi/parser";
import { m } from "../i18n/paraglide/messages";

/** What to say when a book does not open; the technical part is for the console. */
export function openErrorMessage(error: unknown): string {
	console.error(error);
	if (error instanceof EncryptedEbookError) return m.reader_open_protected();
	if (error instanceof EbookParserError) return m.reader_open_damaged();
	return error instanceof Error ? error.message : m.reader_open_damaged();
}
