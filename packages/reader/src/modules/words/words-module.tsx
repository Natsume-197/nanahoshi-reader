import { useOnUnmount } from "@nanahoshi/ui/hooks/use-on-unmount";
import { useWindowEvent } from "@nanahoshi/ui/hooks/use-window-event";
import { cn } from "@nanahoshi/ui/lib/utils";
import { X } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import type { OpenBook, ReaderModule } from "../../reader-module";
import {
	QuickSettingsRow,
	readerSurface,
	Toggle,
} from "../../ui/controls/reader-controls";
import { sentenceAtPoint, type TappedSentence } from "./sentence";
import "./words.css";

export interface WordsOptions {
	/**
	 * The page of a dictionary, shown in a panel. It says `reader:ready` to its
	 * parent, and gets `reader:sentence` with every tapped word: `id`,
	 * `sentence`, the `offset` of the tap and the `background` colour of the panel,
	 * so that the page can look like the book. It may answer `reader:word` with
	 * that `id` and where the word starts and ends, and ask for `reader:close`.
	 */
	panel: string;
}

const HIGHLIGHT = "reader-word";
const OFF = "reader-words-off";
const TOO_LONG = 10_000;

/** A tap on a Japanese word opens the page of a dictionary about it. */
export function words({ panel }: WordsOptions): ReaderModule {
	return { id: "words", useBook: (open) => useWords(open, panel) };
}

function useWords({ theme, format }: OpenBook, panel: string) {
	const [on, setOn] = useState(() => localStorage.getItem(OFF) === null);
	// Loaded with the first word, and kept for the next ones.
	const [loaded, setLoaded] = useState(false);
	const [failed, setFailed] = useState(false);
	const [place, setPlace] = useState<string>();
	const frame = useRef<HTMLIFrameElement>(null);
	const ready = useRef(false);
	const asked = useRef<{ id: number; sentence: TappedSentence }>(undefined);
	const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
	const origin = new URL(panel, window.location.href).origin;

	const ask = () => {
		if (!asked.current || !ready.current) return;
		const { id, sentence } = asked.current;
		const around = frame.current?.parentElement;
		frame.current?.contentWindow?.postMessage(
			{
				type: "reader:sentence",
				id,
				sentence: sentence.text,
				offset: sentence.offset,
				background: around && getComputedStyle(around).backgroundColor,
			},
			origin,
		);
	};
	const mark = (range?: Range) => {
		if (!("highlights" in CSS)) return;
		if (range) CSS.highlights.set(HIGHLIGHT, new Highlight(range));
		else CSS.highlights.delete(HIGHLIGHT);
	};
	const close = () => {
		if (!asked.current) return;
		asked.current = undefined;
		clearTimeout(waiting.current);
		mark();
		setPlace(undefined);
		// One that did not load is asked for again with the next word.
		if (!ready.current) setLoaded(false);
	};
	useOnUnmount(() => {
		clearTimeout(waiting.current);
		mark();
	});
	useWindowEvent("keydown", (event) => {
		if (event.key === "Escape") close();
	});
	useWindowEvent("message", ({ source, origin: from, data }) => {
		if (from !== origin || source !== frame.current?.contentWindow) return;
		if (data?.type === "reader:ready") {
			ready.current = true;
			clearTimeout(waiting.current);
			setFailed(false);
			ask();
		} else if (data?.type === "reader:close") close();
		else if (data?.type === "reader:word" && data.id === asked.current?.id) {
			const { start, end } = data;
			if (Number.isInteger(start) && Number.isInteger(end) && start < end)
				mark(asked.current?.sentence.range(start, end));
		}
	});

	if (format === "pdf") return {};
	return {
		settings: {
			layout: (
				<QuickSettingsRow label={m["words.setting"]()}>
					<Toggle
						theme={theme}
						ariaLabel={m["words.setting"]()}
						value={on}
						onChange={(next) => {
							if (next) localStorage.removeItem(OFF);
							else localStorage.setItem(OFF, "1");
							setOn(next);
							close();
						}}
					/>
				</QuickSettingsRow>
			),
		},
		onPosition: close,
		onTap(event: MouseEvent) {
			const { clientX: x, clientY: y } = event;
			const sentence = on ? sentenceAtPoint(x, y) : undefined;
			if (!sentence) {
				// Beside the words, the first tap only closes the panel.
				const wasOpen = asked.current !== undefined;
				close();
				return wasOpen;
			}
			asked.current = { id: (asked.current?.id ?? 0) + 1, sentence };
			mark(sentence.range(sentence.offset, sentence.offset + 1));
			setPlace(awayFrom(x, y));
			if (!loaded) {
				ready.current = false;
				setFailed(false);
				setLoaded(true);
				waiting.current = setTimeout(() => setFailed(true), TOO_LONG);
			}
			ask();
			return true;
		},
		layer: () =>
			loaded && (
				<section
					aria-label={m["words.panel"]()}
					style={readerSurface(theme)}
					className={cn(
						"fixed z-40 flex flex-col overflow-hidden border border-border bg-popover text-popover-foreground shadow-xl",
						"inset-x-0 h-[56dvh] sm:inset-x-auto sm:h-[min(34rem,calc(100dvh-7rem))] sm:w-[32rem] sm:rounded-xl",
						place ?? "invisible",
					)}
				>
					<button
						type="button"
						aria-label={m["common.close"]()}
						title={m["common.close"]()}
						onClick={close}
						className="grid h-9 w-11 shrink-0 cursor-pointer place-items-center self-end text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2"
					>
						<X aria-hidden="true" className="size-4" />
					</button>
					{failed && (
						<p role="alert" className="px-5 text-sm">
							{m["words.unavailable"]()}
						</p>
					)}
					<iframe
						ref={frame}
						src={panel}
						title={m["words.panel"]()}
						allow="autoplay; clipboard-write"
						className={cn("min-h-0 flex-1 border-0", failed && "hidden")}
					/>
				</section>
			),
	};
}

/** The half of the screen where the word is not: over or under it on a phone. */
function awayFrom(x: number, y: number) {
	return cn(
		y > window.innerHeight / 2
			? "top-0 rounded-b-xl sm:top-14 sm:bottom-auto"
			: "bottom-0 rounded-t-xl sm:top-14 sm:bottom-auto",
		x > window.innerWidth / 2 ? "sm:left-4" : "sm:right-4",
	);
}
