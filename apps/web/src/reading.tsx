import { Reader, type ReaderHost } from "@nanahoshi/reader";
import {
	type LibraryBook,
	type LibraryPlace,
	libraryHost,
} from "@nanahoshi/reader/modules/library";
import { sessions } from "@nanahoshi/reader/modules/sessions";
import { words } from "@nanahoshi/reader/modules/words";
import { useOnUnmount } from "@nanahoshi/ui/hooks/use-on-unmount";
import { Suspense, use, useState } from "react";
import { type Go, SHELF } from "./address";
import type { Listening } from "./listening";
import { language, text } from "./messages";
import { setChromeColor } from "./page-theme";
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
}

/** The page of a dictionary, for whoever publishes the web with one. */
const DICTIONARY: string | undefined = import.meta.env.VITE_DICTIONARY;
const dictionary = DICTIONARY
	? [words({ panel: DICTIONARY.replace("{language}", language) })]
	: [];

/** Loaded apart from the shelf: the reader is most of the download. */
export default function Reading(props: ReadingProps) {
	const { book, place, go, onError } = props;
	const [audio] = useState(async () => {
		if (!book.audio) return;
		try {
			const { prepareListening } = await import("./listening");
			return await prepareListening(place, book, go);
		} catch (error) {
			// The book can still be read.
			console.error(error);
			onError(text.audioMissing);
		}
	});
	useOnUnmount(() => void audio.then((audio) => audio?.close()));
	return (
		<Suspense>
			<OpenBook {...props} audio={audio} />
		</Suspense>
	);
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
	audio,
}: ReadingProps & { audio: Promise<Listening | undefined> }) {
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
				...dictionary,
				counted,
			]}
			onExit={exit}
			onBookCompleted={exit}
		/>
	);
}
