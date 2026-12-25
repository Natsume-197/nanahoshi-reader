import { Reader, type ReaderHost } from "@reader/reader";
import {
	type LibraryBook,
	type LibraryPlace,
	libraryHost,
} from "@reader/reader/modules/library";
import { useState } from "react";
import { language } from "./messages";
import { setChromeColor } from "./page-theme";

/** Loaded apart from the shelf: the reader is most of the download. */
export default function Reading({
	book: { id, filename, title, size },
	place,
	onExit,
	onError,
}: {
	book: LibraryBook;
	place: LibraryPlace;
	onExit: () => void;
	onError: (message: string) => void;
}) {
	const [host] = useState<ReaderHost>(() => ({
		...libraryHost(place),
		locale: () => language,
		setChromeColor,
		notifyError: onError,
	}));
	return (
		<Reader
			host={host}
			book={{ id, filename, title, size }}
			onExit={onExit}
			onBookCompleted={onExit}
		/>
	);
}
