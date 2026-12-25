import type { ListeningPlan, TechnicalChunk } from "honomiya/engine";

/** One file of the audiobook, measured. */
export interface Track {
	sha256: string;
	durationMs: number;
}

export interface Alignment {
	/** The manifest of Read & Listen, as JSON. */
	manifest: string;
	/** Of the audio, how much of it was found in the book. */
	narrated: number;
}

/** What an engine can be asked, and what it answers. */
export interface EngineTasks {
	/** Before anything else. */
	open: {
		ask: { model: Blob; vocabulary: string; descriptorId: string };
		answer: undefined;
	};
	measure: { ask: { file: Blob }; answer: Track };
	/** Tells the seconds it gets to in the meantime. */
	listen: {
		ask: {
			file: Blob;
			track: Track;
			plan: ListeningPlan;
			chunk: TechnicalChunk;
		};
		answer: Uint8Array<ArrayBuffer>;
	};
	align: {
		ask: {
			sections: { id: string; html: string }[];
			locale: string;
			ebook: { file: Blob; filename: string };
			tracks: (Track & { filename: string; parts: Uint8Array[] })[];
			/** Of the whole audiobook, when a single file holds it. */
			chapters: { startMs: number; endMs: number; title?: string }[];
		};
		answer: Alignment;
	};
}

export type EngineRequest = {
	[Name in keyof EngineTasks]: {
		id: number;
		task: Name;
		ask: EngineTasks[Name]["ask"];
	};
}[keyof EngineTasks];

export type EngineReply = { id: number } & (
	| { answer: unknown }
	| { seconds: number }
	| { failed: string; unplayable: boolean }
);
