import type { ReactNode } from "react";
import type { LibraryBook } from "./place";

/** What else an app can do with the audiobooks, such as synchronizing them. */
export interface AudioTools {
	/** How it goes, on the card of the book. */
	state(book: LibraryBook): ReactNode;
	/** In its menu, if it has audio. */
	options(book: LibraryBook): ReactNode;
	/** Its audio has just arrived, without a text that follows it. */
	onAdded(book: LibraryBook): void;
}
