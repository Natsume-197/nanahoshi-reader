import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { type RefObject, useRef } from "react";
import type { ReaderPosition } from "../../document/types";
import { m } from "../../i18n/paraglide/messages";
import type {
	OpenBook,
	ReaderModule,
	ReaderModuleParts,
	ReaderRuntime,
} from "../../reader-module";
import { ReaderIconButton } from "../../ui/chrome/reader-header";
import {
	type ReadListenOptions,
	ReadListenProvider,
} from "./read-listen-context";
import { ReadListenIcon } from "./read-listen-icon";
import { ReadListenRuntime } from "./read-listen-runtime";
import { ReadListenSettings } from "./read-listen-settings";
import {
	disableReadListenReader,
	loadReadListenReaderSession,
	rememberReadListenReaderPosition,
	resolveReadListenReaderPosition,
} from "./reader-session";

function RestoreReadListenPosition({
	position,
	stop,
	restore,
}: {
	position: ReaderPosition;
	stop: () => void;
	restore: (position: ReaderPosition) => void;
}) {
	useMountEffect(() => {
		stop();
		let restoreFrame = 0;
		const layoutFrame = requestAnimationFrame(() => {
			restoreFrame = requestAnimationFrame(() => restore(position));
		});
		return () => {
			cancelAnimationFrame(layoutFrame);
			cancelAnimationFrame(restoreFrame);
		};
	});
	return null;
}

function PersistReadListenPositionOnExit({
	getCurrentPosition,
	rememberPosition,
}: {
	getCurrentPosition: () => ReaderPosition | undefined;
	rememberPosition: (position: ReaderPosition) => void;
}) {
	useMountEffect(() => () => {
		const position = getCurrentPosition();
		if (position) rememberPosition(position);
	});
	return null;
}

const livePosition = (runtime: ReaderRuntime, remembered?: ReaderPosition) =>
	resolveReadListenReaderPosition({
		livePosition: runtime.apiRef.current?.getPosition(),
		exploredCharCount: runtime.exploredRef.current,
		rememberedPosition: remembered,
		bookCharCount: runtime.bookCharCountRef.current,
	});

/** Switching the mode leaves the focus on its button; reading keys need the page. */
function FocusReader({
	surfaceRef,
}: {
	surfaceRef: RefObject<HTMLElement | null>;
}) {
	useMountEffect(() => {
		surfaceRef.current?.focus({ preventScroll: true });
	});
	return null;
}

export interface ReadListenModuleOptions extends ReadListenOptions {
	/** The pairing being listened to: with it, the mode is on. */
	pairUuid: string | undefined;
	/** A pairing of this book that can be started. */
	readyPairUuid: string | undefined;
	/** It opens with the mode on, and the audio goes to where the text is. */
	startFromText?: boolean;
	/** Left out when the player stops by itself on leaving the mode. */
	stopAudio?: () => void;
	enterMode: (pairUuid: string) => void | Promise<void>;
	/** Back to plain reading, staying in the reader. */
	leaveMode: () => void | Promise<void>;
	/** The player's "exit Read & Listen": may leave the reader altogether. */
	exitReadListen: () => void | Promise<void>;
	/** While the app's own player bar is on screen, below the book or over it. */
	playerBar?: { expanded: boolean };
}

/**
 * Read & Listen: the text follows an audiobook. The app owns where the mode
 * lives (the web's URL, the phone's screen state), so switching it goes
 * through its callbacks.
 */
export function readListen(options: ReadListenModuleOptions): ReaderModule {
	return {
		id: "read-listen",
		wrap: (reader) => (
			<ReadListenProvider
				source={options.source}
				audio={options.audio}
				onActivity={options.onActivity}
			>
				{reader}
			</ReadListenProvider>
		),
		useBook: (open) => useReadListenModule(open, options),
	};
}

function useReadListenModule(
	open: OpenBook,
	{
		pairUuid,
		readyPairUuid,
		startFromText,
		stopAudio,
		enterMode,
		leaveMode,
		exitReadListen,
		playerBar,
	}: ReadListenModuleOptions,
): ReaderModuleParts {
	const { runtime, format, settings, theme } = open;
	const uuid = open.book.id;
	const active = Boolean(pairUuid);
	const seekFromTapRef = useRef<((event: MouseEvent) => boolean) | null>(null);
	const initialSession = pairUuid
		? loadReadListenReaderSession({ pairUuid })
		: undefined;
	const positionRef = useRef<ReaderPosition | undefined>(undefined);
	// Only the reader's own mode toggle may make text authoritative on entry.
	// Positions remembered for exit/restoration must never seek an audiobook.
	const entryCharacterRef = useRef<number | undefined>(undefined);
	const startFromTextRef = useRef(startFromText);
	const playheadRef = useRef<number | undefined>(
		initialSession?.positionPlayheadSeconds,
	);
	const loadedPairRef = useRef(pairUuid);
	if (pairUuid && pairUuid !== loadedPairRef.current) {
		loadedPairRef.current = pairUuid;
		const session = loadReadListenReaderSession({ pairUuid });
		positionRef.current = undefined;
		playheadRef.current = session?.positionPlayheadSeconds;
	}
	const previousUuidRef = useRef(uuid);
	if (uuid !== previousUuidRef.current) {
		previousUuidRef.current = uuid;
		positionRef.current = undefined;
		entryCharacterRef.current = undefined;
		playheadRef.current = undefined;
	}

	const rememberPosition = (position: ReaderPosition) => {
		positionRef.current = position;
		runtime.exploredRef.current = position.exploredCharCount;
		if (pairUuid && playheadRef.current !== undefined) {
			rememberReadListenReaderPosition({
				pairUuid,
				position,
				playheadSeconds: playheadRef.current,
			});
		}
	};

	const toggle = () => {
		if (pairUuid) {
			entryCharacterRef.current = undefined;
			void disableReadListenReader({
				getCurrentPosition: () => livePosition(runtime, positionRef.current),
				rememberPosition,
				leaveMode: async () => {
					await leaveMode();
				},
			});
			return;
		}
		if (!readyPairUuid) return;
		const position = livePosition(runtime, positionRef.current);
		if (position) {
			positionRef.current = position;
			entryCharacterRef.current = position.exploredCharCount;
		}
		void enterMode(readyPairUuid);
	};

	const exit = () => {
		entryCharacterRef.current = undefined;
		void disableReadListenReader({
			getCurrentPosition: () => livePosition(runtime, positionRef.current),
			rememberPosition,
			leaveMode: async () => {
				await exitReadListen();
			},
		});
	};

	const layer: ReaderModuleParts["layer"] = ({
		sections,
		lazyBook,
		domRevision,
	}) => {
		if (!pairUuid) {
			const remembered = positionRef.current;
			return remembered ? (
				<RestoreReadListenPosition
					key={remembered.modifiedAt}
					position={remembered}
					stop={() => stopAudio?.()}
					restore={(position) => {
						const readerApi = runtime.apiRef.current;
						if (!readerApi) return;
						runtime.exploredRef.current = position.exploredCharCount;
						readerApi.scrollToPosition(position);
					}}
				/>
			) : null;
		}
		if (lazyBook || !format || format === "pdf") return null;
		if (startFromTextRef.current) {
			startFromTextRef.current = false;
			entryCharacterRef.current = livePosition(runtime)?.exploredCharCount;
		}
		const entryCharacter = entryCharacterRef.current;
		return (
			<>
				<ReadListenRuntime
					key={`${pairUuid}:${entryCharacter ?? "audio"}`}
					pairUuid={pairUuid}
					ebookUuid={uuid}
					sourceFormat={format}
					readerApiRef={runtime.apiRef}
					readerSurfaceRef={runtime.surfaceRef}
					seekFromTapRef={seekFromTapRef}
					sections={sections}
					initialTextPosition={entryCharacter}
					readerDomRevision={domRevision}
					playheadRef={playheadRef}
					pauseAudioAfterLine={
						open.renderer === "text-focus" && settings.focusPauseAudioAfterLine
					}
					highlightMode={settings.readListenHighlightMode}
					theme={theme}
					onExitReadListen={exit}
				/>
				<PersistReadListenPositionOnExit
					key={`persist:${pairUuid}`}
					getCurrentPosition={() => livePosition(runtime, positionRef.current)}
					rememberPosition={rememberPosition}
				/>
			</>
		);
	};

	return {
		headerControl: format !== "pdf" && (active || readyPairUuid) && (
			<ReaderIconButton
				title={
					active
						? m["read_listen.disable_reader"]()
						: m["read_listen.enable_reader"]()
				}
				pressed={active}
				ariaLabel={m["read_listen.title"]()}
				onClick={toggle}
			>
				<ReadListenIcon
					aria-hidden="true"
					className="size-5"
					weight={active ? "bold" : "regular"}
				/>
			</ReaderIconButton>
		),
		settings: { layout: active && <ReadListenSettings {...open} /> },
		layer: (text) => (
			<>
				<FocusReader
					key={active ? "read-listen" : "reader"}
					surfaceRef={runtime.surfaceRef}
				/>
				{layer(text)}
			</>
		),
		bottomBar: playerBar,
		onTap: (event) => seekFromTapRef.current?.(event) ?? false,
		onExit: () => {
			entryCharacterRef.current = undefined;
		},
	};
}
