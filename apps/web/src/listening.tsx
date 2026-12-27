import type { ReaderModule } from "@nanahoshi/reader";
import {
	type LibraryBook,
	type LibraryPlace,
	openAudiobook,
} from "@nanahoshi/reader/modules/library";
import { player, playerAudio } from "@nanahoshi/reader/modules/player";
import { readListen } from "@nanahoshi/reader/modules/read-listen";
import { listeningSessions } from "@nanahoshi/reader/modules/sessions";
import {
	type SyncSource,
	sync as syncText,
} from "@nanahoshi/reader/modules/sync";
import { BackCloses, type Go } from "./address";
import { sessionOptions } from "./sessions";

export interface Listening {
	modules(options: {
		open: boolean;
		onOpenChange: (open: boolean) => void;
		startFromText: boolean;
		onReadListen: () => void;
	}): ReaderModule[];
	close(): void;
}

/** What a book with audio adds to the reader. Loaded only for those. */
export async function prepareListening(
	place: LibraryPlace,
	book: LibraryBook,
	go: Go,
	sync: SyncSource | undefined,
): Promise<Listening | undefined> {
	const opened = await openAudiobook(place, book);
	if (!opened) return;
	const { audiobook, source, readListen: text, close } = opened;
	const follower = listeningSessions(sessionOptions(go));
	const audio = playerAudio(() => audiobook);
	return {
		close,
		modules: ({ open, onOpenChange, startFromText, onReadListen }) => [
			player({
				source,
				audiobook,
				open,
				onOpenChange,
				readListen: Boolean(text),
				follower,
				backDismiss: BackCloses,
			}),
			...(text
				? [
						readListen({
							source: text,
							audio,
							pairUuid: open ? book.id : undefined,
							readyPairUuid: book.id,
							startFromText,
							enterMode: () => onOpenChange(true),
							leaveMode: () => onOpenChange(false),
							exitReadListen: () => onOpenChange(false),
						}),
					]
				: sync
					? [syncText({ source: sync, onReadListen })]
					: []),
		],
	};
}
