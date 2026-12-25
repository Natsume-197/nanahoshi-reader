import { joinSegments } from "./join-segments";
import { InvalidSessionError, validateSession } from "./model";
import {
	type OverviewFinish,
	type OverviewSegment,
	summarizeOverview,
} from "./overview";
import type {
	OverviewBook,
	ReadingRun,
	ReadingSessionsSource,
	StoredSession,
	TrackingPreferences,
} from "./source";
import { dayKey, summarizeReading } from "./statistics";
import type { KeptRun, KeptSession, SessionRows, SessionsStore } from "./store";

/** What the app knows of a book, to name it in the statistics. */
export interface KnownBook {
	id: string;
	title: string;
	/** An address an image can show. */
	cover?: string;
	/** When it was finished, for books whose sessions do not say it. */
	finishedAt?: number;
	/** An ebook, unless it says otherwise. */
	mediaType?: "ebook" | "audiobook";
}

/** What was asked for is not there; `status` is what a server answers with. */
class NotKeptError extends Error {
	readonly status = 404;
}
/** It contradicts what is already kept. */
class ConflictError extends Error {
	readonly status = 409;
}

export const DEFAULT_PREFERENCES: TrackingPreferences = {
	mode: "automatic",
	idleMinutes: 5,
	dayStartHour: 0,
	goals: { readingUnit: "characters", reading: null, listeningMinutes: null },
};

// The longest a day can be around a change of hour, and its late start.
const TODAY_REACHES = 48 * 3600_000;

/**
 * Reading sessions without a server: the rules Nanahoshi's follows, over any
 * store. A book taken away keeps its sessions, and finds them if it comes back.
 */
export function keepSessions(
	store: SessionsStore,
	knownBooks: () => Promise<KnownBook[]>,
): ReadingSessionsSource {
	const preferences = async (rows: SessionRows) =>
		(await rows.preferences()) ?? DEFAULT_PREFERENCES;

	/** Changes one run of a book. */
	const changeRun = (
		{ bookUuid, id }: { bookUuid: string; id: string },
		change: (run: KeptRun) => Partial<KeptRun>,
	) =>
		store.write(async (rows) => {
			const run = await rows.run(id);
			if (run?.bookUuid !== bookUuid)
				throw new NotKeptError("Reading not found");
			const changed = { ...run, ...change(run), changedAt: Date.now() };
			rows.putRun(changed);
			return changed;
		});

	return {
		worksOffline: true,
		watch: (changed) => store.watch(changed),

		preferences: () => store.read(preferences),
		setPreferences: (value) =>
			store.write(async (rows) => {
				const before = await preferences(rows);
				const after = {
					...before,
					...value,
					dayStartHour: value.dayStartHour ?? before.dayStartHour,
				};
				rows.putPreferences(after);
				return after;
			}),
		setGoals: (goals) =>
			store.write(async (rows) => {
				const after = { ...(await preferences(rows)), goals };
				rows.putPreferences(after);
				return after;
			}),

		sync: (input) =>
			store.write(async (rows) => {
				const kept = await rows.session(input.id);
				if (kept && kept.bookUuid !== input.bookUuid)
					throw new NotKeptError("Session not found");
				if (kept?.discarded) return { runId: kept.runId };
				const { segments, ...session } = input;
				const fresh = segments.filter(
					({ id }) => !kept?.lastBatch.includes(id),
				);
				if (kept && kept.revision >= input.revision) {
					if (fresh.length)
						throw new ConflictError("An older revision brings something new");
					return { runId: kept.runId };
				}
				if (
					kept &&
					(kept.mode === "retrospective" ||
						kept.mode !== input.mode ||
						kept.contentVersion !== input.contentVersion ||
						kept.installationId !== input.installationId ||
						Date.parse(kept.startedAt) !== Date.parse(input.startedAt))
				)
					throw new ConflictError("The session was corrected, or is another");
				validateSession(input);
				const runId =
					kept?.runId ??
					(await runOf(rows, input.bookUuid, input.runId, input.startedAt));
				const joined = joinSegments(kept?.segments ?? [], fresh);
				rows.putSession({
					...session,
					runId,
					// What it was told before stays when it is not told again.
					characterCount:
						input.characterCount || (kept?.characterCount ?? null),
					durationSeconds:
						input.durationSeconds || (kept?.durationSeconds ?? null),
					chapters: input.chapters?.length
						? input.chapters
						: (kept?.chapters ?? null),
					segments: joined,
					until: endOf(joined, input.startedAt),
					lastBatch: segments.map(({ id }) => id),
					changedAt: Date.now(),
				});
				return { runId };
			}),

		correct: ({ bookUuid, id, segment }) =>
			store.write(async (rows) => {
				if (Date.parse(segment.endedAt) > Date.now() + 5000)
					throw new InvalidSessionError("Invalid date");
				const session = await sessionOf(rows, bookUuid, id);
				const segments = joinSegments([], [{ ...segment, kind: "manual" }]);
				rows.putSession({
					...session,
					mode: "retrospective",
					source: "manual",
					state: "finished",
					startedAt: segment.startedAt,
					endedAt: segment.endedAt,
					segments,
					until: endOf(segments, segment.startedAt),
					lastBatch: [segment.id],
					changedAt: Date.now(),
				});
			}),

		discard: ({ bookUuid, id }) =>
			store.write(async (rows) => {
				rows.putSession({
					...(await sessionOf(rows, bookUuid, id)),
					segments: [],
					until: 0,
					lastBatch: [],
					discarded: true,
					changedAt: Date.now(),
				});
			}),

		discardRun: ({ bookUuid, id }) =>
			store.write(async (rows) => {
				const run = await rows.run(id);
				if (run?.bookUuid !== bookUuid)
					throw new NotKeptError("Reading not found");
				rows.removeRun(id);
				for (const session of await rows.sessions(bookUuid))
					if (session.runId === id) rows.removeSession(session.id);
			}),

		async mutateRun({ bookUuid, id, action }) {
			const now = new Date().toISOString();
			if (action !== "reread")
				return changeRun({ bookUuid, id }, () => ({
					state: action === "finish" ? "finished" : "left",
					endedAt: now,
					closureReason: action,
				}));
			return store.write(async (rows) => {
				const present = await rows.run(id);
				if (present) return present;
				for (const run of await rows.runs(bookUuid))
					if (run.state === "reading")
						rows.putRun({
							...run,
							state: "left",
							endedAt: now,
							closureReason: "reread",
							changedAt: Date.now(),
						});
				const run = newRun(id, bookUuid, now);
				rows.putRun(run);
				return run;
			});
		},

		setGoal: ({ goalDate, ...run }) =>
			changeRun(run, (before) => ({
				goalDate,
				// A new date starts its plan from now; the same one goes on with it.
				goalSetAt:
					goalDate === null
						? null
						: goalDate === before.goalDate
							? before.goalSetAt
							: new Date().toISOString(),
			})),

		history: ({ bookUuid, runId: asked, timeZone, from, to }) =>
			store.read(async (rows) => {
				const [runs, all, { dayStartHour }] = await Promise.all([
					rows.runs(bookUuid),
					rows.sessions(bookUuid),
					preferences(rows),
				]);
				runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
				if (asked && !runs.some(({ id }) => id === asked))
					throw new NotKeptError("Reading not found");
				const runId = asked ?? runs[0]?.id ?? null;
				const shown = all
					.filter((s) => s.runId === runId && !s.discarded)
					.map((session) => ({
						...session,
						segments: session.segments.filter(
							(s) =>
								(!from || Date.parse(s.endedAt) > Date.parse(from)) &&
								(!to || Date.parse(s.startedAt) < Date.parse(to)),
						),
					}))
					.filter(({ segments }) => segments.length || !(from || to))
					.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
				const sessions = shown.map(asStoredSession);
				const segments = shown
					.flatMap(({ id, segments }) =>
						segments.map((segment) => ({ ...segment, sessionId: id })),
					)
					.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
				return {
					runs: runs.map(asReadingRun),
					runId,
					// Of the newest session: the edition being read now.
					characterCount:
						sessions.find((s) => s.characterCount)?.characterCount ?? null,
					durationSeconds:
						sessions.find((s) => s.durationSeconds)?.durationSeconds ?? null,
					chapters: sessions.find((s) => s.chapters?.length)?.chapters ?? null,
					sessions,
					segments,
					legacySeconds: 0,
					dayStartHour,
					...summarizeReading(segments, sessions, timeZone, dayStartHour),
				};
			}),

		today: ({ timeZone }) =>
			store.read(async (rows) => {
				const { goals, dayStartHour } = await preferences(rows);
				const now = Date.now();
				const recent = await rows.sessionsSince(now - TODAY_REACHES);
				// Their whole runs: a page read another day is not new today.
				const runs = new Set(recent.map(({ runId }) => runId));
				const books = [...new Set(recent.map(({ bookUuid }) => bookUuid))];
				const sessions = await Promise.all(
					books.map((book) => rows.sessions(book)),
				);
				const { days } = summarizeOverview(
					sessions.flatMap((ofBook, book) =>
						ofBook
							.filter(({ runId }) => runs.has(runId))
							.flatMap((session) => overviewSegments(session, book)),
					),
					[],
					timeZone,
					dayStartHour,
				);
				const today = dayKey(now, timeZone, dayStartHour);
				return {
					goals,
					today,
					day: days.find(({ day }) => day === today) ?? null,
				};
			}),

		async overview({ timeZone }) {
			const [known, { runs, sessions, goals, dayStartHour }] =
				await Promise.all([
					knownBooks(),
					store.read(async (rows) => {
						const [runs, sessions, kept] = await Promise.all([
							rows.runs(),
							rows.sessions(),
							preferences(rows),
						]);
						return { runs, sessions, ...kept };
					}),
				]);
			const byId = new Map(known.map((book) => [book.id, book]));
			const books: OverviewBook[] = [];
			const places = new Map<string, number>();
			const placeOf = (id: string) => {
				let place = places.get(id);
				if (place === undefined) {
					const book = byId.get(id);
					place = books.length;
					places.set(id, place);
					books.push({
						uuid: book?.id ?? null,
						title: book?.title ?? null,
						cover: book?.cover ?? null,
						mainColor: null,
						mediaType: book ? (book.mediaType ?? "ebook") : null,
					});
				}
				return place;
			};
			const segments = sessions.flatMap((session) =>
				session.segments.length
					? overviewSegments(session, placeOf(session.bookUuid))
					: [],
			);
			const listened = new Set(
				segments.flatMap(({ medium, book }) =>
					medium === "listening" ? [book] : [],
				),
			);
			const finishes: OverviewFinish[] = [];
			const closed = new Set<string>();
			for (const run of runs) {
				if (run.closureReason !== "finish" || !run.endedAt) continue;
				closed.add(run.bookUuid);
				const book = placeOf(run.bookUuid);
				finishes.push({
					book,
					medium:
						byId.get(run.bookUuid)?.mediaType === "audiobook" ||
						(!byId.has(run.bookUuid) && listened.has(book))
							? "listening"
							: "reading",
					startedAt: run.startedAt,
					finishedAt: run.endedAt,
				});
			}
			// The library only knows of the last time; the runs, of all of them.
			for (const { id, finishedAt, mediaType } of known)
				if (finishedAt && !closed.has(id))
					finishes.push({
						book: placeOf(id),
						medium: mediaType === "audiobook" ? "listening" : "reading",
						startedAt:
							runs
								.filter(({ bookUuid }) => bookUuid === id)
								.map(({ startedAt }) => startedAt)
								.sort()
								.at(-1) ?? null,
						finishedAt: new Date(finishedAt).toISOString(),
					});
			return {
				goals,
				dayStartHour,
				today: dayKey(Date.now(), timeZone, dayStartHour),
				books,
				...summarizeOverview(segments, finishes, timeZone, dayStartHour),
			};
		},
	};
}

async function sessionOf(rows: SessionRows, bookUuid: string, id: string) {
	const session = await rows.session(id);
	if (session?.bookUuid !== bookUuid)
		throw new NotKeptError("Session not found");
	return session;
}

/** The run a session belongs to, by when it was read and not by when it came. */
async function runOf(
	rows: SessionRows,
	bookUuid: string,
	asked: string | null,
	startedAt: string,
) {
	const runs = (await rows.runs(bookUuid)).sort((a, b) =>
		a.startedAt.localeCompare(b.startedAt),
	);
	if (asked) {
		if (!runs.some(({ id }) => id === asked))
			throw new NotKeptError("Reading not found");
		return asked;
	}
	const current = runs.filter((run) => run.startedAt <= startedAt).at(-1);
	if (current) return current.id;
	const [earliest] = runs;
	const run: KeptRun = {
		...newRun(crypto.randomUUID(), bookUuid, startedAt),
		// Read before all the rest: it must not reopen what came later.
		...(earliest && {
			state: "left",
			endedAt: earliest.startedAt,
			closureReason: "historical_import",
		}),
	};
	rows.putRun(run);
	return run.id;
}

const newRun = (id: string, bookUuid: string, startedAt: string): KeptRun => ({
	id,
	bookUuid,
	startedAt,
	endedAt: null,
	state: "reading",
	closureReason: null,
	goalDate: null,
	goalSetAt: null,
	changedAt: Date.now(),
});

const endOf = (segments: { endedAt: string }[], startedAt: string) =>
	Math.max(...[startedAt, ...segments.map((s) => s.endedAt)].map(Date.parse));

const overviewSegments = (
	session: KeptSession,
	book: number,
): OverviewSegment[] =>
	session.segments.map((segment) => ({
		...segment,
		sessionId: session.id,
		runId: session.runId,
		book,
		medium:
			segment.kind === "listening" || session.durationSeconds !== null
				? "listening"
				: "reading",
		characterCount: session.characterCount,
	}));

const asReadingRun = ({
	bookUuid: _,
	changedAt: __,
	...run
}: KeptRun): ReadingRun => run;

const asStoredSession = ({
	bookUuid: _,
	changedAt: __,
	installationId: ___,
	segments: ____,
	until: _____,
	lastBatch: ______,
	...session
}: KeptSession): StoredSession => session;
