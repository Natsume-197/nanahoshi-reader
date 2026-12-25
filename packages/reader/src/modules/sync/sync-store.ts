import type { Track } from "./engine-messages";

/** A book waiting for its text to follow its audio, or on its way. */
export interface SyncJob {
	token: string;
	bookId: string;
	/** When the audio it is made with was added: another one starts again. */
	audioAddedAt?: number;
	tracks?: Track[];
	/** Why it stopped. It waits for somebody to start it again. */
	problem?: string;
}

export type SyncStore = ReturnType<typeof syncStore>;

const JOBS = "jobs";
/** What was heard in every five minutes, by job, file and order. */
const PIECES = "pieces";

const ofJob = (token: string) => IDBKeyRange.bound([token], [token, []]);

/**
 * What is half done, apart from the books: listening takes long, and whoever
 * closes the page has to find it where it was.
 */
export function syncStore(database: string) {
	let opened: Promise<IDBDatabase> | undefined;
	const open = () => {
		opened ??= new Promise((resolve, reject) => {
			const opening = indexedDB.open(database, 1);
			opening.onupgradeneeded = () => {
				opening.result.createObjectStore(JOBS, { keyPath: "token" });
				opening.result.createObjectStore(PIECES);
			};
			opening.onerror = () => reject(opening.error);
			opening.onsuccess = () => resolve(opening.result);
		});
		return opened;
	};
	const run = async <T>(
		mode: IDBTransactionMode,
		act: (jobs: IDBObjectStore, pieces: IDBObjectStore) => IDBRequest<T>,
	): Promise<T> => {
		const work = (await open()).transaction([JOBS, PIECES], mode);
		return new Promise((resolve, reject) => {
			const request = act(work.objectStore(JOBS), work.objectStore(PIECES));
			work.oncomplete = () => resolve(request.result);
			work.onabort = () => reject(work.error);
		});
	};

	return {
		jobs: () =>
			run("readonly", (jobs) => jobs.getAll() as IDBRequest<SyncJob[]>),
		save: (job: SyncJob) => run("readwrite", (jobs) => jobs.put(job)),
		remove: (token: string) =>
			run("readwrite", (jobs, pieces) => {
				pieces.delete(ofJob(token));
				return jobs.delete(token);
			}),
		clearPieces: (token: string) =>
			run("readwrite", (_, pieces) => pieces.delete(ofJob(token))),
		/** The order of the file and of the piece of each one there is. */
		async pieces(token: string) {
			const keys = await run("readonly", (_, pieces) =>
				pieces.getAllKeys(ofJob(token)),
			);
			return keys.map((key) => (key as [string, number, number]).slice(1));
		},
		piece: (token: string, track: number, index: number) =>
			run(
				"readonly",
				(_, pieces) =>
					pieces.get([token, track, index]) as IDBRequest<
						Uint8Array<ArrayBuffer>
					>,
			),
		savePiece: (
			token: string,
			track: number,
			index: number,
			piece: Uint8Array,
		) =>
			run("readwrite", (_, pieces) => pieces.put(piece, [token, track, index])),
	};
}
