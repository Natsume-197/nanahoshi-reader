import type { SessionUpload } from "./model";
import type {
	ReadingRun,
	StoredSegment,
	StoredSession,
	TrackingPreferences,
} from "./source";

interface Kept {
	bookUuid: string;
	/** When it last changed: two copies of the same keep the latest. */
	changedAt: number;
}

export interface KeptRun extends ReadingRun, Kept {
	state: "reading" | "finished" | "left";
}

export type KeptSegment = Omit<StoredSegment, "sessionId">;

export interface KeptSession extends StoredSession, Kept {
	installationId: string;
	segments: KeptSegment[];
	/** The end of its last segment, in milliseconds. */
	until: number;
	/** What came last, in case it comes again for lack of an answer. */
	lastBatch: string[];
	/** Kept without its reading, so that a late upload does not bring it back. */
	discarded?: boolean;
}

export type UploadedSegment = SessionUpload["segments"][number];

/** The rows as they are during one `read` or `write` of the store. */
export interface SessionRows {
	/** Of a book, or all of them; in any order. */
	runs(bookUuid?: string): Promise<KeptRun[]>;
	run(id: string): Promise<KeptRun | undefined>;
	putRun(run: KeptRun): void;
	removeRun(id: string): void;
	sessions(bookUuid?: string): Promise<KeptSession[]>;
	/** The ones with something read after an instant. */
	sessionsSince(until: number): Promise<KeptSession[]>;
	session(id: string): Promise<KeptSession | undefined>;
	putSession(session: KeptSession): void;
	removeSession(id: string): void;
	preferences(): Promise<TrackingPreferences | undefined>;
	putPreferences(preferences: TrackingPreferences): void;
}

/** Where the sessions are written down. What they mean is not its business. */
export interface SessionsStore {
	read<T>(act: (rows: SessionRows) => Promise<T>): Promise<T>;
	/**
	 * One at a time, and all or nothing: if `act` fails, nothing changed. It may
	 * wait for the rows, but for nothing else.
	 */
	write<T>(act: (rows: SessionRows) => Promise<T>): Promise<T>;
	/** Tells when something is written, also from another window. */
	watch(changed: () => void): () => void;
}
