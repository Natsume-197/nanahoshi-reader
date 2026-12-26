import type { z } from "zod";
import type {
	CorrectReadingSessionInput,
	ReadingGoalInput,
	ReadingGoalsInput,
	ReadingHistoryInput,
	ReadingOverviewInput,
	ReadingPreferencesInput,
	ReadingRunIdInput,
	ReadingRunInput,
	ReadingSessionIdInput,
	SessionUpload,
} from "./model";
import type { OverviewDay, summarizeOverview } from "./overview";
import type { summarizeReading } from "./statistics";

export type ReadingGoals = z.infer<typeof ReadingGoalsInput>;

export interface TrackingPreferences {
	mode: "automatic" | "manual" | "off";
	idleMinutes: number;
	/** Hour the reading day starts, so a night past midnight stays one day. */
	dayStartHour: number;
	goals: ReadingGoals;
}

/** One reading of a book, from its first page to finishing or leaving it. */
export interface ReadingRun {
	id: string;
	startedAt: string;
	endedAt: string | null;
	state: string;
	closureReason: "finish" | "leave" | "reread" | "historical_import" | null;
	/** The finish-by day the reader chose, as a local calendar date. */
	goalDate: string | null;
	goalSetAt: string | null;
}

export interface StoredSession {
	id: string;
	runId: string;
	startedAt: string;
	endedAt: string | null;
	state: string;
	mode: string;
	source: string;
	device: string;
	contentVersion: string;
	timeZone: string;
	characterCount: number | null;
	durationSeconds: number | null;
	chapters: { title: string | null; start: number }[] | null;
	revision: number;
}

export interface StoredSegment {
	id: string;
	sessionId: string;
	startedAt: string;
	endedAt: string;
	seconds: number;
	startPosition: number | null;
	endPosition: number | null;
	kind: string;
}

export type ReadingHistory = {
	runs: ReadingRun[];
	/** The run shown: the one asked for, or the newest. */
	runId: string | null;
	characterCount: number | null;
	durationSeconds: number | null;
	chapters: StoredSession["chapters"];
	sessions: StoredSession[];
	segments: StoredSegment[];
	/** Time counted before sessions existed. */
	legacySeconds: number;
	dayStartHour: number;
} & ReturnType<typeof summarizeReading>;

export interface OverviewBook {
	/** Null once the book is gone; its reading still counts. */
	uuid: string | null;
	title: string | null;
	cover: string | null;
	mainColor: string | null;
	mediaType: "ebook" | "audiobook" | null;
}

export type ReadingOverview = {
	goals: ReadingGoals;
	dayStartHour: number;
	today: string;
	books: OverviewBook[];
} & ReturnType<typeof summarizeOverview>;

export interface ReadingToday {
	goals: ReadingGoals;
	today: string;
	day: OverviewDay | null;
}

interface CallOptions {
	signal?: AbortSignal;
	/** Let the request outlive the page being closed. */
	context?: { keepalive?: boolean };
}

/**
 * Where reading sessions live: a server or this device. Give the calls one by
 * one: some API clients answer to any name, also to the optional ones here.
 */
export interface ReadingSessionsSource {
	/** It answers without a connection: it is on this device. */
	worksOffline?: boolean;
	/** Tells when something changes, also from another window. */
	watch?(changed: () => void): () => void;
	preferences(
		input?: undefined,
		options?: CallOptions,
	): Promise<TrackingPreferences>;
	setPreferences(
		input: z.infer<typeof ReadingPreferencesInput>,
	): Promise<TrackingPreferences>;
	setGoals(input: ReadingGoals): Promise<TrackingPreferences>;
	today(
		input: z.infer<typeof ReadingOverviewInput>,
		options?: CallOptions,
	): Promise<ReadingToday>;
	overview(
		input: z.infer<typeof ReadingOverviewInput>,
		options?: CallOptions,
	): Promise<ReadingOverview>;
	history(
		input: z.infer<typeof ReadingHistoryInput>,
		options?: CallOptions,
	): Promise<ReadingHistory>;
	/** Repeating an upload changes nothing; an older revision is ignored. */
	sync(input: SessionUpload, options?: CallOptions): Promise<{ runId: string }>;
	/** Replaces what a session recorded by what the reader says. */
	correct(input: z.infer<typeof CorrectReadingSessionInput>): Promise<unknown>;
	discard(input: z.infer<typeof ReadingSessionIdInput>): Promise<unknown>;
	discardRun(input: z.infer<typeof ReadingRunIdInput>): Promise<unknown>;
	mutateRun(
		input: z.infer<typeof ReadingRunInput>,
	): Promise<{ id: string } | undefined>;
	setGoal(input: z.infer<typeof ReadingGoalInput>): Promise<unknown>;
}
