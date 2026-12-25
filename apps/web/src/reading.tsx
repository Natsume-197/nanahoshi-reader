import { Reader, type ReaderHost } from "@reader/reader";
import type { DeviceBook } from "./book-file";
import { language } from "./messages";
import { setChromeColor } from "./page-theme";

/** Loaded apart from the start page: the reader is most of the download. */
export default function Reading({
	book,
	onExit,
	onError,
}: {
	book: DeviceBook;
	onExit: () => void;
	onError: (message: string) => void;
}) {
	const host: ReaderHost = {
		openFile: async () => ({ filename: book.filename, blob: book.file }),
		// The file is on this device already.
		cacheFiles: false,
		locale: () => language,
		setChromeColor,
		notifyError: onError,
	};
	return (
		<Reader
			host={host}
			book={{ id: book.id, filename: book.filename, size: book.file.size }}
			onExit={onExit}
		/>
	);
}
