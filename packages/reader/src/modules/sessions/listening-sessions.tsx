import {
	type SessionsOptions,
	SessionsProvider,
	useSessions,
} from "./sessions-context";
import { useListeningTracker } from "./tracking/use-listening-tracker";

interface Playing {
	bookUuid: string;
	/** Something is sounding right now. */
	active: boolean;
	getPlaybackState: () => {
		currentTime: number;
		duration: number;
		playbackRate: number;
	};
}

/**
 * Records what is listened to. It is a `follower` of the player: it goes next
 * to it, and not in the reader, because an audiobook may go on without a book.
 */
export function listeningSessions({
	owner = "local",
	...options
}: SessionsOptions & {
	/** Whose sessions they are, the same as the `owner` of the reader. */
	owner?: string;
}) {
	return function ListeningSessions(playing: Playing) {
		return (
			<SessionsProvider {...options}>
				<Track owner={owner} {...playing} />
			</SessionsProvider>
		);
	};
}

function Track({ owner, ...playing }: Playing & { owner: string }) {
	const { source } = useSessions();
	useListeningTracker({ source, userId: owner, ...playing });
	return null;
}
