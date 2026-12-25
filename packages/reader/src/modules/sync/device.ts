import { m } from "../../i18n/paraglide/messages";
import type { LibraryPlace } from "../library/place";
import {
	SyncError,
	type SyncProblem,
	type SyncSource,
	type SyncState,
} from "./source";
import { type SyncJob, syncStore } from "./sync-store";

export interface DeviceSyncOptions {
	place: LibraryPlace;
	/** Where the app serves the models, see `scripts/models.ts`. */
	modelsUrl?: string;
	database?: string;
}

/** What starting again would not change. */
const FINAL: SyncProblem[] = ["match", "language", "text"];

/**
 * Makes the text of the books follow their audio in this same device, one book
 * at a time. It goes on while the app is open, whatever is on screen, and from
 * where it was when it is opened again.
 */
export function deviceSync({
	place,
	modelsUrl = "/models/",
	database = "reader-sync",
}: DeviceSyncOptions): SyncSource {
	const store = syncStore(database);
	const states = new Map<string, SyncState>();
	const listeners = new Set<() => void>();
	const running = new Map<string, AbortController>();
	const otherWindows =
		typeof BroadcastChannel === "undefined"
			? undefined
			: new BroadcastChannel(database);

	const set = (bookId: string, state: SyncState | undefined) => {
		if (state) states.set(bookId, state);
		else states.delete(bookId);
		for (const listener of listeners) listener();
	};
	const tell = (bookId: string, state?: SyncState) => {
		set(bookId, state);
		otherWindows?.postMessage({ bookId, state });
	};
	otherWindows?.addEventListener("message", ({ data: { bookId, state } }) => {
		// Stopped there: whichever window was at it, stops.
		if (!state) running.get(bookId)?.abort();
		set(bookId, state);
	});

	const find = async (wanted: (job: SyncJob) => boolean) =>
		(await store.jobs()).find(wanted);

	const run = async (bookId: string, known?: SyncJob) => {
		if (running.has(bookId)) return;
		const stop = new AbortController();
		const { signal } = stop;
		running.set(bookId, stop);
		// One that goes on may already be on its way in another window.
		(known ? set : tell)(bookId, { status: "waiting" });
		let job = known;
		try {
			if (!job) {
				const before = await find((job) => job.bookId === bookId);
				job = {
					...(before ?? { token: `${bookId} ${Date.now()}`, bookId }),
					problem: undefined,
				};
				await store.save(job);
			}
			const { token } = job;
			const outcome = await oneAtATime(database, signal, async () => {
				// Another window may have finished it meanwhile.
				const kept = await find((job) => job.token === token);
				if (!kept) return "elsewhere";
				const { synchronize } = await import("./device-job").catch((error) => {
					throw new SyncError("connection", error);
				});
				const done = await synchronize({
					place,
					store,
					job: kept,
					modelsUrl,
					signal,
					tell: (state) => !signal.aborted && tell(bookId, state),
				});
				await store.remove(token);
				return done ? "done" : "unwanted";
			});
			if (outcome === "done") tell(bookId, { status: "done" });
			else if (outcome === "unwanted") tell(bookId);
			else if (states.get(bookId)?.status === "waiting") set(bookId, undefined);
		} catch (error) {
			if (signal.aborted) {
				// What it was keeping when it was told to stop.
				if (job) await store.remove(job.token).catch(console.error);
				return;
			}
			console.error(error);
			const problem = error instanceof SyncError ? error.problem : "unknown";
			const token = job?.token;
			// With what it wrote down on its way, to go on from there.
			const kept = await find((job) => job.token === token).catch(() => {});
			if (kept)
				await (FINAL.includes(problem)
					? store.remove(kept.token)
					: store.save({ ...kept, problem })
				).catch(console.error);
			tell(bookId, { status: "failed", problem });
		} finally {
			if (running.get(bookId) === stop) running.delete(bookId);
		}
	};

	/** Stops it, and leaves nothing to go on from. */
	const forget = (bookId: string) => {
		running.get(bookId)?.abort();
		running.delete(bookId);
		void store
			.jobs()
			.then((jobs) =>
				Promise.all(
					jobs
						.filter((job) => job.bookId === bookId)
						.map(({ token }) => store.remove(token)),
				),
			)
			.catch(console.error);
	};

	void store.jobs().then(
		(jobs) => {
			for (const job of jobs) {
				const problem = job.problem as SyncProblem | undefined;
				if (problem) set(job.bookId, { status: "failed", problem });
				else void run(job.bookId, job);
			}
		},
		// Some private windows forbid storage: then nothing was left half done.
		() => {},
	);

	return {
		state: (bookId) => states.get(bookId),
		watch(changed) {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		start: (bookId) => void run(bookId),
		cancel(bookId) {
			if (states.get(bookId)?.status === "done") return set(bookId, undefined);
			forget(bookId);
			tell(bookId);
		},
		forecast: async (bookId) =>
			(await import("./device-job")).forecast(place, bookId, modelsUrl),
		async addFile(bookId, file) {
			const before = states.get(bookId);
			// Said before it is kept: an open book waits for it to be done.
			tell(bookId, { status: "running", step: "download", share: 0 });
			try {
				const { addAudio } = await import("../library/add-audio");
				const books = (await place.list()).filter(({ id }) => id === bookId);
				const { problems } = await addAudio({
					place,
					audio: [],
					texts: [file],
					books,
					into: books[0],
					choose: async () => undefined,
					unsupported: (name) => m["sync.file_unknown"]({ name }),
				});
				if (problems.length) {
					tell(bookId, before);
					return problems.join(" ");
				}
				forget(bookId);
				tell(bookId, { status: "done" });
			} catch (error) {
				console.error(error);
				tell(bookId, before);
				return m["library.unreadable"](file);
			}
		},
	};
}

/** Also between windows: two at once would take the memory of both. */
async function oneAtATime<T>(
	name: string,
	signal: AbortSignal,
	work: () => Promise<T>,
): Promise<T> {
	// Browsers only offer it over https or on this same computer.
	if (!navigator.locks) return work();
	return navigator.locks.request(name, { signal }, work);
}
