import { X } from "@phosphor-icons/react";
import { useMountEffect } from "@reader/ui/hooks/use-mount-effect";
import { useWindowEvent } from "@reader/ui/hooks/use-window-event";
import { lazy, Suspense, useState } from "react";
import {
	bookName,
	canOpen,
	type DeviceBook,
	FORMAT_NAMES,
	readBook,
} from "./book-file";
import { loadLastBook, saveLastBook } from "./last-book";
import { anyOf, text } from "./messages";
import { StartPage } from "./start-page";

const loadReader = () => import("./reading");
const Reading = lazy(loadReader);

/** The address says which book is open, so reloading and Back do the expected. */
const bookInAddress = () =>
	new URLSearchParams(window.location.search).get("book");

export function App() {
	const [last, setLast] = useState<DeviceBook>();
	const [openId, setOpenId] = useState(bookInAddress);
	const [error, setError] = useState<string>();
	const [dragging, setDragging] = useState(false);

	const close = () => {
		// Back to the entry of the start page, not a second one after the book.
		if (window.history.state?.fromStart) window.history.back();
		else {
			window.history.replaceState(null, "", window.location.pathname);
			setOpenId(null);
		}
	};
	const show = (book: DeviceBook) => {
		setError(undefined);
		setLast(book);
		const address = `?book=${book.id}`;
		if (openId) window.history.replaceState(window.history.state, "", address);
		else window.history.pushState({ fromStart: true }, "", address);
		setOpenId(book.id);
	};
	const openFile = async (file: File) => {
		if (!canOpen(file.name)) {
			setError(text.unsupported(file.name, anyOf(FORMAT_NAMES)));
			return;
		}
		let book: DeviceBook;
		try {
			book = await readBook(file);
		} catch {
			setError(text.unreadable(file.name));
			return;
		}
		// Without room to keep it, it is read all the same until the page closes.
		void saveLastBook(book).catch(() => {});
		show(book);
	};

	useMountEffect(() => {
		void loadLastBook()
			.catch(() => undefined)
			.then((book) => {
				setLast((current) => current ?? book);
				if (bookInAddress() !== book?.id) close();
			});
		// Fetched once the start page is up, so the first book opens at once.
		void loadReader().catch(() => {});
	});
	useWindowEvent("popstate", () => setOpenId(bookInAddress()));
	useWindowEvent("dragover", (event) => {
		if (!event.dataTransfer?.types.includes("Files")) return;
		event.preventDefault();
		setDragging(true);
	});
	useWindowEvent("dragleave", (event) => {
		// Null when it leaves the window, and not just one of its parts.
		if (!event.relatedTarget) setDragging(false);
	});
	useWindowEvent("drop", (event) => {
		setDragging(false);
		const file = event.dataTransfer?.files[0];
		if (!file) return;
		event.preventDefault();
		void openFile(file);
	});

	const open = last && last.id === openId ? last : undefined;
	// While the kept book is on its way, neither page: it takes an instant.
	if (openId && !open) return null;
	return (
		<>
			<title>{open ? bookName(open.filename) : "Reader"}</title>
			{open ? (
				<Suspense>
					<Reading
						key={open.id}
						book={open}
						onExit={close}
						onError={setError}
					/>
				</Suspense>
			) : (
				<StartPage
					dragging={dragging}
					last={last}
					onFile={(file) => void openFile(file)}
					onContinue={show}
				/>
			)}
			{error && (
				<div
					role="alert"
					className="fixed inset-x-4 bottom-[calc(1rem+var(--safe-area-bottom))] z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border border-border bg-popover p-4 font-reader-sans text-popover-foreground text-sm shadow-lg"
				>
					<p className="min-w-0 flex-1 break-words">{error}</p>
					<button
						type="button"
						aria-label={text.dismiss}
						onClick={() => setError(undefined)}
						className="-m-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
					>
						<X aria-hidden="true" className="size-4" />
					</button>
				</div>
			)}
		</>
	);
}
