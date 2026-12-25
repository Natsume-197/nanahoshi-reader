import { z } from "zod";
import {
	ReadingGoalsInput,
	ReadingPreferencesInput,
	ReadingSegmentInput,
	SyncReadingSessionInput,
} from "./model";
import type { KeptRun, KeptSession, SessionsStore } from "./store";

const FORMAT = "reader-sessions";
const instant = z.iso.datetime();

const runSchema = z.object({
	id: z.uuid(),
	bookUuid: z.string().min(1),
	startedAt: instant,
	endedAt: instant.nullable(),
	state: z.enum(["reading", "finished", "left"]),
	closureReason: z
		.enum(["finish", "leave", "reread", "historical_import"])
		.nullable(),
	goalDate: z.iso.date().nullable(),
	goalSetAt: instant.nullable(),
	changedAt: z.number(),
}) satisfies z.ZodType<KeptRun>;

const sessionSchema = SyncReadingSessionInput.extend({
	runId: z.uuid(),
	characterCount: z.number().nullable(),
	durationSeconds: z.number().nullable(),
	chapters: SyncReadingSessionInput.shape.chapters.unwrap().unwrap().nullable(),
	segments: z.array(ReadingSegmentInput),
	until: z.number(),
	lastBatch: z.array(z.string()),
	discarded: z.boolean().optional(),
	changedAt: z.number(),
}) satisfies z.ZodType<KeptSession>;

const copySchema = z.object({
	format: z.literal(FORMAT),
	preferences: ReadingPreferencesInput.required()
		.extend({ goals: ReadingGoalsInput })
		.optional(),
	runs: z.array(runSchema),
	sessions: z.array(sessionSchema),
});

/** All that is kept, to have it elsewhere. */
export const copySessions = (store: SessionsStore): Promise<string> =>
	store.read(async (rows) => {
		const [preferences, runs, sessions] = await Promise.all([
			rows.preferences(),
			rows.runs(),
			rows.sessions(),
		]);
		return JSON.stringify({ format: FORMAT, preferences, runs, sessions });
	});

/**
 * Adds a copy to what is here. What is on both sides stays as it was last left,
 * and nobody's preferences are replaced.
 */
export async function restoreSessions(store: SessionsStore, copy: string) {
	const { preferences, runs, sessions } = copySchema.parse(JSON.parse(copy));
	await store.write(async (rows) => {
		if (preferences && !(await rows.preferences()))
			rows.putPreferences(preferences);

		const here = new Map((await rows.runs()).map((run) => [run.id, run]));
		// Only one reading of a book goes on at a time: the one already here.
		const reading = new Set(
			[...here.values()].flatMap((run) =>
				run.state === "reading" ? [run.bookUuid] : [],
			),
		);
		for (const run of runs) {
			const present = here.get(run.id);
			if (present && present.changedAt >= run.changedAt) continue;
			const second =
				!present && run.state === "reading" && reading.has(run.bookUuid);
			rows.putRun(
				second
					? {
							...run,
							state: "left",
							endedAt: new Date().toISOString(),
							closureReason: "leave",
						}
					: run,
			);
		}

		const present = new Map(
			(await rows.sessions()).map((session) => [session.id, session]),
		);
		for (const session of sessions)
			if (session.changedAt > (present.get(session.id)?.changedAt ?? 0))
				rows.putSession(session);
	});
}
