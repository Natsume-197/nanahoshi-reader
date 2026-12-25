import { Reader, type ReaderHost } from "@reader/reader";
import {
	type LibraryBook,
	type LibraryPlace,
	libraryHost,
} from "@reader/reader/modules/library";
import { sessions } from "@reader/reader/modules/sessions";
import { useState } from "react";
import { type Go, SHELF } from "./address";
import { language } from "./messages";
import { setChromeColor } from "./page-theme";
import { sessionOptions } from "./sessions";

/** Loaded apart from the shelf: the reader is most of the download. */
export default function Reading({
	book: { id, filename, title, size },
	place,
	go,
	onError,
}: {
	book: LibraryBook;
	place: LibraryPlace;
	go: Go;
	onError: (message: string) => void;
}) {
	const [host] = useState<ReaderHost>(() => ({
		...libraryHost(place),
		locale: () => language,
		setChromeColor,
		notifyError: onError,
	}));
	const [modules] = useState(() => [sessions(sessionOptions(go))]);
	const exit = () => go(SHELF);
	return (
		<Reader
			host={host}
			book={{ id, filename, title, size }}
			modules={modules}
			onExit={exit}
			onBookCompleted={exit}
		/>
	);
}
