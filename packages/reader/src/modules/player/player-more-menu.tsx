import { Button } from "@nanahoshi/ui/components/button";
import {
	Drawer,
	DrawerContent,
	DrawerHeader,
	DrawerTitle,
} from "@nanahoshi/ui/components/drawer";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@nanahoshi/ui/components/popover";
import { Separator } from "@nanahoshi/ui/components/separator";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@nanahoshi/ui/components/tooltip";
import { useIsMobile } from "@nanahoshi/ui/hooks/use-mobile";
import { cn } from "@nanahoshi/ui/lib/utils";
import { DotsThreeVertical, X } from "@phosphor-icons/react";
import { memo, useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import { ReadListenIcon } from "../read-listen/read-listen-icon";
import { useAudioPlayerActions } from "./audio-player-context";
import type { MoreActions as AppActions } from "./mini-player";
import type { AudiobookPlayerData } from "./source";

const ROW_CLASS = "h-9 w-full justify-start gap-2 px-2 font-normal";

/**
 * Actions about the book rather than playback, shared by the popover and the
 * mobile drawer; the app adds its own. Settings (speed, jumps, sleep) live on their own buttons;
 * closing the player sits apart at the end, where it isn't hit by accident.
 */
function MoreActions({
	audiobook,
	appActions,
	onOpenReadListenReader,
	onReadListenIntent,
	onReadListenCommitIntent,
	onDone,
}: {
	audiobook: AudiobookPlayerData;
	appActions?: AppActions;
	onOpenReadListenReader?: () => void;
	onReadListenIntent?: () => void;
	onReadListenCommitIntent?: () => void;
	onDone: () => void;
}) {
	const { stop, setExpanded } = useAudioPlayerActions();

	return (
		<div className="flex flex-col gap-3">
			{appActions?.({
				audiobook,
				rowClassName: ROW_CLASS,
				done: onDone,
				collapse: () => {
					setExpanded(false);
					onDone();
				},
			})}
			{onOpenReadListenReader && (
				<Button
					variant="ghost"
					size="sm"
					className={ROW_CLASS}
					onPointerEnter={onReadListenIntent}
					onFocus={onReadListenCommitIntent}
					onPointerDown={onReadListenCommitIntent}
					onClick={() => {
						onDone();
						onOpenReadListenReader();
					}}
				>
					<ReadListenIcon aria-hidden="true" className="size-4" />
					{m["read_listen.open_full_reader"]()}
				</Button>
			)}
			{(appActions || onOpenReadListenReader) && <Separator />}
			<Button
				variant="ghost"
				size="sm"
				className={cn(ROW_CLASS, "text-destructive hover:text-destructive")}
				onClick={() => {
					stop();
					onDone();
				}}
			>
				<X className="size-4" />
				{m["audiobook.player_stop"]()}
			</Button>
		</div>
	);
}

/**
 * The expanded player's overflow menu. Everything that isn't playback lives
 * here — leaving the artwork, lists, the series, and closing the player. A bottom sheet on
 * phones, where a popover anchored to a corner button is a poor target.
 */
export const PlayerMoreMenu = memo(function PlayerMoreMenu({
	audiobook,
	moreActions,
	onOpenReadListenReader,
	onReadListenIntent,
	onReadListenCommitIntent,
}: {
	audiobook: AudiobookPlayerData;
	moreActions?: AppActions;
	onOpenReadListenReader?: () => void;
	onReadListenIntent?: () => void;
	onReadListenCommitIntent?: () => void;
}) {
	const isMobile = useIsMobile();
	const [open, setOpen] = useState(false);
	const label = m["audiobook.player_more"]();

	const trigger = (
		<Button
			variant="ghost"
			size="icon"
			aria-label={label}
			onClick={isMobile ? () => setOpen(true) : undefined}
			className="size-10 text-foreground"
		>
			<DotsThreeVertical className="size-5" weight="bold" />
		</Button>
	);

	if (isMobile) {
		return (
			<>
				{trigger}
				<Drawer
					open={open}
					onOpenChange={setOpen}
					overlayClassName="supports-backdrop-filter:backdrop-blur-none"
					showSwipeHandle
				>
					<DrawerContent className="rounded-t-[1.75rem] rounded-b-none border-x-0 border-b-0 [--drawer-content-max-height:min(80dvh,40rem)] [--drawer-inset:0px]">
						<DrawerHeader className="px-[max(1rem,var(--safe-area-left))] pt-2 pr-[max(1rem,var(--safe-area-right))] pb-2 text-start">
							<DrawerTitle>{label}</DrawerTitle>
						</DrawerHeader>
						<div className="min-h-0 overflow-y-auto overscroll-contain px-[max(1rem,var(--safe-area-left))] pt-1 pr-[max(1rem,var(--safe-area-right))] pb-[max(1rem,var(--safe-area-bottom))]">
							<MoreActions
								audiobook={audiobook}
								appActions={moreActions}
								onOpenReadListenReader={onOpenReadListenReader}
								onReadListenIntent={onReadListenIntent}
								onReadListenCommitIntent={onReadListenCommitIntent}
								onDone={() => setOpen(false)}
							/>
						</div>
					</DrawerContent>
				</Drawer>
			</>
		);
	}

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>{trigger}</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent side="bottom" sideOffset={8}>
					{label}
				</TooltipContent>
			</Tooltip>
			<PopoverContent
				side="bottom"
				align="end"
				sideOffset={8}
				className="w-64 rounded-xl p-3"
			>
				<MoreActions
					audiobook={audiobook}
					appActions={moreActions}
					onOpenReadListenReader={onOpenReadListenReader}
					onReadListenIntent={onReadListenIntent}
					onReadListenCommitIntent={onReadListenCommitIntent}
					onDone={() => setOpen(false)}
				/>
			</PopoverContent>
		</Popover>
	);
});
