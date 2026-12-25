import { libraryBooks } from "@nanahoshi/reader/modules/library";
import type { SessionsOptions } from "@nanahoshi/reader/modules/sessions";
import { deviceSessions } from "@nanahoshi/sessions/device";
import { bookAddress, type Go, SHELF, STATISTICS } from "./address";
import { place } from "./place";

/** What is read and for how long, on this device like the books. */
export const readingSessions = deviceSessions({ books: libraryBooks(place) });

/** The same for the clock of the reader and for the page of statistics. */
export const sessionOptions = (go: Go): SessionsOptions => ({
	source: readingSessions,
	links: {
		statistics: STATISTICS,
		library: SHELF,
		read: bookAddress,
		book: bookAddress,
	},
	openLink: go,
	usePlayAudiobook: () => (id) => go(bookAddress(id)),
});
