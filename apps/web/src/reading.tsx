import { Reader, type ReaderHost, type ReaderModule } from "@nanahoshi/reader";
import {
	type LibraryBook,
	type LibraryPlace,
	libraryHost,
} from "@nanahoshi/reader/modules/library";
import { sessions } from "@nanahoshi/reader/modules/sessions";
import type { SyncSource } from "@nanahoshi/reader/modules/sync";
import type { WordsOptions } from "@nanahoshi/reader/modules/words";
import { useOnUnmount } from "@nanahoshi/ui/hooks/use-on-unmount";
import { Suspense, use, useState } from "react";
import { type Go, SHELF } from "./address";
import type { Listening } from "./listening";
import { language, text } from "./messages";
import { sessionOptions } from "./sessions";

interface ReadingProps {
	book: LibraryBook;
	place: LibraryPlace;
	/** Its audiobook is at hand. */
	listening: boolean;
	onListening: (listening: boolean) => void;
	/** Its audio goes to where the text is, and not the other way round. */
	startFromText: boolean;
	/** Opens it again with its text following the audio. */
	onReadListen: () => void;
	go: Go;
	onError: (message: string) => void;
	/** Who explains the words, for whoever has somebody. */
	dictionary?: WordsOptions["panel"];
	/** Makes the text follow the audio, for whoever can. */
	sync?: SyncSource;
	setChromeColor?: (color: string | null) => void;
}

/** Loaded apart from the shelf: the reader is most of the download. */
export default function Reading(props: ReadingProps) {
	const { book, place, go, onError, dictionary, sync } = props;
	const [asked] = useState(() => dictionaryModule(dictionary));
	const [audio] = useState(async () => {
		if (!book.audio) return;
		try {
			const { prepareListening } = await import("./listening");
			return await prepareListening(place, book, go, sync);
		} catch (error) {
			// The book can still be read.
			console.error(error);
			onError(text.audioMissing);
		}
	});
	useOnUnmount(() => void audio.then((audio) => audio?.close()));
	return (
		<Suspense>
			<OpenBook {...props} audio={audio} asked={asked} />
		</Suspense>
	);
}

async function dictionaryModule(
	panel: WordsOptions["panel"] | undefined,
): Promise<ReaderModule[]> {
	if (!panel) return [];
	try {
		const { words } = await import("@nanahoshi/reader/modules/words");
		return [words({ panel })];
	} catch (error) {
		// The book can still be read.
		console.error(error);
		return [];
	}
}

function OpenBook({
	book: { id, filename, title, size },
	place,
	listening,
	onListening,
	startFromText,
	onReadListen,
	go,
	onError,
	setChromeColor,
	audio,
	asked,
}: ReadingProps & {
	audio: Promise<Listening | undefined>;
	asked: Promise<ReaderModule[]>;
}) {
	const [host] = useState<ReaderHost>(() => ({
		...libraryHost(place),
		locale: () => language,
		setChromeColor,
		notifyError: onError,
	}));
	const [counted] = useState(() => sessions(sessionOptions(go)));
	const exit = () => go(SHELF);
	return (
		<Reader
			host={host}
			book={{ id, filename, title, size }}
			modules={[
				...(use(audio)?.modules({
					open: listening,
					onOpenChange: onListening,
					startFromText,
					onReadListen,
				}) ?? []),
				...use(asked),
				counted,
			]}
			onExit={exit}
			onBookCompleted={exit}
		/>
	);
}
