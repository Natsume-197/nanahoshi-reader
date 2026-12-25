import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import {
	type AcousticModel,
	acousticModelOf,
	alignWithCtc,
	type CtcModelDescriptor,
	type CtcVocabulary,
	chunkSpan,
	concatEmissions,
	ctcManifest,
	ctcModel,
	decodeEmissions,
	encodeEmissions,
	extractHtmlSentences,
	listenToChunk,
	parseVocabularyText,
} from "honomiya/engine";
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from "mediabunny";
import type { InferenceSession, Tensor } from "onnxruntime-web";
import type {
	EngineReply,
	EngineRequest,
	EngineTasks,
} from "./engine-messages";
import { resampler } from "./resample";

/** What is used of ONNX Runtime, which comes in one piece for each backend. */
interface Runtime {
	InferenceSession: {
		create(
			model: Uint8Array,
			options: InferenceSession.SessionOptions,
		): Promise<InferenceSession>;
	};
	Tensor: typeof Tensor;
	env: { logLevel?: string; wasm: { numThreads?: number } };
}

type Tasks = {
	[Name in keyof EngineTasks]: (
		ask: EngineTasks[Name]["ask"],
		tell: (seconds: number) => void,
	) => Promise<EngineTasks[Name]["answer"]>;
};

class UnplayableError extends Error {}

/** Answers, one at a time, what the page asks. */
export function serveEngine(runtime: Runtime, backend: "webgpu" | "wasm") {
	runtime.env.logLevel = "error";
	// Several threads need a page isolated from every other site; there are
	// several workers instead.
	runtime.env.wasm.numThreads = 1;
	let opened:
		| {
				model: AcousticModel;
				descriptor: CtcModelDescriptor;
				vocabulary: CtcVocabulary;
		  }
		| undefined;

	const tasks: Tasks = {
		async open({ model, vocabulary, descriptorId }) {
			const session = await runtime.InferenceSession.create(
				new Uint8Array(await model.arrayBuffer()),
				{
					executionProviders: [backend],
					graphOptimizationLevel: "all",
					// It warns of what each part of the model runs on, which is as it is.
					logSeverityLevel: 3,
				},
			);
			const descriptor = ctcModel(descriptorId);
			opened = {
				descriptor,
				vocabulary: parseVocabularyText(vocabulary),
				model: acousticModelOf({
					session: session as unknown as Parameters<
						typeof acousticModelOf
					>[0]["session"],
					Tensor: runtime.Tensor,
					descriptor,
				}),
			};
			return undefined;
		},

		async measure({ file }) {
			const track = await audioTrack(file);
			return {
				durationMs: Math.round((await track.computeDuration()) * 1000),
				sha256: await fingerprint(file),
			};
		},

		async listen({ file, track, plan, chunk }, tell) {
			if (!opened) throw new Error("The engine is not open");
			const { descriptor, vocabulary, model } = opened;
			const { startMs, durationMs } = chunkSpan(plan, chunk);
			const { emissions } = await listenToChunk({
				descriptor,
				vocabulary,
				model,
				plan,
				chunk,
				pcm: await decode(file, startMs, durationMs, descriptor.sampleRate),
				source: track,
				onWindow: (endFrame) =>
					tell(((endFrame - chunk.ownedStartFrame) * plan.frameMs) / 1000),
			});
			return encodeEmissions(emissions) as Uint8Array<ArrayBuffer>;
		},

		async align({ sections, locale, ebook, tracks, chapters }) {
			const pages = new Map(sections.map(({ id, html }) => [id, html]));
			const sentences = await extractHtmlSentences(
				{
					sections,
					openSection: async (id) => ({ html: pages.get(id) ?? "" }),
				},
				locale,
			);
			const heard = tracks.map(({ parts }) =>
				concatEmissions(parts.map(decodeEmissions)),
			);
			const { cues } = alignWithCtc(sentences, heard, {
				locale,
				chapters: chapters.map((chapter, index) => ({ index, ...chapter })),
			});
			// Its audio says something else: there is nothing to write.
			if (!cues.length) return { manifest: "", narrated: 0 };
			const total = tracks.reduce((sum, track) => sum + track.durationMs, 0);
			const found = cues.reduce(
				(sum, { cue }) => sum + cue.endMs - cue.startMs,
				0,
			);
			return {
				manifest: JSON.stringify(
					ctcManifest({
						cues,
						tracks: heard,
						ebook: {
							sha256: await fingerprint(ebook.file),
							filename: ebook.filename,
						},
						audioFiles: tracks,
						words: true,
						now: new Date(),
					}),
				),
				narrated: total ? found / total : 0,
			};
		},
	};

	const reply = (message: EngineReply, transfer: Transferable[] = []) =>
		(self as unknown as Worker).postMessage(message, transfer);
	let last: Promise<unknown> = Promise.resolve();
	self.addEventListener("message", ({ data }: MessageEvent<EngineRequest>) => {
		const { id, task, ask } = data;
		const run = tasks[task] as (
			ask: unknown,
			tell: (seconds: number) => void,
		) => Promise<unknown>;
		last = last.then(async () => {
			try {
				const answer = await run(ask, (seconds) => reply({ id, seconds }));
				reply(
					{ id, answer },
					answer instanceof Uint8Array ? [answer.buffer as ArrayBuffer] : [],
				);
			} catch (error) {
				console.error(error);
				reply({
					id,
					failed: String(error),
					unplayable: error instanceof UnplayableError,
				});
			}
		});
	});
}

async function audioTrack(file: Blob) {
	try {
		const input = new Input({
			source: new BlobSource(file),
			formats: ALL_FORMATS,
		});
		const track = await input.getPrimaryAudioTrack();
		if (track && (await track.canDecode())) return track;
	} catch (error) {
		throw new UnplayableError("The audio cannot be opened", { cause: error });
	}
	throw new UnplayableError("The browser cannot decode the audio");
}

/** A stretch of the file: one channel, at the rate the model wants. */
async function decode(
	file: Blob,
	startMs: number,
	durationMs: number,
	sampleRate: number,
): Promise<Float32Array> {
	const track = await audioTrack(file);
	const rate = track.sampleRate;
	// A little more on each side, for what the change of rate looks around.
	const margin = 0.05;
	const start = Math.max(0, startMs / 1000 - margin);
	const end = (startMs + durationMs) / 1000 + margin;
	const first = Math.round(start * rate);
	const mono = new Float32Array(Math.ceil((end - start) * rate) + 1);
	let plane = new Float32Array(0);
	for await (const sample of new AudioSampleSink(track).samples(start, end)) {
		const frames = sample.numberOfFrames;
		const channels = sample.numberOfChannels;
		const offset = Math.round(sample.timestamp * rate) - first;
		if (plane.length !== frames) plane = new Float32Array(frames);
		const from = Math.max(0, -offset);
		const to = Math.min(frames, mono.length - offset);
		for (let channel = 0; channel < channels; channel++) {
			sample.copyTo(plane, { planeIndex: channel, format: "f32-planar" });
			for (let index = from; index < to; index++)
				(mono[offset + index] as number) += (plane[index] as number) / channels;
		}
		sample.close();
	}
	const count = Math.round((durationMs / 1000) * sampleRate);
	const begin = (startMs / 1000) * rate - first;
	if (rate === sampleRate) {
		const whole = Math.round(begin);
		return mono.slice(whole, whole + count);
	}
	return resampler(rate, sampleRate)(mono, begin, count);
}

/** Piece by piece: an audiobook does not fit in the memory of a phone. */
async function fingerprint(file: Blob): Promise<string> {
	const hash = sha256.create();
	const reader = file.stream().getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return bytesToHex(hash.digest());
		hash.update(value);
	}
}
