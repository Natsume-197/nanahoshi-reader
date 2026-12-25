import { beforeEach, describe, expect, test } from "bun:test";
import { type KnownBook, keepSessions } from "./keep-sessions";
import { memoryStore } from "./memory-store";
import type { SessionUpload } from "./model";
import { copySessions, restoreSessions } from "./sessions-copy";
import type { SessionsStore } from "./store";

// What Nanahoshi's server promises in its own tests, promised here as well.

const bookUuid = "book";
const timeZone = "UTC";
const MINUTE = 60_000;
const now = Date.now();
const ago = (ms: number) => new Date(now - ms).toISOString();
const uuid = () => crypto.randomUUID();

const part = (
	startedAgo: number,
	endedAgo: number,
	from: number | null = null,
	to: number | null = null,
	kind: SessionUpload["segments"][number]["kind"] = "reading",
) => ({
	id: uuid(),
	startedAt: ago(startedAgo),
	endedAt: ago(endedAgo),
	seconds: (startedAgo - endedAgo) / 1000,
	startPosition: from,
	endPosition: to,
	kind,
});
const upload = (more: Partial<SessionUpload> = {}): SessionUpload => ({
	bookUuid,
	id: uuid(),
	runId: null,
	startedAt: ago(10 * MINUTE),
	endedAt: null,
	state: "active",
	revision: 1,
	mode: "automatic",
	source: "web",
	device: "Desktop",
	installationId: "00000000-0000-4000-8000-000000000000",
	contentVersion: "1",
	timeZone,
	segments: [],
	...more,
});

let store: SessionsStore;
let books: KnownBook[];
let sessions: ReturnType<typeof keepSessions>;
beforeEach(() => {
	store = memoryStore();
	books = [{ id: bookUuid, title: "夜の駅", cover: "blob:cover" }];
	sessions = keepSessions(store, async () => books);
});
const history = (runId?: string) =>
	sessions.history({ bookUuid, timeZone, runId });

describe("a session arrives", () => {
	test("in pieces, and one sent twice counts once", async () => {
		const first = upload({ segments: [part(10 * MINUTE, 9 * MINUTE, 0, 0.1)] });
		const { runId } = await sessions.sync(first);
		expect(await sessions.sync(first)).toEqual({ runId });
		// The answer to the first never came: it is sent again with what is new.
		await sessions.sync({
			...first,
			runId,
			revision: 2,
			segments: [...first.segments, part(9 * MINUTE, 8 * MINUTE, 0.1, 0.2)],
		});
		const { totalSeconds, position, runs } = await history();
		expect(totalSeconds).toBe(120);
		expect(position).toBe(0.2);
		expect(runs).toHaveLength(1);
	});

	test("an older revision neither reopens it nor hides something new", async () => {
		const done = upload({ revision: 3, state: "finished", endedAt: ago(0) });
		const { runId } = await sessions.sync(done);
		await sessions.sync({ ...done, revision: 2, state: "active" });
		expect((await history()).sessions[0]?.state).toBe("finished");
		await expect(
			sessions.sync({ ...done, runId, segments: [part(MINUTE, 0)] }),
		).rejects.toMatchObject({ status: 409 });
	});

	test("one that contradicts itself is refused, and nothing changes", async () => {
		await expect(
			sessions.sync(upload({ segments: [part(20 * MINUTE, 15 * MINUTE)] })),
		).rejects.toMatchObject({ status: 400 });
		await expect(
			sessions.sync(upload({ runId: uuid() })),
		).rejects.toMatchObject({ status: 404 });
		expect((await history()).runs).toEqual([]);
	});

	test("keeps the length and the chapters it was told before", async () => {
		const chapters = [{ title: "第1章", start: 0 }];
		const first = upload({ characterCount: 5000, chapters });
		const { runId } = await sessions.sync(first);
		await sessions.sync({
			...first,
			runId,
			revision: 2,
			characterCount: null,
			chapters: null,
		});
		expect(await history()).toMatchObject({ characterCount: 5000, chapters });
	});
});

describe("the readings of a book", () => {
	test("reading it again starts another, and keeps the one before", async () => {
		const { runId } = await sessions.sync(upload());
		await sessions.mutateRun({ bookUuid, id: runId, action: "finish" });
		// Opening a finished book is not reading it again.
		expect(await sessions.sync(upload())).toEqual({ runId });
		const id = uuid();
		await sessions.mutateRun({ bookUuid, id, action: "reread" });
		await sessions.mutateRun({ bookUuid, id, action: "reread" });
		const { runs, runId: shown } = await history();
		expect(shown).toBe(id);
		expect(runs.map(({ closureReason }) => closureReason)).toEqual([
			null,
			"finish",
		]);
		expect((await history(runId)).sessions).toHaveLength(2);
	});

	test("what was read before all of them gets one of its own, closed", async () => {
		const { runId } = await sessions.sync(upload());
		const old = await sessions.sync(
			upload({ startedAt: ago(90 * MINUTE), endedAt: ago(80 * MINUTE) }),
		);
		expect(old.runId).not.toBe(runId);
		expect((await history()).runs[1]).toMatchObject({
			id: old.runId,
			state: "left",
			closureReason: "historical_import",
		});
	});

	test("its goal remembers since when, until the date changes", async () => {
		const { runId: id } = await sessions.sync(upload());
		const run = async () => (await history()).runs[0];
		await sessions.setGoal({ bookUuid, id, goalDate: "2030-01-01" });
		const since = (await run())?.goalSetAt;
		expect(since).toBeTruthy();
		await Bun.sleep(5);
		await sessions.setGoal({ bookUuid, id, goalDate: "2030-01-01" });
		expect((await run())?.goalSetAt).toBe(since as string);
		await sessions.setGoal({ bookUuid, id, goalDate: "2030-02-01" });
		expect((await run())?.goalSetAt).not.toBe(since as string);
		await sessions.setGoal({ bookUuid, id, goalDate: null });
		expect(await run()).toMatchObject({ goalDate: null, goalSetAt: null });
	});

	test("one can be thrown away with its sessions; another book's, not", async () => {
		const { runId: id } = await sessions.sync(upload());
		await expect(
			sessions.discardRun({ bookUuid: "other", id }),
		).rejects.toMatchObject({ status: 404 });
		await sessions.discardRun({ bookUuid, id });
		expect(await history()).toMatchObject({ runs: [], sessions: [] });
	});
});

describe("the reader puts a session right", () => {
	test("what they say replaces what was recorded", async () => {
		const session = upload({
			segments: [part(10 * MINUTE, 9 * MINUTE, 0, 0.1)],
		});
		await sessions.sync(session);
		await sessions.correct({
			bookUuid,
			id: session.id,
			segment: part(60 * MINUTE, 30 * MINUTE, 0, 0.5, "manual"),
		});
		const { totalSeconds, sessions: kept, days } = await history();
		expect(totalSeconds).toBe(30 * 60);
		expect(kept[0]?.mode).toBe("retrospective");
		expect(days.reduce((sum, d) => sum + d.manualProgress, 0)).toBe(0.5);
		await expect(
			sessions.sync({ ...session, revision: 9, segments: [part(MINUTE, 0)] }),
		).rejects.toMatchObject({ status: 409 });
	});

	test("a discarded one does not come back with a late upload", async () => {
		const session = upload({ segments: [part(10 * MINUTE, 9 * MINUTE)] });
		await sessions.sync(session);
		await sessions.discard({ bookUuid, id: session.id });
		await sessions.sync({
			...session,
			revision: 5,
			segments: [part(MINUTE, 0)],
		});
		expect(await history()).toMatchObject({ sessions: [], totalSeconds: 0 });
		expect((await sessions.overview({ timeZone })).days).toEqual([]);
	});
});

test("preferences and goals are kept apart from one another", async () => {
	expect((await sessions.preferences()).mode).toBe("automatic");
	const goals = {
		readingUnit: "minutes" as const,
		reading: 30,
		listeningMinutes: null,
	};
	await sessions.setPreferences({
		mode: "manual",
		idleMinutes: 10,
		dayStartHour: 4,
	});
	await sessions.setGoals(goals);
	await sessions.setPreferences({ mode: "automatic", idleMinutes: 2 });
	expect(await sessions.preferences()).toEqual({
		mode: "automatic",
		idleMinutes: 2,
		dayStartHour: 4,
		goals,
	});
	expect((await sessions.today({ timeZone })).goals).toEqual(goals);
});

describe("all the books together", () => {
	const seconds = (days: { totalSeconds: number }[]) =>
		days.reduce((sum, day) => sum + day.totalSeconds, 0);

	test("a removed book still counts, without its name", async () => {
		await sessions.sync(upload({ segments: [part(10 * MINUTE, 9 * MINUTE)] }));
		await sessions.sync(
			upload({ bookUuid: "gone", segments: [part(8 * MINUTE, 7 * MINUTE)] }),
		);
		const { books: named, days } = await sessions.overview({ timeZone });
		expect(seconds(days)).toBe(120);
		expect(named.map(({ title }) => title)).toEqual(["夜の駅", null]);
		// The same file has the same name: it finds its history.
		books.push({ id: "gone", title: "雪国" });
		const back = await sessions.overview({ timeZone });
		expect(back.books.map(({ title }) => title).sort()).toEqual([
			"夜の駅",
			"雪国",
		]);
	});

	test("a finished book counts once, whoever says it", async () => {
		const [book] = books;
		if (book) book.finishedAt = now;
		expect((await sessions.overview({ timeZone })).finished).toHaveLength(1);
		const { runId: id } = await sessions.sync(upload());
		expect((await sessions.overview({ timeZone })).finished).toHaveLength(1);
		await sessions.mutateRun({ bookUuid, id, action: "finish" });
		expect((await sessions.overview({ timeZone })).finished).toHaveLength(1);
	});

	test("an audiobook counts as listening, also when it is finished", async () => {
		books.push({ id: "audio", title: "夜の駅", mediaType: "audiobook" });
		await sessions.sync(
			upload({
				bookUuid: "audio",
				durationSeconds: 600,
				segments: [
					{ ...part(10 * MINUTE, 9 * MINUTE, 0, 0.1), kind: "listening" },
				],
			}),
		);
		const audio = books.at(-1);
		if (audio) audio.finishedAt = now;
		const {
			days,
			books: named,
			finished,
		} = await sessions.overview({
			timeZone,
		});
		expect(days[0]).toMatchObject({ listeningSeconds: 60, readingSeconds: 0 });
		expect(named[0]).toMatchObject({ mediaType: "audiobook" });
		expect(finished).toMatchObject([{ medium: "listening" }]);
	});

	test("today leaves out what is not new nor of today", async () => {
		const characterCount = 1000;
		const { runId } = await sessions.sync(
			upload({
				startedAt: ago(5 * 24 * 60 * MINUTE),
				endedAt: ago(5 * 24 * 60 * MINUTE - MINUTE),
				state: "finished",
				characterCount,
				segments: [
					part(5 * 24 * 60 * MINUTE, 5 * 24 * 60 * MINUTE - MINUTE, 0, 0.5),
				],
			}),
		);
		// A whole zone away from midnight, so that ten minutes are of one day.
		const hour = new Date(now).getUTCHours();
		const zone = `Etc/GMT${hour >= 12 ? "+" : "-"}${Math.abs(hour - 12)}`;
		await sessions.sync(
			upload({
				runId,
				characterCount,
				segments: [part(9 * MINUTE, 8 * MINUTE, 0.4, 0.6)],
			}),
		);
		const { day } = await sessions.today({ timeZone: zone });
		expect(day).toMatchObject({ readingSeconds: 60, characters: 100 });
	});
});

describe("a copy of the sessions", () => {
	test("brings all of it to another device", async () => {
		await sessions.setPreferences({ mode: "manual", idleMinutes: 10 });
		const { runId } = await sessions.sync(
			upload({
				characterCount: 900,
				chapters: [{ title: null, start: 0 }],
				segments: [part(10 * MINUTE, 9 * MINUTE, 0, 0.1)],
			}),
		);
		await sessions.setGoal({ bookUuid, id: runId, goalDate: "2030-01-01" });
		const other = memoryStore();
		const elsewhere = keepSessions(other, async () => books);
		const copy = await copySessions(store);
		await restoreSessions(other, copy);
		await restoreSessions(other, copy);
		expect(await elsewhere.history({ bookUuid, timeZone })).toEqual(
			await history(),
		);
		expect(await elsewhere.preferences()).toEqual(await sessions.preferences());
	});

	test("does not undo what was changed here after it", async () => {
		const session = upload({ segments: [part(10 * MINUTE, 9 * MINUTE)] });
		await sessions.sync(session);
		const copy = await copySessions(store);
		await Bun.sleep(5);
		await sessions.discard({ bookUuid, id: session.id });
		await sessions.setPreferences({ mode: "off", idleMinutes: 5 });
		await restoreSessions(store, copy);
		expect((await history()).sessions).toEqual([]);
		expect((await sessions.preferences()).mode).toBe("off");
	});

	test("anything else is refused", async () => {
		await expect(restoreSessions(store, "{}")).rejects.toThrow();
	});
});

test("two at once do not lose anything", async () => {
	await Promise.all(
		[9, 7, 5, 3].map((minute) =>
			sessions.sync(
				upload({
					segments: [part(minute * MINUTE, (minute - 1) * MINUTE)],
				}),
			),
		),
	);
	const { runs, totalSeconds } = await history();
	expect(runs).toHaveLength(1);
	expect(totalSeconds).toBe(240);
});
