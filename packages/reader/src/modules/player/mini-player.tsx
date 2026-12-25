import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { cn } from "@nanahoshi/ui/lib/utils";
import {
	type ComponentType,
	type CSSProperties,
	memo,
	type ReactNode,
	useRef,
	useState,
} from "react";
import { ExpandedPlayer, type PlayerSidePanelMode } from "./expanded-player";
import { miniPlayerBarLayer } from "./mini-player-motion";
import "./player.css";
import { m } from "../../i18n/paraglide/messages";
import {
	useAudioPlayerActions,
	useAudioPlayerBook,
	useAudioPlayerExpanded,
} from "./audio-player-context";
import { PlayerBar } from "./player-bar";
import type { ReadListenPlayerContext } from "./read-listen-player";
import type { AudiobookPlayerData } from "./source";
import { usePlayerShortcuts } from "./use-player-shortcuts";
import { useSheetDrag } from "./use-sheet-drag";

function PlayerShortcuts() {
	usePlayerShortcuts();
	return null;
}

/** Moves focus into the panel on open and hands it back to the trigger on close. */
function FocusScope({
	container,
}: {
	container: React.RefObject<HTMLElement | null>;
}) {
	useMountEffect(() => {
		const previous = document.activeElement;
		// Not one of its buttons: that would show its name, and Escape would
		// close that first.
		container.current?.focus({ preventScroll: true });
		return () => {
			if (previous instanceof HTMLElement) previous.focus();
		};
	});
	return null;
}

/** Mounts once per open, so opening can undo what a swipe left behind. */
function OnOpen({ run }: { run: () => void }) {
	useMountEffect(run);
	return null;
}

/**
 * Starts the slide only once the freshly mounted contents have painted
 * off-screen. Flipping the sheet in the same commit that mounts them makes the
 * browser spend the transition's first frames on React and layout, so the
 * sheet jumps instead of gliding. Two frames: one to commit, one to paint.
 */
function RevealAfterPaint({ onReveal }: { onReveal: () => void }) {
	useMountEffect(() => {
		let second = 0;
		const first = requestAnimationFrame(() => {
			second = requestAnimationFrame(onReveal);
		});
		return () => {
			cancelAnimationFrame(first);
			cancelAnimationFrame(second);
		};
	});
	return null;
}

/** Stops the viewport overscroll gesture from reaching browser refresh. */
function DisablePullToRefresh() {
	useMountEffect(() => {
		document.documentElement.classList.add("expanded-player-open");
		return () => {
			document.documentElement.classList.remove("expanded-player-open");
		};
	});
	return null;
}

function readerPlayerThemeStyle(
	readerTheme: ReadListenPlayerContext["readerTheme"],
): CSSProperties {
	if (!readerTheme) return {};
	const mix = (percentage: number) =>
		`color-mix(in oklab, ${readerTheme.fontColor} ${percentage}%, ${readerTheme.backgroundColor})`;
	return {
		"--background": readerTheme.backgroundColor,
		"--foreground": readerTheme.fontColor,
		"--card": readerTheme.backgroundColor,
		"--card-foreground": readerTheme.fontColor,
		"--muted": mix(8),
		"--muted-foreground": mix(62),
		"--accent": mix(10),
		"--accent-foreground": readerTheme.fontColor,
		"--border": mix(14),
		"--ring": mix(55),
		"--sidebar": readerTheme.backgroundColor,
		"--sidebar-foreground": readerTheme.fontColor,
		"--sidebar-border": mix(14),
	} as CSSProperties;
}

export interface MiniPlayerProps {
	placement?: "dashboard" | "reader";
	/** The colours of the page it sits under. */
	readerTheme?: ReadListenPlayerContext["readerTheme"];
	readListen?: ReadListenPlayerContext;
	/** Opens the book of what plays, when it can be followed there. */
	openReadListen?: {
		open: () => void;
		/** It may be opened soon, and just before it is. */
		onIntent?: () => void;
		onCommitIntent?: () => void;
	};
	/** The app's own rows in the menu of the whole-screen player. */
	moreActions?: MoreActions;
	/** Rendered while it covers the screen, for Back to close just that. */
	backDismiss?: ComponentType<{ onDismiss: () => void }>;
}

/** `done` closes the menu; `collapse`, also the player. */
export type MoreActions = (menu: {
	audiobook: AudiobookPlayerData;
	rowClassName: string;
	done: () => void;
	collapse: () => void;
}) => ReactNode;

export const MiniPlayer = memo(function MiniPlayer({
	placement = "dashboard",
	readerTheme,
	readListen,
	openReadListen,
	moreActions,
	backDismiss: BackDismiss,
}: MiniPlayerProps) {
	const audiobook = useAudioPlayerBook();
	const isExpanded = useAudioPlayerExpanded();
	const { setExpanded } = useAudioPlayerActions();
	const [sidePanel, setSidePanel] = useState<PlayerSidePanelMode>(null);
	const sidePanelBookRef = useRef(audiobook?.uuid);
	if (audiobook?.uuid !== sidePanelBookRef.current) {
		sidePanelBookRef.current = audiobook?.uuid;
		setSidePanel(null);
	}
	const panelRef = useRef<HTMLDivElement>(null);
	const drag = useSheetDrag({
		panelRef,
		enabled: isExpanded,
		onDismiss: () => setExpanded(false),
	});

	// The panel stays mounted so the open transition has a painted start state;
	// its contents don't, or they'd re-render on every playback tick unseen.
	const [hasContent, setHasContent] = useState(false);
	if (isExpanded && !hasContent) setHasContent(true);
	// What the sheet shows, which trails isExpanded by the reveal's two frames
	// on open and follows it at once on close.
	const [sheetOpen, setSheetOpen] = useState(false);
	if (!isExpanded && sheetOpen) setSheetOpen(false);

	if (!audiobook) return null;

	return (
		<>
			{isExpanded && BackDismiss && (
				<BackDismiss onDismiss={() => setExpanded(false)} />
			)}
			<PlayerShortcuts />
			{isExpanded && <DisablePullToRefresh />}
			<div
				data-player-expanded={isExpanded}
				className={cn(
					"read-listen-player-dock writing-horizontal-tb fixed inset-x-0 text-sidebar-foreground md:bottom-0",
					miniPlayerBarLayer(isExpanded, hasContent),
					placement === "reader"
						? "bottom-[var(--safe-area-bottom)] after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-8 after:bg-sidebar after:content-['']"
						: "bottom-[calc(var(--mobile-tabbar-height)+var(--safe-area-bottom))]",
				)}
				style={
					{
						...readerPlayerThemeStyle(readerTheme ?? readListen?.readerTheme),
						"--player-height": "88px",
						"--player-reserve":
							"calc(var(--player-height) + var(--safe-area-bottom))",
					} as CSSProperties
				}
			>
				<PlayerBar
					readListen={readListen}
					onOpenReadListen={openReadListen?.open}
					onReadListenIntent={openReadListen?.onIntent}
					onReadListenCommitIntent={openReadListen?.onCommitIntent}
					showStopButton={placement !== "reader"}
				/>
			</div>

			<div
				ref={panelRef}
				data-expanded={sheetOpen}
				role="dialog"
				aria-modal="true"
				aria-label={m["audiobook.player_now_playing"]()}
				inert={!isExpanded}
				tabIndex={-1}
				onPointerDown={drag.onPointerDown}
				onPointerMove={drag.onPointerMove}
				onPointerUp={drag.onPointerUp}
				onPointerCancel={drag.onPointerCancel}
				onTransitionEnd={(event) => {
					if (
						event.target !== event.currentTarget ||
						(event.propertyName !== "transform" &&
							event.propertyName !== "opacity")
					) {
						return;
					}
					drag.clearInlineStyles();
					if (!isExpanded) setHasContent(false);
				}}
				// z-40 keeps it under the popup layer, so popovers open over it. Opening
				// is the deliberate action and gets the longer curve.
				className={cn(
					"expanded-player-sheet writing-horizontal-tb fixed inset-0 z-40 overflow-hidden bg-background outline-none",
				)}
			>
				{/* Reopening mid-dismissal: dropping the swipe's leftover transform
				    lets it slide back up from wherever it had got to. */}
				{isExpanded && <OnOpen run={drag.clearInlineStyles} />}
				{isExpanded && !sheetOpen && (
					<RevealAfterPaint onReveal={() => setSheetOpen(true)} />
				)}
				{isExpanded && <FocusScope container={panelRef} />}
				{hasContent && (
					<ExpandedPlayer
						readListen={readListen}
						onOpenReadListenReader={openReadListen?.open}
						onReadListenIntent={openReadListen?.onIntent}
						onReadListenCommitIntent={openReadListen?.onCommitIntent}
						moreActions={moreActions}
						sidePanel={sidePanel}
						onSidePanelChange={setSidePanel}
					/>
				)}
			</div>
		</>
	);
});
