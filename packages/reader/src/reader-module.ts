import type { ReactNode, RefObject } from "react";
import type { LazyHtmlBook } from "./document/lazy-html-book";
import type {
	ReaderPosition,
	ReaderSourceFormat,
	Section,
	SectionWithProgress,
} from "./document/types";
import type { ReaderBook } from "./host/reader-host";
import type { ReaderPresentation } from "./presentation/reader-presentation";
import type { ReaderSettings, ReaderTheme } from "./presentation/settings";
import type { BookReaderApi } from "./reader-contract";

/** Live handles into the mounted reader, for modules that drive it. */
export interface ReaderRuntime {
	apiRef: RefObject<BookReaderApi | null>;
	surfaceRef: RefObject<HTMLElement | null>;
	/** Last explored character; a module may move it before a restore. */
	exploredRef: RefObject<number>;
	/** Characters of the book, or pages of a PDF; 0 until it is open. */
	bookCharCountRef: RefObject<number>;
}

/** The open book as its modules see it. */
export interface OpenBook {
	book: ReaderBook;
	/** Whose reading it is: what a module keeps on this device is theirs. */
	owner: string;
	format: ReaderSourceFormat | undefined;
	renderer: ReaderPresentation["renderer"];
	/** False while the book loads and while a panel covers it. */
	reading: boolean;
	/** The contents and how far each part was read; empty until laid out. */
	contents: SectionWithProgress[];
	theme: ReaderTheme;
	settings: ReaderSettings;
	changeSettings(patch: Partial<ReaderSettings>): void;
	/** What is on screen, even when a manual reading point is kept elsewhere. */
	getVisiblePosition(): ReaderPosition | undefined;
	runtime: ReaderRuntime;
}

/** The text on the page, for what a module draws over it. */
export interface PageText {
	sections: Section[];
	lazyBook: LazyHtmlBook | undefined;
	/** All of the text, already clean, when there is no `lazyBook`. */
	html: string;
	/**
	 * Changes when the whole text is laid out again. Pages and focus also swap
	 * it chapter by chapter: to follow that, observe `runtime.surfaceRef`.
	 */
	domRevision: string;
}

/** A section of the settings panel for one module, after the reader's. */
export interface ModuleSettings {
	name: string;
	/** Next to the name, in the list of sections. */
	icon: ReactNode;
	rows: ReactNode;
}

/** Everything is optional: a module only fills the places it uses. */
export interface ReaderModuleParts {
	/** Buttons in the top bar, in the order of the list of modules. */
	headerControl?: ReactNode;
	/** Rows of its own in the settings panel, by section. */
	settings?: { layout?: ReactNode; own?: ModuleSettings };
	/** Rendered next to the book while its text is on the page. */
	layer?(text: PageText): ReactNode;
	/**
	 * Keeps room under the book for one bar. `content` draws it, unless the app
	 * already does; `expanded` when it covers the book, which stops listening.
	 */
	bottomBar?: { content?: ReactNode; expanded?: boolean };
	/** The reader moved, as a fraction of the book. */
	onPosition?(fraction: number): void;
	/** The next move skips what is in between: contents, another device… */
	onJump?(): void;
	/**
	 * A tap on the text that was not for a link or furigana. True claims it, so
	 * it neither reaches the next module nor opens the menu or turns the page.
	 */
	onTap?(event: MouseEvent): boolean;
	/** Before the book is saved as finished; a rejection leaves it unfinished. */
	onComplete?(): unknown;
	onExit?(): void;
}

/**
 * Something the reader can do without knowing it: an app lists the ones it
 * wants, and the ones it does not import are never downloaded.
 */
export interface ReaderModule {
	/** Its name. Another set of names reopens the book. */
	id: string;
	/** What its parts need around them, such as a context provider. */
	wrap?(reader: ReactNode): ReactNode;
	/** A React hook, called on every render of the reader. */
	useBook(open: OpenBook): ReaderModuleParts;
}
