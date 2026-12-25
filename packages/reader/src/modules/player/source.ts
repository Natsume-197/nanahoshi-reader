/** An audiobook as the player needs it. */
export interface AudiobookPlayerData {
	uuid: string;
	title: string | null;
	filename: string;
	cover: PlayerCover | null;
	/** In seconds; the player finds out by itself when it plays. */
	duration: number | null;
	authors: { name: string }[];
	narrators: { name: string }[];
	/** In seconds of the whole audiobook, across its files. */
	chapters: {
		index: number;
		title: string | null;
		startTime: number;
		endTime: number;
	}[];
	audioFiles: { index: number; duration: number }[];
	/** To go on with the next one of its series. */
	seriesUuid?: string | null;
}

export interface PlayerCover {
	src: string;
	/** Other sizes of it, for the small picture of the bar. */
	srcSet?: string;
	/** For the whole screen; `src` when missing. */
	large?: string;
}

/** Only what changed: a speed on its own leaves the position as it was. */
export interface ListeningUpdate {
	bookUuid: string;
	currentTimeSeconds?: number;
	durationSeconds?: number;
	playbackRate?: number;
	/** Heard since the last time it was saved. */
	listeningTimeSeconds?: number;
	status?: "listening" | "completed";
}

/** Where the audiobooks are: an app's server, this device… */
export interface PlayerSource {
	/** Its files are asked for by number, starting at 0. */
	trackUrl(audiobookUuid: string, index: number): string;
	/** Where it was left, and the speed it was heard at. */
	loadProgress(audiobookUuid: string): Promise<
		| {
				currentTimeSeconds?: number | null;
				playbackRate?: number | null;
		  }
		| null
		| undefined
	>;
	/** It may be the last thing the page does: send it so that it survives. */
	saveProgress(update: ListeningUpdate): Promise<unknown>;
	/** To bring the player back after a reload; without it, it stays closed. */
	getAudiobook?(audiobookUuid: string): Promise<AudiobookPlayerData | null>;
	/** In their order, to go on with the next one. */
	listSeries?(
		seriesUuid: string,
	): Promise<{ uuid: string; title?: string | null }[]>;
	/** Nothing plays any more, and its position is saved. */
	onStopped?(): unknown;
}
