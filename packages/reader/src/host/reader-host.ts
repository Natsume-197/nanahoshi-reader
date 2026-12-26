import { bindUiLabels } from "@nanahoshi/ui/lib/labels";
import { m } from "../i18n/paraglide/messages";
import {
	baseLocale,
	isLocale,
	overwriteGetLocale,
} from "../i18n/paraglide/runtime";

/** What the reader knows about a book before opening it. */
export interface ReaderBook {
	/** Names the book for good: its position and its cached file hang from it. */
	id: string;
	/** Where it comes from, when two places could use the same ids. */
	source?: string;
	/** Its extension tells the format; without it the reader waits for `openFile`. */
	filename?: string | null;
	title?: string | null;
	/** Image URL, shown while a PDF loads. */
	cover?: string | null;
	/** Bytes, for the progress bar when the download does not say its length. */
	size?: number | null;
	/** Changes with the content. Without it the file is never cached. */
	hash?: string | null;
	/** Pages of a PDF, when known before opening it. */
	pageCount?: number | null;
	language?: string | null;
	/** Whether its pages are text or pictures, when known before opening it. */
	contentForm?: "text" | "images" | null;
}

/** The book's file: somewhere to download it from, or its bytes. */
export type ReaderFile = { filename: string } & (
	| { url: string; blob?: undefined }
	| { blob: Blob; url?: undefined }
);

export interface ReaderProgress {
	exploredCharCount: number;
	/** The total it was counted against, so another edition can rescale it. */
	bookCharCount: number;
	/** When the reader moved there, in milliseconds. The newest position wins. */
	modifiedAt: number;
}

export interface ReaderProgressUpdate {
	bookCharCount: number;
	status: "reading" | "completed";
	/** Both missing when the position has not moved since the last save. */
	exploredCharCount?: number;
	modifiedAt?: number;
}

/** Keeps the position outside this device too. */
export interface ReaderProgressStore {
	load(
		bookId: string,
		options: { signal?: AbortSignal },
	): Promise<ReaderProgress | null>;
	/** `keepalive` asks for a request that outlives the page being closed. */
	save(
		bookId: string,
		progress: ReaderProgressUpdate,
		options: { keepalive: boolean },
	): Promise<unknown>;
}

type Revision = string | number | Date;
type SettingsKey = "reader-profiles" | "reader-custom-themes";

/** Keeps reading profiles and custom themes outside this device too. */
export interface ReaderSettingsStore {
	get(input: {
		key: SettingsKey;
	}): Promise<{ value: unknown; updatedAt: Revision } | null | undefined>;
	/** Rejects with `status: 409` when the stored copy is not `expectedUpdatedAt`. */
	set(input: {
		key: SettingsKey;
		value: unknown;
		expectedUpdatedAt: string | null;
	}): Promise<{ updatedAt: Revision }>;
}

/**
 * Everything the reader asks of whoever shows it. Only the file is required:
 * without the rest it reads the same, and keeps what it needs on this device.
 */
export interface ReaderHost {
	openFile(
		book: ReaderBook,
		options: { signal?: AbortSignal },
	): Promise<ReaderFile>;
	/** False when the host already keeps the files on the device. */
	cacheFiles?: boolean;
	progress?: ReaderProgressStore;
	settings?: ReaderSettingsStore;
	/** Language of the reader's own texts, such as "es" or "ja-JP". */
	locale?(): string;
	/** Tint what surrounds the page (status bar, browser UI); null restores it. */
	setChromeColor?(color: string | null): void;
	/** Hide the system bars while reading; false brings them back. */
	setImmersive?(immersive: boolean): void;
	notifyError?(message: string): void;
	/** Once per opened book, after its last position is saved. */
	onClosed?(bookId: string): void;
}

let boundHost: ReaderHost | undefined;

/** One reader per page: its storage, theme and language belong to the page. */
export function bindReaderHost(host: ReaderHost) {
	if (boundHost === host) return;
	boundHost = host;
	bindReaderLocale(host.locale?.bind(host));
}

export function readerHost(): ReaderHost {
	if (!boundHost) throw new Error("The reader host was not bound");
	return boundHost;
}

/** Set by `Reader`; parts of a module shown outside it bind their own. */
export function bindReaderLocale(locale = browserLocale) {
	overwriteGetLocale(() => closestLocale(locale()));
	bindUiLabels({ close: () => m["common.close"]() });
}

/** A server drawing the page may have no `navigator`, or one without language. */
const browserLocale = () => globalThis.navigator?.language ?? baseLocale;

/** "es-MX" reads Spanish; a language the reader does not speak, English. */
function closestLocale(tag: string) {
	const language = tag.toLowerCase().split("-")[0];
	return isLocale(language) ? language : baseLocale;
}

export function notifyReaderError(message: string) {
	const { notifyError } = readerHost();
	if (notifyError) notifyError(message);
	else console.error(message);
}
