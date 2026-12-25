import type { TrackingPreferences } from "./source";
import type { KeptRun, KeptSession, SessionRows, SessionsStore } from "./store";

const RUNS = "runs";
const SESSIONS = "sessions";
const SETTINGS = "settings";
const PREFERENCES = "preferences";

/** Keeps the sessions in this browser. Nothing leaves the device. */
export function deviceStore(name = "reader-sessions"): SessionsStore {
	const listeners = new Set<() => void>();
	const otherWindows =
		typeof BroadcastChannel === "undefined"
			? undefined
			: new BroadcastChannel(name);
	const tell = () => {
		for (const listener of listeners) listener();
	};
	otherWindows?.addEventListener("message", tell);

	return {
		read: (act) => transaction(name, "readonly", act),
		async write(act) {
			const result = await transaction(name, "readwrite", act);
			tell();
			otherWindows?.postMessage("changed");
			return result;
		},
		watch(changed) {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
	};
}

/** Settles when all that `act` changed is really kept, or none of it. */
async function transaction<T>(
	name: string,
	mode: IDBTransactionMode,
	act: (rows: SessionRows) => Promise<T>,
): Promise<T> {
	const database = await open(name);
	try {
		const work = database.transaction([RUNS, SESSIONS, SETTINGS], mode);
		const done = new Promise<void>((resolve, reject) => {
			work.oncomplete = () => resolve();
			work.onabort = () => reject(work.error);
		});
		// Its own failure is the one worth telling, when there is one.
		done.catch(() => {});
		try {
			const result = await act(rowsOf(work));
			await done;
			return result;
		} catch (error) {
			try {
				work.abort();
			} catch {
				// It had already ended.
			}
			throw error;
		}
	} finally {
		database.close();
	}
}

function open(name: string): Promise<IDBDatabase> {
	const opening = indexedDB.open(name, 1);
	opening.onupgradeneeded = () => {
		const database = opening.result;
		database
			.createObjectStore(RUNS, { keyPath: "id" })
			.createIndex("book", "bookUuid");
		const sessions = database.createObjectStore(SESSIONS, { keyPath: "id" });
		sessions.createIndex("book", "bookUuid");
		sessions.createIndex("until", "until");
		database.createObjectStore(SETTINGS);
	};
	return answer(opening);
}

const answer = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

function rowsOf(work: IDBTransaction): SessionRows {
	const runs = work.objectStore(RUNS);
	const sessions = work.objectStore(SESSIONS);
	const settings = work.objectStore(SETTINGS);
	const ofBook = <T>(store: IDBObjectStore, bookUuid?: string): Promise<T[]> =>
		answer(
			bookUuid === undefined
				? store.getAll()
				: store.index("book").getAll(bookUuid),
		);
	return {
		runs: (bookUuid) => ofBook<KeptRun>(runs, bookUuid),
		run: (id) => answer(runs.get(id)),
		putRun: (run) => void runs.put(run),
		removeRun: (id) => void runs.delete(id),
		sessions: (bookUuid) => ofBook<KeptSession>(sessions, bookUuid),
		sessionsSince: (until) =>
			answer(sessions.index("until").getAll(IDBKeyRange.lowerBound(until))),
		session: (id) => answer(sessions.get(id)),
		putSession: (session) => void sessions.put(session),
		removeSession: (id) => void sessions.delete(id),
		preferences: () =>
			answer<TrackingPreferences | undefined>(settings.get(PREFERENCES)),
		putPreferences: (value) => void settings.put(value, PREFERENCES),
	};
}
