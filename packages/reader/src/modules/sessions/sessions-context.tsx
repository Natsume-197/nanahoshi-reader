import type { ReadingSessionsSource } from "@reader/sessions/source";
import { createContext, type ReactNode, useContext } from "react";
import { SharedQueryClient } from "../shared-query-client";

/** What sessions and statistics ask of whoever shows them. */
export interface SessionsOptions {
	source: ReadingSessionsSource;
	/** Pages they can lead to. A link left out is not shown. */
	links?: {
		statistics?: string;
		library?: string;
		read?: (bookId: string) => string;
		book?: (bookId: string, mediaType: "ebook" | "audiobook") => string;
	};
	/** Opens one of those links without reloading the page. */
	openLink?: (href: string) => void;
	/** A hook: what starts an audiobook in the app's own player. */
	usePlayAudiobook?: () => (bookId: string) => Promise<void> | void;
	/** The images of a cover for these widths; by default, the cover as it is. */
	coverImage?: (
		cover: string,
		widths: number[],
	) => { src: string; srcSet?: string } | null;
	track?: (event: string, properties?: Record<string, unknown>) => void;
}

const SessionsContext = createContext<SessionsOptions | null>(null);

export function useSessions(): SessionsOptions {
	const options = useContext(SessionsContext);
	if (!options) throw new Error("Wrap this in SessionsProvider");
	return options;
}

/**
 * Sessions and statistics read their data from here. The reader's module puts
 * it around the reader; a page of its own, such as statistics, needs one too.
 */
export function SessionsProvider({
	children,
	...options
}: SessionsOptions & { children: ReactNode }) {
	return (
		<SharedQueryClient>
			<SessionsContext value={options}>{children}</SessionsContext>
		</SharedQueryClient>
	);
}

const KEY = "reading-sessions";
type Input<K extends keyof ReadingSessionsSource> = NonNullable<
	Parameters<ReadingSessionsSource[K]>[0]
>;

/** What each screen asks for. Everything under `sessionsKey` refreshes together. */
export const sessionsKey = () => [KEY] as const;
export const preferencesKey = () => [KEY, "preferences"] as const;

export const historyQuery = (
	source: ReadingSessionsSource,
	input: Input<"history">,
) => ({
	queryKey: [KEY, "history", input],
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		source.history(input, { signal }),
});

export const todayQuery = (
	source: ReadingSessionsSource,
	input: Input<"today">,
) => ({
	queryKey: [KEY, "today", input],
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		source.today(input, { signal }),
});

export const overviewQuery = (
	source: ReadingSessionsSource,
	input: Input<"overview">,
) => ({
	queryKey: [KEY, "overview", input],
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		source.overview(input, { signal }),
});
