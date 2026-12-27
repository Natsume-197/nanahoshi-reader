import type { OwnDictionary } from "../src/modules/words/messages";

export type {
	DictionaryMessage,
	OwnDictionary,
	ReaderMessage,
	Told,
} from "../src/modules/words/messages";

/**
 * The whole web of the reader (the shelf, the books, the audiobooks and the
 * statistics) in a page of somebody else's. It is published already built, as
 * `nanahoshi-reader-app`: its code is in apps/web, and these are its types.
 */
export interface ReaderAppOptions {
	/** "es", "ja"… English for any that it does not speak. That of the browser by default. */
	language?: string;
	/** Whether the page is dark. Like the device by default. */
	dark?: boolean;
	/** Who explains the words of the books: the address of a page, or what draws a card. */
	dictionary?: string | OwnDictionary;
	/**
	 * What is open is written in the address: `search` is "?book=…", or empty for
	 * the shelf. A page with a router changes it here, in a new step of the
	 * history or in the one there is, and keeps `state` in `history.state`. If it
	 * takes its time, it returns a promise.
	 */
	navigate?: (search: string, step: ReaderStep) => unknown;
	/** What is on screen now, each time that it changes. */
	onView?: (view: ReaderView) => void;
}

export interface ReaderStep {
	replace: boolean;
	state: { fromShelf: number } | null;
}

export interface ReaderView {
	/** To name the tab. */
	title: string;
	/** A book is open and needs the whole window: nothing else should be seen. */
	reading: boolean;
	/** That of the page of the book, for what the browser paints around. */
	color: string | null;
}

export interface ReaderApp {
	/** Changes what it is given, and leaves the rest as it was. */
	update(options: ReaderAppOptions): void;
	unmount(): void;
}

/** Puts it inside `element`, one in each page. */
export declare function mount(
	element: HTMLElement,
	options?: ReaderAppOptions,
): ReaderApp;
