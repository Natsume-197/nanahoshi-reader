import { devicePlace, Library } from "@reader/reader/modules/library";
import { useMountEffect } from "@reader/ui/hooks/use-mount-effect";
import { useWindowEvent } from "@reader/ui/hooks/use-window-event";
import { lazy, Suspense, useState } from "react";
import { InstallNotice } from "./install-notice";

const loadReader = () => import("./reading");
const Reading = lazy(loadReader);

const place = devicePlace();

/** The address says which book is open, so reloading and Back do the expected. */
const bookInAddress = () =>
	new URLSearchParams(window.location.search).get("book");

export function App() {
	const [openId, setOpenId] = useState(bookInAddress);

	const close = () => {
		// Back to the entry of the shelf, not a second one after the book.
		if (window.history.state?.fromShelf) window.history.back();
		else {
			window.history.replaceState(null, "", window.location.pathname);
			setOpenId(null);
		}
	};
	const open = (id: string) => {
		const address = `?${new URLSearchParams({ book: id })}`;
		if (openId) window.history.replaceState(window.history.state, "", address);
		else window.history.pushState({ fromShelf: true }, "", address);
		setOpenId(id);
	};

	// Fetched once the shelf is up, so the first book opens at once.
	useMountEffect(() => void loadReader().catch(() => {}));
	useWindowEvent("popstate", () => setOpenId(bookInAddress()));

	return (
		<>
			{!openId && <title>Reader</title>}
			<Library
				place={place}
				openId={openId}
				onOpen={open}
				onMissing={close}
				notice={<InstallNotice />}
			>
				{(book, { onError }) => (
					<>
						<title>{book.title}</title>
						<Suspense>
							<Reading
								key={book.id}
								book={book}
								place={place}
								onExit={close}
								onError={onError}
							/>
						</Suspense>
					</>
				)}
			</Library>
		</>
	);
}
