import { openEbook } from "@nanahoshi/parser";
import {
	type CtcModelDescriptor,
	defaultCtcModelForLanguage,
	planListening,
} from "honomiya/engine";
import { durationOf, SYNCED_TEXT } from "../library/audio-files";
import type { LibraryBook, LibraryPlace } from "../library/place";
import { type Backend, type Engine, openEngine } from "./engine";
import type { Track } from "./engine-messages";
import { forgetModel, isKept, loadModel } from "./models";
import { SyncError, type SyncForecast, type SyncState } from "./source";
import type { SyncJob, SyncStore } from "./sync-store";

/** Of the audio, how much has to be in the book: less is another book. */
const LEAST_NARRATED = 0.2;
/** Seconds of audio heard in one, more or less. */
const GPU_SPEED = 40;
const WORKER_SPEED = 2.5;

interface Work {
	place: LibraryPlace;
	store: SyncStore;
	job: SyncJob;
	modelsUrl: string;
	signal: AbortSignal;
	tell: (state: SyncState) => void;
	/** The tests bring their own. */
	open?: (backend: Backend) => Engine;
	gpu?: () => Promise<boolean>;
}

/**
 * Listens to the audiobook of a book in pieces, keeping each one, and then
 * looks for the sentences of the book in it. False when there is nothing to do
 * any more: the book is gone, or its audio is another one.
 */
export async function synchronize({
	place,
	store,
	job: { token, bookId, ...before },
	modelsUrl,
	signal,
	tell,
	open = openEngine,
	gpu = hasGpu,
}: Work): Promise<boolean> {
	const { extras } = place;
	const book = await unsynced(place, bookId);
	const audio = book?.audio;
	if (!book || !audio || !extras) return false;
	const isStillWanted = async () => {
		const now = await unsynced(place, bookId);
		return now?.audio?.addedAt === audio.addedAt;
	};
	tell({ status: "running", step: "download", share: 0 });

	const { sections, language, descriptor } = await readText(place, book);
	const files = await Promise.all(
		audio.files.map(({ name }) => extras.read(bookId, name)),
	);
	const same = before.audioAddedAt === audio.addedAt;
	if (!same) await store.clearPieces(token);
	let tracks = same ? before.tracks : undefined;

	const engines = new Set<Engine>();
	const closeAll = () => {
		for (const engine of engines) engine.close();
		engines.clear();
	};
	const start = (backend: Backend) => {
		signal.throwIfAborted();
		const engine = open(backend);
		engines.add(engine);
		return engine;
	};
	signal.addEventListener("abort", closeAll);

	/** False when it is not wanted any more. */
	const listen = async (backend: Backend, count: number) => {
		const { model, modelInt8, vocabulary } = descriptor.files;
		// The small one is quicker on a processor, and the big one on a GPU.
		const file = backend === "wasm" ? (modelInt8 ?? model) : model;
		const words = await loadModel(modelsUrl, descriptor, vocabulary, signal);
		const weights = await loadModel(
			modelsUrl,
			descriptor,
			file,
			signal,
			(share) => tell({ status: "running", step: "download", share }),
		);
		const workers = Array.from({ length: count }, () => start(backend));

		if (!tracks) {
			const measured: Track[] = [];
			const left = [...files.entries()];
			await Promise.all(
				workers.map(async (worker) => {
					for (let next = left.shift(); next; next = left.shift())
						measured[next[0]] = await worker.ask("measure", { file: next[1] });
				}),
			);
			tracks = measured;
			await store.save({
				token,
				bookId,
				audioAddedAt: audio.addedAt,
				tracks,
			});
		}
		const pieces = piecesOf(descriptor, tracks);
		const kept = new Set(
			(await store.pieces(token)).map((key) => key.join("/")),
		);
		const left = pieces.filter(
			({ track, chunk }) => !kept.has(`${track}/${chunk.index}`),
		);
		const secondsOf = (some: typeof pieces) =>
			some.reduce((sum, { seconds }) => sum + seconds, 0);
		const total = secondsOf(pieces);
		let heard = total - secondsOf(left);
		const already = heard;
		if (left.length)
			await Promise.all(
				workers.map(async (worker) =>
					worker.ask("open", {
						model: weights,
						vocabulary: await words.text(),
						descriptorId: descriptor.id,
					}),
				),
			).catch(async (error) => {
				// A graphics card can refuse one that is whole.
				if (backend === "wasm" && !signal.aborted)
					await forgetModel(modelsUrl, descriptor, file);
				throw error;
			});

		const startedAt = performance.now();
		const underway = new Map<Engine, number>();
		let toldAt = Number.NEGATIVE_INFINITY;
		const report = () => {
			const now = performance.now();
			if (now - toldAt < 500) return;
			toldAt = now;
			let done = heard;
			for (const seconds of underway.values()) done += seconds;
			const elapsed = (now - startedAt) / 1000;
			const speed = (done - already) / elapsed;
			tell({
				status: "running",
				step: "listen",
				share: total ? Math.min(1, done / total) : 1,
				// The first moments say little of how long it takes.
				secondsLeft:
					elapsed > 10 && speed > 0 ? (total - done) / speed : undefined,
			});
		};
		report();
		let wanted = true;
		await Promise.all(
			workers.map(async (worker) => {
				for (let next = left.shift(); next && wanted; next = left.shift()) {
					const { track, plan, chunk, seconds } = next;
					const piece = await worker.ask(
						"listen",
						{
							file: files[track] as Blob,
							track: tracks?.[track] as Track,
							plan,
							chunk,
						},
						(seconds) => {
							underway.set(worker, seconds);
							report();
						},
					);
					signal.throwIfAborted();
					wanted &&= await isStillWanted();
					if (wanted) await store.savePiece(token, track, chunk.index, piece);
					underway.delete(worker);
					heard += seconds;
					report();
				}
			}),
		);
		return wanted;
	};

	try {
		const attempts: [Backend, number][] = [
			...((await gpu()) ? ([["webgpu", 1]] as [Backend, number][]) : []),
			["wasm", workerCount()],
			// Several may not fit in the memory of a phone.
			["wasm", 1],
		];
		for (const [index, [backend, count]] of attempts.entries()) {
			try {
				if (!(await listen(backend, count))) return false;
				break;
			} catch (error) {
				const last = index === attempts.length - 1;
				const quota =
					error instanceof DOMException && error.name === "QuotaExceededError";
				if (quota) throw new SyncError("space", error);
				if (last || signal.aborted || error instanceof SyncError) throw error;
				// The next one goes on from the pieces this one left.
				console.error(error);
			} finally {
				closeAll();
			}
		}

		const measured = tracks as unknown as Track[];
		const pieces = piecesOf(descriptor, measured);
		const { manifest, narrated } = await start("wasm").ask("align", {
			sections,
			locale: language,
			ebook: { file: await place.read(bookId), filename: book.filename },
			tracks: await Promise.all(
				measured.map(async (track, index) => ({
					...track,
					filename: audio.files[index]?.filename ?? "",
					parts: await Promise.all(
						pieces
							.filter((piece) => piece.track === index)
							.map(({ chunk }) => store.piece(token, index, chunk.index)),
					),
				})),
			),
			chapters:
				measured.length === 1
					? audio.chapters.map(({ title, startTime, endTime }) => ({
							startMs: Math.round(startTime * 1000),
							endMs: Math.round(endTime * 1000),
							...(title && { title }),
						}))
					: [],
		});
		signal.throwIfAborted();
		if (narrated < LEAST_NARRATED) throw new SyncError("match");
		const now = await unsynced(place, bookId);
		if (now?.audio?.addedAt !== audio.addedAt) return false;
		await extras.save(
			{ id: bookId, audio: { ...now.audio, syncedText: SYNCED_TEXT } },
			{ [SYNCED_TEXT]: new Blob([manifest], { type: "application/json" }) },
		);
		return true;
	} finally {
		closeAll();
		signal.removeEventListener("abort", closeAll);
	}
}

export async function forecast(
	place: LibraryPlace,
	bookId: string,
	modelsUrl: string,
): Promise<SyncForecast> {
	const book = await unsynced(place, bookId);
	if (!book?.audio) return {};
	// Only WAV files can be read without it.
	const plain = book.audio.files.every(({ filename }) =>
		/\.wav$/i.test(filename),
	);
	if (!plain && !("AudioDecoder" in globalThis)) return { problem: "audio" };
	try {
		const { descriptor } = await readText(place, book);
		const { model, modelInt8 } = descriptor.files;
		const gpu = await hasGpu();
		const file = gpu ? model : (modelInt8 ?? model);
		const speed = gpu ? GPU_SPEED : workerCount() * WORKER_SPEED;
		return {
			slow: !gpu,
			seconds: durationOf(book.audio) / speed,
			download: (await isKept(modelsUrl, descriptor, file))
				? undefined
				: file.bytes,
			onThisDevice: true,
		};
	} catch (error) {
		console.error(error);
		return { problem: error instanceof SyncError ? error.problem : "unknown" };
	}
}

/** The book, while it has audio and no text that follows it. */
async function unsynced(place: LibraryPlace, id: string) {
	const book = (await place.list()).find((book) => book.id === id);
	return book?.audio && !book.audio.syncedText ? book : undefined;
}

async function readText(place: LibraryPlace, book: LibraryBook) {
	const document = await openEbook(await place.read(book.id), {
		filename: book.filename,
	});
	try {
		const { content, metadata } = document;
		if (content.kind !== "html") throw new SyncError("text");
		const sections: { id: string; html: string }[] = [];
		for (const { id } of content.sections)
			sections.push({ id, html: (await content.openSection(id))?.html ?? "" });
		const language = languageOf(
			metadata.language,
			sections.map(({ html }) => html).join(""),
		);
		const descriptor = defaultCtcModelForLanguage(language);
		if (!descriptor) throw new SyncError("language");
		return { sections, language, descriptor };
	} finally {
		await document.close();
	}
}

/** Many books in Japanese say nothing of it, or that they are in English. */
export function languageOf(said: string, html: string) {
	const text = html.replace(/<[^>]*>/g, "");
	const count = (letters: RegExp) => text.match(letters)?.length ?? 0;
	return count(/[ぁ-ゖァ-ヺ]/g) > count(/\p{L}/gu) / 10 ? "ja" : said;
}

function piecesOf(descriptor: CtcModelDescriptor, tracks: Track[]) {
	return tracks.flatMap(({ durationMs }, track) => {
		const plan = planListening(descriptor, durationMs);
		return plan.chunks.map((chunk) => ({
			track,
			plan,
			chunk,
			seconds:
				((chunk.ownedEndFrame - chunk.ownedStartFrame) * plan.frameMs) / 1000,
		}));
	});
}

async function hasGpu() {
	try {
		const adapter = await navigator.gpu?.requestAdapter();
		// One made of software is slower than the processor alone.
		return Boolean(adapter && !adapter.info.isFallbackAdapter);
	} catch {
		return false;
	}
}

/** Half of the processor at most: whoever waits is also reading. */
function workerCount() {
	const { hardwareConcurrency = 2 } = navigator;
	// Only some browsers say it, and none of those of an iPhone.
	const memory =
		(navigator as { deviceMemory?: number }).deviceMemory ??
		(matchMedia("(pointer: coarse)").matches ? 4 : 8);
	const fit = memory <= 2 ? 1 : memory <= 4 ? 2 : 4;
	return Math.max(1, Math.min(fit, Math.floor(hardwareConcurrency / 2)));
}
