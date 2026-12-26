import { bookOfAudiobook } from "@nanahoshi/reader/modules/library";
import type { StatsView } from "@nanahoshi/reader/modules/statistics";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useWindowEvent } from "@nanahoshi/ui/hooks/use-window-event";
import { useRef, useState } from "react";

/** What is on screen is in the address, so reloading and Back do the expected. */
export interface Address {
	/** The open book. */
	book: string | null;
	/** With its audiobook at hand. */
	listening: boolean;
	/** Of what, while they are open. */
	statistics: StatsView | "" | null;
	/** Whose work the web is made of. */
	licenses: boolean;
}

export const SHELF = "./";
export const STATISTICS = "?statistics";
export const LICENSES = "?licenses";
const LISTENING = "listening";

/** Of a book, or of its audiobook: the book, ready to be listened to. */
export function bookAddress(id: string) {
	const book = bookOfAudiobook(id);
	return book
		? listeningAddress(book)
		: `?${new URLSearchParams({ book: id })}`;
}
export const listeningAddress = (book: string) =>
	`?${new URLSearchParams({ book })}&${LISTENING}`;
export const statisticsAddress = (view: StatsView) => `${STATISTICS}=${view}`;

function readAddress(): Address {
	const search = new URLSearchParams(window.location.search);
	return {
		book: search.get("book"),
		listening: search.has(LISTENING),
		statistics: search.get("statistics") as Address["statistics"],
		licenses: search.has("licenses"),
	};
}

/** How many steps back the shelf is; 0 when it was never visited. */
const stepsFromShelf = () => Number(window.history.state?.fromShelf ?? 0);

export function useAddress() {
	const [address, setAddress] = useState(readAddress);
	const update = () => setAddress(readAddress());
	useWindowEvent("popstate", update);

	return {
		address,
		go(href: string) {
			const { search } = new URL(href, window.location.href);
			const steps = stepsFromShelf();
			if (search) {
				const onShelf = !window.location.search;
				const state =
					steps || onShelf ? { fromShelf: onShelf ? 1 : steps + 1 } : null;
				window.history.pushState(state, "", search);
				update();
			} else if (steps) {
				// Back to the entry of the shelf, not a second one after the book.
				window.history.go(-steps);
			} else {
				window.history.replaceState(null, "", window.location.pathname);
				update();
			}
		},
		/** The same place, with something else in it. */
		replace(href: string) {
			window.history.replaceState(window.history.state, "", href);
			update();
		},
	};
}

export type Go = ReturnType<typeof useAddress>["go"];

/** Back closes what is over the page, and not the page. */
export function BackCloses({ onDismiss }: { onDismiss: () => void }) {
	const left = useRef(false);
	useWindowEvent("popstate", () => {
		left.current = true;
		onDismiss();
	});
	useMountEffect(() => {
		const steps = stepsFromShelf();
		const state = steps ? { fromShelf: steps + 1 } : null;
		window.history.pushState(state, "");
		return () => {
			if (!left.current) window.history.back();
		};
	});
	return null;
}
