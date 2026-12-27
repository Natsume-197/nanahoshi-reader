import type { ReaderAppOptions, ReaderStep } from "@nanahoshi/reader/app";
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

type Navigate = NonNullable<ReaderAppOptions["navigate"]>;

export const SHELF = "?";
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
const step = (fromShelf: number): ReaderStep["state"] =>
	fromShelf ? { fromShelf } : null;

const plain: Navigate = (search, { state, replace }) => {
	const address = search || window.location.pathname;
	if (replace) window.history.replaceState(state, "", address);
	else window.history.pushState(state, "", address);
};
let navigate = plain;

/** The way of a page whose addresses belong to a router. */
export const bindNavigation = (own: Navigate | undefined) => {
	navigate = own ?? plain;
};

export function useAddress() {
	const [address, setAddress] = useState(readAddress);
	const update = () => setAddress(readAddress());
	useWindowEvent("popstate", update);
	const move = (...where: Parameters<Navigate>) => {
		const moving = navigate(...where);
		update();
		// A router takes its time.
		if (moving instanceof Promise) void moving.then(update);
	};

	return {
		address,
		go(href: string) {
			const { search } = new URL(href, window.location.href);
			const steps = stepsFromShelf();
			if (search) {
				const onShelf = !window.location.search;
				move(search, {
					state: step(onShelf ? 1 : steps && steps + 1),
					replace: false,
				});
			} else if (steps) {
				// Back to the entry of the shelf, not a second one after the book.
				window.history.go(-steps);
			} else {
				move("", { state: null, replace: true });
			}
		},
		/** The same place, with something else in it. */
		replace(href: string) {
			const { search } = new URL(href, window.location.href);
			move(search, { state: step(stepsFromShelf()), replace: true });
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
		const moving = navigate(window.location.search, {
			state: step(steps && steps + 1),
			replace: false,
		});
		return () => {
			if (left.current) return;
			// Before it has arrived, it would leave another page.
			if (moving instanceof Promise)
				void moving.then(() => window.history.back());
			else window.history.back();
		};
	});
	return null;
}
