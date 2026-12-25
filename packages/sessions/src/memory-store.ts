import type { TrackingPreferences } from "./source";
import type { KeptRun, KeptSession, SessionRows, SessionsStore } from "./store";

/** For tests: a store that keeps nothing once they end. */
export function memoryStore(): SessionsStore {
	const kept = {
		runs: new Map<string, KeptRun>(),
		sessions: new Map<string, KeptSession>(),
		preferences: undefined as TrackingPreferences | undefined,
	};
	const listeners = new Set<() => void>();
	let queue: Promise<unknown> = Promise.resolve();

	const rowsOf = (state: typeof kept): SessionRows => {
		const ofBook = <T extends { bookUuid: string }>(
			rows: Map<string, T>,
			bookUuid?: string,
		) =>
			[...rows.values()].filter(
				(row) => bookUuid === undefined || row.bookUuid === bookUuid,
			);
		return {
			runs: async (bookUuid) => ofBook(state.runs, bookUuid),
			run: async (id) => state.runs.get(id),
			putRun: (run) => void state.runs.set(run.id, run),
			removeRun: (id) => void state.runs.delete(id),
			sessions: async (bookUuid) => ofBook(state.sessions, bookUuid),
			sessionsSince: async (until) =>
				ofBook(state.sessions).filter((session) => session.until >= until),
			session: async (id) => state.sessions.get(id),
			putSession: (session) => void state.sessions.set(session.id, session),
			removeSession: (id) => void state.sessions.delete(id),
			preferences: async () => state.preferences,
			putPreferences: (preferences) => {
				state.preferences = preferences;
			},
		};
	};
	const next = <T>(act: () => Promise<T>): Promise<T> => {
		const result = queue.then(act, act);
		queue = result.catch(() => {});
		return result;
	};

	return {
		read: (act) => next(() => act(rowsOf(structuredClone(kept)))),
		write: (act) =>
			next(async () => {
				const draft = structuredClone(kept);
				const result = await act(rowsOf(draft));
				Object.assign(kept, structuredClone(draft));
				for (const listener of listeners) listener();
				return result;
			}),
		watch(changed) {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
	};
}
