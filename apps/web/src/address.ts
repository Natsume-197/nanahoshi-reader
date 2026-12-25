import { useWindowEvent } from "@reader/ui/hooks/use-window-event";
import { useState } from "react";

/** What is on screen is in the address, so reloading and Back do the expected. */
export interface Address {
	/** The open book. */
	book: string | null;
	statistics: boolean;
}

export const SHELF = "./";
export const STATISTICS = "?statistics";
export const bookAddress = (id: string) =>
	`?${new URLSearchParams({ book: id })}`;

function readAddress(): Address {
	const search = new URLSearchParams(window.location.search);
	return { book: search.get("book"), statistics: search.has("statistics") };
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
