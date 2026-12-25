import type { ReaderModule } from "@reader/reader";
import {
	type LibraryBook,
	type LibraryPlace,
	openAudiobook,
} from "@reader/reader/modules/library";
import { player, playerAudio } from "@reader/reader/modules/player";
import { readListen } from "@reader/reader/modules/read-listen";
import { listeningSessions } from "@reader/reader/modules/sessions";
import { BackCloses, type Go } from "./address";
import { sessionOptions } from "./sessions";

export interface Listening {
	modules(open: boolean, onOpenChange: (open: boolean) => void): ReaderModule[];
	close(): void;
}

/** What a book with audio adds to the reader. Loaded only for those. */
export async function prepareListening(
	place: LibraryPlace,
	book: LibraryBook,
	go: Go,
): Promise<Listening | undefined> {
	const opened = await openAudiobook(place, book);
	if (!opened) return;
	const { audiobook, source, readListen: text, close } = opened;
	const follower = listeningSessions(sessionOptions(go));
	const audio = playerAudio(() => audiobook);
	return {
		close,
		modules: (open, onOpenChange) => [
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
							enterMode: () => onOpenChange(true),
							leaveMode: () => onOpenChange(false),
							exitReadListen: () => onOpenChange(false),
						}),
					]
				: []),
		],
	};
}
