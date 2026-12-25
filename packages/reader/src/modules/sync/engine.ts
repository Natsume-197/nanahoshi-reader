import type { EngineReply, EngineTasks } from "./engine-messages";
import { SyncError } from "./source";

export type Backend = "webgpu" | "wasm";

/** Something that listens and aligns, away from the page. */
export interface Engine {
	ask<Name extends keyof EngineTasks>(
		task: Name,
		ask: EngineTasks[Name]["ask"],
		onSeconds?: (seconds: number) => void,
	): Promise<EngineTasks[Name]["answer"]>;
	/** At once, whatever it is doing. What was asked fails. */
	close(): void;
}

export function openEngine(backend: Backend): Engine {
	const worker =
		backend === "webgpu"
			? new Worker(new URL("./listen-gpu.worker.ts", import.meta.url), {
					type: "module",
				})
			: new Worker(new URL("./listen-cpu.worker.ts", import.meta.url), {
					type: "module",
				});
	const waiting = new Map<
		number,
		{
			resolve: (answer: never) => void;
			reject: (error: Error) => void;
			onSeconds?: (seconds: number) => void;
		}
	>();
	let count = 0;
	let closed: Error | undefined;
	const close = (reason: Error) => {
		closed ??= reason;
		worker.terminate();
		for (const { reject } of waiting.values()) reject(closed);
		waiting.clear();
	};
	worker.addEventListener("message", ({ data }: MessageEvent<EngineReply>) => {
		const asked = waiting.get(data.id);
		if (!asked) return;
		if ("seconds" in data) return asked.onSeconds?.(data.seconds);
		waiting.delete(data.id);
		if ("answer" in data) asked.resolve(data.answer as never);
		else
			asked.reject(
				data.unplayable
					? new SyncError("audio", data.failed)
					: new Error(data.failed),
			);
	});
	// Its code did not arrive, or it ran out of memory.
	worker.addEventListener("error", (event) => {
		event.preventDefault();
		close(new Error(event.message || "The engine stopped"));
	});
	return {
		ask: (task, ask, onSeconds) =>
			new Promise((resolve, reject) => {
				if (closed) return reject(closed);
				const id = ++count;
				waiting.set(id, { resolve, reject, onSeconds });
				worker.postMessage({ id, task, ask });
			}),
		close: () => close(new Error("The engine was closed")),
	};
}
