import type { ReadListenAudio } from "../read-listen/audio";
import {
	useAudioPlayerActions,
	useAudioPlayerState,
} from "./audio-player-context";
import { PlayerHostReadListenBridge } from "./player-host";
import type { AudiobookPlayerData } from "./source";

/**
 * Read & Listen narrated by this player. The app turns the audiobook that its
 * `ReadListenSource` answers into the one its player needs.
 */
export const playerAudio = (
	toPlayerData: (audiobook: { uuid: string }) => AudiobookPlayerData,
): ReadListenAudio => ({
	useState: () => {
		const player = useAudioPlayerState();
		return {
			audiobookUuid: player.audiobook?.uuid ?? null,
			isPlaying: player.isPlaying,
			playbackRate: player.speed,
			globalCurrentTime: player.globalCurrentTime,
		};
	},
	useActions: () => {
		const actions = useAudioPlayerActions();
		return {
			load: (audiobook) =>
				actions.loadAudiobook(toPlayerData(audiobook), { autoplay: false }),
			release: () => actions.setExpanded(false),
			play: actions.play,
			pause: actions.pause,
			seekTo: actions.seekTo,
			getGlobalCurrentTime: actions.getGlobalCurrentTime,
		};
	},
	Controls: PlayerHostReadListenBridge,
});
