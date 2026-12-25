import type { CtcModelDescriptor, CtcModelFile } from "honomiya/engine";
import { SyncError } from "./source";

/** Kept when somebody first needs them, so the next book starts at once. */
const CACHE = "reader-sync-models";

/** Its address changes with what it holds, so a kept one is never an old one. */
const address = (
	modelsUrl: string,
	{ id, revision }: CtcModelDescriptor,
	{ name }: CtcModelFile,
) => new URL(`${modelsUrl}${id}.${name}?${revision}`, location.href).href;

// Browsers only offer it over https or on this same computer.
const openCache = async () =>
	globalThis.caches?.open(CACHE).catch(() => undefined);

export async function isKept(
	modelsUrl: string,
	descriptor: CtcModelDescriptor,
	file: CtcModelFile,
) {
	const cache = await openCache();
	return Boolean(await cache?.match(address(modelsUrl, descriptor, file)));
}

/** One that does not open is not worth keeping. */
export async function forgetModel(
	modelsUrl: string,
	descriptor: CtcModelDescriptor,
	file: CtcModelFile,
) {
	const cache = await openCache();
	await cache?.delete(address(modelsUrl, descriptor, file));
}

export async function loadModel(
	modelsUrl: string,
	descriptor: CtcModelDescriptor,
	file: CtcModelFile,
	signal: AbortSignal,
	onShare?: (share: number) => void,
): Promise<Blob> {
	const url = address(modelsUrl, descriptor, file);
	const cache = await openCache();
	const kept = await cache?.match(url);
	if (kept) return kept.blob();
	try {
		const response = await fetch(url, { signal });
		// Some servers answer with their front page when a file is missing.
		const page = response.headers.get("content-type")?.includes("text/html");
		if (!response.ok || !response.body || page)
			throw new Error(`There is no ${url}`);
		const chunks: Uint8Array<ArrayBuffer>[] = [];
		const reader = response.body.getReader();
		let loaded = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			loaded += value.length;
			onShare?.(Math.min(1, loaded / file.bytes));
		}
		const model = new Blob(chunks);
		// Without room for it, it is downloaded again the next time.
		await cache?.put(url, new Response(model)).catch(() => {});
		return model;
	} catch (error) {
		if (signal.aborted) throw error;
		throw new SyncError("connection", error);
	}
}
