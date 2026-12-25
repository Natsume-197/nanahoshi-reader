import { deviceStore } from "./device-store";
import { type KnownBook, keepSessions } from "./keep-sessions";
import { copySessions, restoreSessions } from "./sessions-copy";
import type { ReadingSessionsSource } from "./source";

export type { KnownBook } from "./keep-sessions";

export interface DeviceSessions extends ReadingSessionsSource {
	/** All of it, as text; `restore` adds it to what another device has. */
	copy(): Promise<string>;
	restore(copy: string): Promise<void>;
}

/** Reading sessions kept in this browser, for an app without a server. */
export function deviceSessions({
	books,
	name,
}: {
	/** The books there are now, to name them in the statistics. */
	books: () => Promise<KnownBook[]>;
	/** Of the database; another one keeps another person's apart. */
	name?: string;
}): DeviceSessions {
	const store = deviceStore(name);
	return {
		...keepSessions(store, books),
		copy: () => copySessions(store),
		restore: (copy) => restoreSessions(store, copy),
	};
}
