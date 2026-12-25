import { Separator } from "@nanahoshi/ui/components/separator";
import { Switch } from "@nanahoshi/ui/components/switch";
import { GearSix } from "@phosphor-icons/react";
import { memo } from "react";
import { m } from "../../i18n/paraglide/messages";
import {
	useAudioPlayerActions,
	useAudioPlayerBook,
	useAudioPlayerState,
} from "./audio-player-context";
import { PlayerPopoverButton } from "./player-controls";
import { JumpSettings } from "./player-jump-settings";
import { SleepSettings } from "./player-sleep-control";
import { SpeedSettings } from "./player-speed-control";

const AutoplayNextSetting = memo(function AutoplayNextSetting() {
	const { autoplayNext } = useAudioPlayerState();
	const { setAutoplayNext } = useAudioPlayerActions();
	return (
		<div className="flex items-center justify-between gap-2">
			<span id="autoplay-next-label" className="font-medium text-xs">
				{m["audiobook.player_autoplay_next"]()}
			</span>
			<Switch
				checked={autoplayNext}
				onCheckedChange={setAutoplayNext}
				aria-labelledby="autoplay-next-label"
			/>
		</div>
	);
});

/**
 * Gear popover grouping the secondary playback settings so the compact player
 * bar doesn't grow with each new option.
 */
export const PlayerSettings = memo(function PlayerSettings({
	side = "top",
}: {
	side?: "top" | "bottom";
}) {
	// Not even null: whoever plays it knows nothing of series.
	const inSeries = useAudioPlayerBook()?.seriesUuid !== undefined;
	return (
		<PlayerPopoverButton
			label={m["audiobook.player_settings"]()}
			side={side}
			align="end"
			contentClassName="w-64 gap-3"
			trigger={<GearSix className="size-4" />}
		>
			<SpeedSettings />
			<Separator />
			<SleepSettings />
			<Separator />
			<JumpSettings />
			<Separator />
			{inSeries && <AutoplayNextSetting />}
		</PlayerPopoverButton>
	);
});
