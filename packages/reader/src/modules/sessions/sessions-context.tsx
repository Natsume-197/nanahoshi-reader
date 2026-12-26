import type { ReadingSessionsSource } from "@nanahoshi/sessions/source";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { type NetworkMode, useQueryClient } from "@tanstack/react-query";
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
			<SessionsContext value={options}>
				<FollowSource source={options.source} />
				{children}
			</SessionsContext>
		</SharedQueryClient>
	);
}

/** What another window or a reader still closing writes shows up by itself. */
function FollowSource({ source }: { source: ReadingSessionsSource }) {
	const queries = useQueryClient();
	useMountEffect(() =>
		source.watch?.(
			() => void queries.invalidateQueries({ queryKey: sessionsKey() }),
		),
	);
	return null;
}

/** One on this device never has to wait for a connection. */
export const networkMode = ({
	worksOffline,
}: ReadingSessionsSource): NetworkMode => (worksOffline ? "always" : "online");

const KEY = "reading-sessions";
type Input<K extends "history" | "today" | "overview"> = NonNullable<
	Parameters<ReadingSessionsSource[K]>[0]
>;

/** What each screen asks for. Everything under `sessionsKey` refreshes together. */
export const sessionsKey = () => [KEY] as const;
export const preferencesKey = () => [KEY, "preferences"] as const;
/** The statistics alone: finishing a book changes them without a session. */
export const overviewKey = () => [KEY, "overview"] as const;

export const historyQuery = (
	source: ReadingSessionsSource,
	input: Input<"history">,
) => ({
	networkMode: networkMode(source),
	queryKey: [KEY, "history", input],
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		source.history(input, { signal }),
});

export const todayQuery = (
	source: ReadingSessionsSource,
	input: Input<"today">,
) => ({
	networkMode: networkMode(source),
	queryKey: [KEY, "today", input],
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		source.today(input, { signal }),
});

export const overviewQuery = (
	source: ReadingSessionsSource,
	input: Input<"overview">,
) => ({
	networkMode: networkMode(source),
	queryKey: [...overviewKey(), input],
	queryFn: ({ signal }: { signal: AbortSignal }) =>
		source.overview(input, { signal }),
});
