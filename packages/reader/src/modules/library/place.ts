import type { ReaderProgress } from "../../host/reader-host";

/** A book on the shelf: all there is to know of it without opening its file. */
export interface LibraryBook {
	/** Names the content: the same file added twice is one book. */
	id: string;
	filename: string;
	title: string;
	authors: string[];
	/** A small picture; missing when the file brings none. */
	cover?: Blob;
	size: number;
	addedAt: number;
	openedAt?: number;
	progress?: LibraryProgress;
	/** It did not fit in the place: it goes when the page closes. */
	temporary?: boolean;
}

export interface LibraryProgress extends ReaderProgress {
	finished: boolean;
	/** The first time it was, for as long as it is. */
	finishedAt?: number;
}

/** Something else of the app's that goes in the copies of the library. */
export interface CopyPart {
	/** Of its file inside the copy, without spaces. */
	name: string;
	copy(): Promise<string>;
	/** Adds what a copy brings to what is here. */
	restore(copy: string): Promise<void>;
}

/**
 * Where the books are: this device, a drive, somebody's server… These four
 * things are all a new place has to know how to do.
 */
export interface LibraryPlace {
	/** Every book, in any order. */
	list(): Promise<LibraryBook[]>;
	read(id: string): Promise<Blob>;
	/**
	 * Adds a book with its file, or changes what is said of one already there and
	 * leaves the rest as it was. Without a file, a book that is not there stays
	 * out: what is late to be saved must not bring back a removed one.
	 */
	save(book: { id: string } & Partial<LibraryBook>, file?: Blob): Promise<void>;
	remove(id: string): Promise<void>;
	/** False when the books could go on their own, as those of a browser do. */
	isSafe?(): Promise<boolean>;
	/** Tells when something changes, also from another window. */
	watch?(changed: () => void): () => void;
}

/** It does not fit in a single copy. */
export class LibraryTooBigError extends Error {}
