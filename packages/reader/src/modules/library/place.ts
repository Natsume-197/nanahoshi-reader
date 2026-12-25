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
	audio?: LibraryAudio;
	/** How far it was listened to. It stays when the audio is taken away. */
	listening?: LibraryListening;
	/** It did not fit in the place: it goes when the page closes. */
	temporary?: boolean;
}

export interface LibraryProgress extends ReaderProgress {
	finished: boolean;
	/** The first time it was, for as long as it is. */
	finishedAt?: number;
}

/** The audiobook of a book: what there is to know without opening its files. */
export interface LibraryAudio {
	/** Empty when the files do not say it: then it is called like the book. */
	title: string;
	authors: string[];
	narrators: string[];
	/** A small picture, when the files bring one of their own. */
	cover?: Blob;
	/** In the order they are heard. `name` is what the place calls them. */
	files: { name: string; filename: string; duration: number; size: number }[];
	/** In seconds of the whole audiobook. */
	chapters: { title: string | null; startTime: number; endTime: number }[];
	/** The name of the file that says when each sentence is heard. */
	syncedText?: string;
	addedAt: number;
}

export interface LibraryListening {
	/** Of the whole audiobook. */
	seconds: number;
	duration: number;
	speed?: number;
	modifiedAt: number;
	finished: boolean;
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
 * Where the books are: this device, a drive, somebody's server… The first four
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
	/** With everything that was kept next to it. */
	remove(id: string): Promise<void>;
	/** Files next to a book, such as its audio. Without it, books only have text. */
	extras?: {
		read(id: string, name: string): Promise<Blob>;
		/**
		 * Puts files next to a book, takes away the ones that are `null`, and
		 * changes what is said of the book: all of it, or nothing if it fails.
		 */
		save(
			book: { id: string } & Partial<LibraryBook>,
			files: Record<string, Blob | null>,
		): Promise<void>;
	};
	/** False when the books could go on their own, as those of a browser do. */
	isSafe?(): Promise<boolean>;
	/** Tells when something changes, also from another window. */
	watch?(changed: () => void): () => void;
}

/** It does not fit in a single copy. */
export class LibraryTooBigError extends Error {}
