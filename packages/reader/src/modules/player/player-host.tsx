import { TooltipProvider } from "@nanahoshi/ui/components/tooltip";
import { useIsomorphicLayoutEffect } from "@nanahoshi/ui/hooks/use-isomorphic-layout-effect";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useState,
} from "react";
import { useAudioPlayerActions } from "./audio-player-context";
import { MiniPlayer, type MiniPlayerProps } from "./mini-player";
import type { ReadListenPlayerContext } from "./read-listen-player";

type PublishReadListenContext = (
	context: ReadListenPlayerContext,
) => () => void;

const PublishContext = createContext<PublishReadListenContext | null>(null);
const PublishedContext = createContext<ReadListenPlayerContext | undefined>(
	undefined,
);

/** Suspends playback while the page hides the player. */
function PausePlaybackWhileHidden() {
	const { pause, setExpanded } = useAudioPlayerActions();
	useMountEffect(() => {
		pause();
		setExpanded(false);
	});
	return null;
}

/** Lets the open book put its Read & Listen controls in the player's bar. */
export function ReadListenHost({ children }: { children: ReactNode }) {
	const [readListen, setReadListen] = useState<ReadListenPlayerContext>();
	const publish = useCallback<PublishReadListenContext>((context) => {
		setReadListen(context);
		return () => {
			setReadListen((current) => (current === context ? undefined : current));
		};
	}, []);
	return (
		<PublishContext value={publish}>
			<PublishedContext value={readListen}>{children}</PublishedContext>
		</PublishContext>
	);
}

/** The player, wherever the app puts it inside `ReadListenHost`. */
export function PlayerDock(props: Omit<MiniPlayerProps, "readListen">) {
	return (
		<TooltipProvider>
			<MiniPlayer {...props} readListen={useContext(PublishedContext)} />
		</TooltipProvider>
	);
}

/** Around a whole app, so that what plays goes on from one page to the next. */
export function PlayerHostProvider({
	children,
	hidden = false,
	...props
}: Omit<MiniPlayerProps, "readListen"> & {
	children: ReactNode;
	/** This page has no player: it pauses until another one has it again. */
	hidden?: boolean;
}) {
	return (
		<ReadListenHost>
			{children}
			{hidden ? <PausePlaybackWhileHidden /> : <PlayerDock {...props} />}
		</ReadListenHost>
	);
}

/** Publishes reader-only controls to the persistent player without owning it. */
export function PlayerHostReadListenBridge({
	context,
}: {
	context: ReadListenPlayerContext;
}) {
	const publish = useContext(PublishContext);
	if (!publish) {
		throw new Error(
			"PlayerHostReadListenBridge must be rendered inside ReadListenHost",
		);
	}

	useIsomorphicLayoutEffect(() => publish(context), [context, publish]);
	return null;
}
