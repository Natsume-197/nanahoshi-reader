/** What a dictionary says to the reader. */
export type DictionaryMessage =
	/** The page is ready to hear about words. */
	| { type: "reader:ready" }
	/** The word it was asked about, by where it is in the sentence, to mark it. */
	| { type: "reader:word"; id: number; start: number; end: number }
	/** It is done with the word, or whoever reads is. */
	| { type: "reader:close" }
	/** It can colour the words of the book, if whoever reads wants to. */
	| { type: "reader:colors" }
	/**
	 * The words of a `reader:text`: for each sentence, the start, the end and a key
	 * (a number) of every word, all in a row. Without `words`, it failed.
	 */
	| { type: "reader:words"; id: number; words?: number[][] }
	/** How the words are painted, all of them each time, whenever it changes. */
	| { type: "reader:marks"; marks: { color: string; keys: number[] }[] };

/** What the reader says to a dictionary. */
export type ReaderMessage =
	| {
			type: "reader:sentence";
			id: number;
			sentence: string;
			/** Of the tapped character, in `sentence`. */
			offset: number;
			/** Where a stretch of it is on the page, to show something next to it. */
			range?(start: number, end: number): Range | undefined;
	  }
	/** The word is no longer there: another page, or a tap beside it. */
	| { type: "reader:close" }
	/** Sentences of the book, to find their words. */
	| { type: "reader:text"; id: number; sentences: string[] }
	/** The words the book has, by their keys, to know how to paint them. */
	| { type: "reader:keys"; keys: number[] };

/** The colour around the words, so that a dictionary can look like the book. */
export type Told<Message = ReaderMessage> = Message & { background: string };

/**
 * A dictionary that draws its own card on the page where the reader is. It is
 * called with every book, and gets the same messages as a page in a panel: it is
 * always ready, and `reader:sentence` brings where the words are.
 */
export type OwnDictionary = (tell: (message: DictionaryMessage) => void) => {
	hear(message: Told): void;
	/** The book was closed. */
	remove?(): void;
};
