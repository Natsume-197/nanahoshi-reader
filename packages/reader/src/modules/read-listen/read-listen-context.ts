import { createContext, useContext } from "react";
import type { ReadListenAudio, ReadListenAudiobook } from "./audio";
import type { ReadListenCue } from "./manifest";

/** Where the synchronized text and its audiobook come from. */
export interface ReadListenSource {
	getSession(
		input: { pairUuid: string; ebookUuid: string },
		options?: { signal?: AbortSignal },
	): Promise<{
		pair: { audiobookUuid: string };
		alignment: { cues: ReadListenCue[]; createdAt: string };
	}>;
	getAudiobook(
		input: { uuid: string },
		options?: { signal?: AbortSignal },
	): Promise<ReadListenAudiobook>;
}

export interface ReadListenOptions {
	source: ReadListenSource;
	/** The app's player, which narrates the book. */
	audio: ReadListenAudio;
	/** Every 30 seconds while the mode is on; null when it ends. */
	onActivity?: (
		activity: { pairUuid: string; ebookUuid: string } | null,
	) => void;
}

export const ReadListenContext = createContext<ReadListenOptions | null>(null);

export function useReadListen(): ReadListenOptions {
	const options = useContext(ReadListenContext);
	if (!options) throw new Error("Read & Listen needs its source and player");
	return options;
}
