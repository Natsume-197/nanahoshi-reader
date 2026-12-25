/** Why the text of a book could not be made to follow its audio. */
export type SyncProblem =
	/** What it needs could not be downloaded. */
	| "connection"
	/** Nothing knows how to listen to the language of the book. */
	| "language"
	/** The book is made of pages, and not of text. */
	| "text"
	/** The browser cannot open the audio. */
	| "audio"
	/** The audio says something else than the book. */
	| "match"
	| "space"
	| "unknown";

export type SyncState =
	/** Others go first. */
	| { status: "waiting" }
	| {
			status: "running";
			/** Downloading what it needs, or listening to the audiobook. */
			step: "download" | "listen";
			/** Of that step, from 0 to 1. */
			share: number;
			/** Missing until there is something to tell it from. */
			secondsLeft?: number;
	  }
	| { status: "failed"; problem: SyncProblem }
	/** While this window is open; after that, the book simply has its text. */
	| { status: "done" };

/** What to know before starting. */
export interface SyncForecast {
	/** It cannot be done, and why. */
	problem?: SyncProblem;
	/** Bytes to download the first time. */
	download?: number;
	/** How long it takes, more or less. */
	seconds?: number;
	/** The browser cannot use the graphics card, which would be much quicker. */
	slow?: boolean;
	/** It needs the app to be open, and goes on when it is opened again. */
	onThisDevice?: boolean;
}

/**
 * Who makes the text of the books follow their audio: this same device, the
 * server of an app… Books are named by their id.
 */
export interface SyncSource {
	/** The same object until it changes; nothing when there is nothing to say. */
	state(bookId: string): SyncState | undefined;
	/** Tells when the state of any book changes. */
	watch(changed: () => void): () => void;
	start(bookId: string): void;
	/** Stops it, or forgets how it ended. */
	cancel(bookId: string): void;
	forecast?(bookId: string): Promise<SyncForecast>;
	/**
	 * Takes what Honomiya made somewhere else, and then the book is done. Answers
	 * what is wrong with the file, in words, if it is of no use for this book.
	 */
	addFile?(bookId: string, file: File): Promise<string | undefined>;
}

export class SyncError extends Error {
	constructor(
		readonly problem: SyncProblem,
		cause?: unknown,
	) {
		super(`Not synchronized: ${problem}`, { cause });
	}
}
