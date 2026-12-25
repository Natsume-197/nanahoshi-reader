import { createContext, type ReactNode, useContext } from "react";
import { SharedQueryClient } from "../shared-query-client";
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

const ReadListenContext = createContext<ReadListenOptions | null>(null);

export function useReadListen(): ReadListenOptions {
	const options = useContext(ReadListenContext);
	if (!options) throw new Error("Wrap this in ReadListenProvider");
	return options;
}

export function ReadListenProvider({
	children,
	...options
}: ReadListenOptions & { children: ReactNode }) {
	return (
		<SharedQueryClient>
			<ReadListenContext value={options}>{children}</ReadListenContext>
		</SharedQueryClient>
	);
}
