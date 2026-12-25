import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { Headphones } from "@phosphor-icons/react";
import type { ComponentType } from "react";
import { m } from "../../i18n/paraglide/messages";
import type { ReaderModule } from "../../reader-module";
import { ReaderIconButton } from "../../ui/chrome/reader-header";
import {
	AudioPlayerProvider,
	type PlaybackFollowerProps,
	useAudioPlayerActions,
	useAudioPlayerExpanded,
} from "./audio-player-context";
import type { MiniPlayerProps } from "./mini-player";
import { PlayerDock, ReadListenHost } from "./player-host";
import type { AudiobookPlayerData, PlayerSource } from "./source";

export interface PlayerModuleOptions
	extends Pick<MiniPlayerProps, "moreActions" | "backDismiss"> {
	source: PlayerSource;
	/** The one of the open book. */
	audiobook: AudiobookPlayerData;
	/** The bar is under the book. */
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/**
	 * Read & Listen opens and closes this player: it has its own button and
	 * loads the audiobook itself.
	 */
	readListen?: boolean;
	/** What follows the playback, such as the listening sessions. */
	follower?: ComponentType<PlaybackFollowerProps>;
}

/**
 * An audiobook under the open book. An app whose player goes on from page to
 * page uses `AudioPlayerProvider` and `PlayerHostProvider` around itself.
 */
export function player(options: PlayerModuleOptions): ReaderModule {
	const { source, follower, audiobook, readListen } = options;
	return {
		id: "player",
		wrap: (reader) => (
			<AudioPlayerProvider source={source} follower={follower}>
				<ReadListenHost>{reader}</ReadListenHost>
			</AudioPlayerProvider>
		),
		useBook: ({ theme }) => {
			const { open, onOpenChange, moreActions, backDismiss } = options;
			const expanded = useAudioPlayerExpanded();
			return {
				headerControl: !readListen && (
					<ReaderIconButton
						title={m["audiobook.listen"]()}
						ariaLabel={m["audiobook.listen"]()}
						pressed={open}
						onClick={() => onOpenChange(!open)}
					>
						<Headphones
							aria-hidden="true"
							className="size-5"
							weight={open ? "fill" : "regular"}
						/>
					</ReaderIconButton>
				),
				bottomBar: open
					? {
							expanded,
							content: (
								<>
									{!readListen && <Load audiobook={audiobook} />}
									<PlayerDock
										placement="reader"
										readerTheme={theme}
										moreActions={moreActions}
										backDismiss={backDismiss}
									/>
								</>
							),
						}
					: undefined,
				layer: () => !open && <Stop />,
			};
		},
	};
}

function Load({ audiobook }: { audiobook: AudiobookPlayerData }) {
	const { loadAudiobook } = useAudioPlayerActions();
	useMountEffect(() => loadAudiobook(audiobook, { autoplay: false }));
	return null;
}

function Stop() {
	const { stop } = useAudioPlayerActions();
	useMountEffect(stop);
	return null;
}
