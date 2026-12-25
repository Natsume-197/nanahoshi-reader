import { describe, expect, mock, test } from "bun:test";
import type { ReaderPosition } from "../../document/types";
import {
	disableReadListenReader,
	loadReadListenReaderSession,
	type ReadListenReaderSessionStorage,
	rememberReadListenReaderEntry,
	rememberReadListenReaderPosition,
	resolveReadListenReaderPosition,
} from "./reader-session";

function memoryStorage(): ReadListenReaderSessionStorage {
	const values = new Map<string, string>();
	return {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => values.set(key, value),
	};
}

describe("Read & Listen reader session", () => {
	test("remembers the live reader bookmark before leaving the mode", async () => {
		const position: ReaderPosition = {
			exploredCharCount: 420,
			progress: 0.42,
			scrollY: 1_200,
			modifiedAt: 1,
		};
		const steps: string[] = [];
		let finishLeaving = () => {};
		const rememberPosition = mock((remembered: ReaderPosition) => {
			steps.push(`remember:${remembered.exploredCharCount}`);
		});
		const leaving = new Promise<void>((resolve) => {
			finishLeaving = resolve;
		});

		const result = disableReadListenReader({
			getCurrentPosition: () => {
				steps.push("capture");
				return position;
			},
			rememberPosition,
			leaveMode: () => {
				steps.push("leave");
				return leaving;
			},
		});
		finishLeaving();
		await result;

		expect(steps).toEqual(["capture", "remember:420", "leave"]);
		expect(rememberPosition).toHaveBeenCalledWith(position);
	});

	test("reopens at the bookmark remembered when the mode was closed", async () => {
		const livePosition: ReaderPosition = {
			exploredCharCount: 420,
			progress: 0.42,
			scrollY: 1_200,
			modifiedAt: 1,
		};
		let rememberedPosition: ReaderPosition | undefined;
		await disableReadListenReader({
			getCurrentPosition: () => livePosition,
			rememberPosition: (position) => {
				rememberedPosition = position;
			},
			leaveMode: async () => {},
		});

		expect(
			resolveReadListenReaderPosition({
				livePosition: undefined,
				exploredCharCount: -1,
				rememberedPosition,
				bookCharCount: 1_000,
			}),
		).toEqual(livePosition);
	});

	test("remembers the exact origin and reader position for this pairing", () => {
		const storage = memoryStorage();
		rememberReadListenReaderEntry({
			storage,
			pairUuid: "pair-1",
			ebookUuid: "ebook-1",
			audiobookUuid: "audio-1",
			originHref: "/dashboard/search?q=alice",
			originHistoryIndex: 4,
			playheadSeconds: 120,
		});
		rememberReadListenReaderPosition({
			storage,
			pairUuid: "pair-1",
			position: {
				exploredCharCount: 420,
				progress: 0.42,
				scrollY: 1_200,
				modifiedAt: 1,
			},
			playheadSeconds: 121,
		});

		expect(
			loadReadListenReaderSession({ storage, pairUuid: "pair-1" }),
		).toEqual({
			version: 1,
			pairUuid: "pair-1",
			ebookUuid: "ebook-1",
			audiobookUuid: "audio-1",
			originHref: "/dashboard/search?q=alice",
			originHistoryIndex: 4,
			entryPlayheadSeconds: 120,
			positionPlayheadSeconds: 121,
			position: {
				exploredCharCount: 420,
				progress: 0.42,
				scrollY: 1_200,
				modifiedAt: 1,
			},
		});
	});

	test("resumes exact text only while the audio playhead is still nearby", () => {
		const position: ReaderPosition = {
			exploredCharCount: 420,
			progress: 0.42,
			modifiedAt: 1,
		};
		expect(
			resolveReadListenReaderPosition({
				livePosition: undefined,
				exploredCharCount: -1,
				rememberedPosition: position,
				rememberedPlayheadSeconds: 120,
				currentPlayheadSeconds: 120.5,
				bookCharCount: 1_000,
			}),
		).toEqual(position);
		expect(
			resolveReadListenReaderPosition({
				livePosition: undefined,
				exploredCharCount: -1,
				rememberedPosition: position,
				rememberedPlayheadSeconds: 120,
				currentPlayheadSeconds: 180,
				bookCharCount: 1_000,
			}),
		).toBeUndefined();
	});
});
