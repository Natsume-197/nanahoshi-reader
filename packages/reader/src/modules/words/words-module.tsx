import { Button } from "@nanahoshi/ui/components/button";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useOnUnmount } from "@nanahoshi/ui/hooks/use-on-unmount";
import { useWindowEvent } from "@nanahoshi/ui/hooks/use-window-event";
import { cn } from "@nanahoshi/ui/lib/utils";
import { BookOpenText, X } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import type { OpenBook, PageText, ReaderModule } from "../../reader-module";
import { readerSurface } from "../../ui/controls/reader-controls";
import type {
	DictionaryMessage,
	DictionarySetting,
	OwnDictionary,
	ReaderMessage,
	WordsOptions,
} from "./messages";
import { sentenceAtPoint, type TappedSentence } from "./sentence";
import {
	COLOR_STYLES,
	type ColorStyle,
	type Meaning,
	type Wanted,
	type WordColors,
	wordColors,
} from "./word-colors";
import { WordsSettings } from "./words-settings";
import "./words.css";

const HIGHLIGHT = "reader-word";
const OFF = "reader-words-off";
const COLORS = "reader-words-colors";
const HIDDEN = "reader-words-colors-hidden";
const STYLE = "reader-words-colors-style";
const FURIGANA = "reader-words-known-furigana";
const TOO_LONG = 10_000;

/** A tap on a Japanese word asks a dictionary about it. */
export function words(options: WordsOptions): ReaderModule {
	return { id: "words", useBook: (open) => useWords(open, options) };
}

function useWords(
	{ book, theme, format, renderer, reading, runtime, settings }: OpenBook,
	{ panel, name, icon }: WordsOptions,
) {
	/** Of the page to show, unless the dictionary draws itself. */
	const address = typeof panel === "string" ? panel : undefined;
	const own = useRef<ReturnType<OwnDictionary>>(undefined);
	const [on, setOn] = useState(() => localStorage.getItem(OFF) === null);
	/** Whoever reads decides it, the first time that the dictionary offers it. */
	const [colored, setColored] = useState(() => localStorage.getItem(COLORS));
	const [offered, setOffered] = useState(false);
	/** What to do before there can be any, in the words of the dictionary. */
	const [need, setNeed] = useState<string>();
	const [meanings, setMeanings] = useState<Meaning[]>([]);
	const [hidden, setHidden] = useState(readHidden);
	const [style, setStyle] = useState(readStyle);
	/** The one over the words they know. */
	const [furigana, setFurigana] = useState(() =>
		localStorage.getItem(FURIGANA),
	);
	const hides = furigana === "off";
	/** Whether the dictionary says which ones they are. */
	const [saysKnown, setSaysKnown] = useState(false);
	const [ownSettings, setOwnSettings] = useState<DictionarySetting[]>([]);
	// Loaded with the first word, and kept for the next ones. Colours need it
	// from the beginning, and only then is it known whether there are any.
	const [tapped, setTapped] = useState(false);
	const loaded = tapped || colored !== "off" || hides;
	const [attempt, setAttempt] = useState(0);
	const [failed, setFailed] = useState(false);
	const [place, setPlace] = useState<string>();
	const frame = useRef<HTMLIFrameElement>(null);
	const ready = useRef(!address);
	const questions = useRef(0);
	const asked = useRef<{ id: number; sentence: TappedSentence }>(undefined);
	const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
	const origin = new URL(address ?? "", window.location.href).origin;
	const page = useRef("");
	page.current = theme.backgroundColor;

	const tell = (message: ReaderMessage) => {
		own.current?.hear({ ...message, background: page.current });
		const around = frame.current?.parentElement;
		const background = around && getComputedStyle(around).backgroundColor;
		frame.current?.contentWindow?.postMessage(
			{ ...message, background },
			origin,
		);
	};
	const [colors] = useState(() => wordColors(`${origin} ${book.id}`, tell));
	const wanted: Wanted = {
		colors: colored === "on",
		hidden,
		style,
		// With the reader's own way of hiding it, a tap has to show it.
		furigana: hides && !settings.hideFurigana,
	};
	const ask = () => {
		if (!asked.current || !ready.current) return;
		const { id, sentence } = asked.current;
		const { text, offset, range } = sentence;
		tell({
			type: "reader:sentence",
			id,
			sentence: text,
			offset,
			// It cannot go to another page.
			...(!address && { range }),
		});
	};
	const chooseColors = (next: boolean) => {
		localStorage.setItem(COLORS, next ? "on" : "off");
		setColored(next ? "on" : "off");
		colors.want({ ...wanted, colors: next });
		if (!next && !hides) leave();
	};
	const showColor = (id: string, isShown: boolean) => {
		const next = hidden.filter((one) => one !== id);
		if (!isShown) next.push(id);
		localStorage.setItem(HIDDEN, JSON.stringify(next));
		setHidden(next);
		colors.want({ ...wanted, hidden: next });
	};
	const chooseStyle = (next: ColorStyle) => {
		localStorage.setItem(STYLE, next);
		setStyle(next);
		colors.want({ ...wanted, style: next });
	};
	const hideFurigana = (next: boolean) => {
		localStorage.setItem(FURIGANA, next ? "off" : "on");
		setFurigana(next ? "off" : "on");
		colors.want({ ...wanted, furigana: next });
		if (!next && colored === "off") leave();
	};
	/** The page is taken away, and says it all again when it is loaded again. */
	const leave = () => {
		if (!address || tapped) return;
		setOffered(false);
		setOwnSettings([]);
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
		tell({ type: "reader:close" });
		// One that did not load is loaded again, for the next word.
		if (failed) {
			setFailed(false);
			setAttempt(attempt + 1);
		}
	};
	useOnUnmount(() => {
		clearTimeout(waiting.current);
		mark();
	});
	useWindowEvent("keydown", (event) => {
		if (event.key === "Escape") close();
	});
	/** A card on the page may close as soon as it is pressed beside it. */
	const openWhenPressed = useRef(false);
	useWindowEvent(
		"pointerdown",
		() => {
			openWhenPressed.current = asked.current !== undefined;
		},
		{ capture: true },
	);

	const hear = (message: DictionaryMessage) => {
		if (message?.type === "reader:ready") {
			ready.current = true;
			clearTimeout(waiting.current);
			setFailed(false);
			ask();
		} else if (message?.type === "reader:close") close();
		else if (message?.type === "reader:word") {
			const { id, start, end } = message;
			if (id !== asked.current?.id) return;
			if (Number.isInteger(start) && Number.isInteger(end) && start < end)
				mark(asked.current?.sentence.range(start, end));
		} else if (message?.type === "reader:colors") {
			setOffered(true);
			setNeed(undefined);
			setSaysKnown(message.known === true);
			colors.again();
		} else if (message?.type === "reader:colors-need") {
			if (typeof message.text !== "string") return;
			setOffered(false);
			setNeed(message.text);
		} else if (message?.type === "reader:words")
			colors.words(message.id, message.words, message.readings);
		else if (message?.type === "reader:settings")
			setOwnSettings(settingsFrom(message.settings));
		else if (message?.type === "reader:marks") {
			const next = colors.marks(message.marks, message.known);
			// It comes often, with other words but the same colours.
			if (next && JSON.stringify(next) !== JSON.stringify(meanings))
				setMeanings(next);
		}
	};
	useWindowEvent("message", ({ source, origin: from, data }) => {
		if (from === origin && source && source === frame.current?.contentWindow)
			hear(data);
	});
	const hearNow = useRef(hear);
	hearNow.current = hear;
	useMountEffect(() => {
		if (typeof panel === "string") return;
		own.current = panel((message) => hearNow.current(message));
		return () => {
			own.current?.remove?.();
			own.current = undefined;
		};
	});

	if (format === "pdf") return {};
	const rows = (
		<WordsSettings
			theme={theme}
			on={on}
			onToggle={(next) => {
				if (next) localStorage.removeItem(OFF);
				else localStorage.setItem(OFF, "1");
				setOn(next);
				close();
			}}
			need={
				need ? (
					<button
						type="button"
						onClick={() => tell({ type: "reader:colors-need" })}
						className="cursor-pointer rounded-sm text-left text-sm underline underline-offset-4 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2"
					>
						{need}
					</button>
				) : undefined
			}
			colors={
				!need && (offered || colored)
					? {
							on: colored === "on",
							onToggle: chooseColors,
							style,
							onStyle: chooseStyle,
							meanings,
							hidden,
							onColor: showColor,
						}
					: undefined
			}
			furigana={
				!need && (saysKnown || furigana) && !settings.hideFurigana
					? { on: hides, onToggle: hideFurigana }
					: undefined
			}
			own={ownSettings}
			onOwn={(id, value) => tell({ type: "reader:setting", id, value })}
		/>
	);
	return {
		// Pictures have no words.
		settings:
			renderer === "visual"
				? undefined
				: {
						own: {
							name: name ?? m["words.panel"](),
							icon: icon ? (
								<img src={icon} alt="" className="size-full rounded-sm" />
							) : (
								<BookOpenText className="size-full opacity-75" />
							),
							rows,
						},
					},
		onPosition: close,
		onTap(event: MouseEvent) {
			const { clientX: x, clientY: y } = event;
			const sentence = on ? sentenceAtPoint(x, y) : undefined;
			if (!sentence) {
				// Beside the words, the first tap only closes the panel.
				close();
				return openWhenPressed.current;
			}
			asked.current = { id: ++questions.current, sentence };
			// Whole or not at all: the letter first and then its word is a flicker.
			const word = colors.wordAt(sentence.text, sentence.offset);
			mark(word && sentence.range(...word));
			setPlace(awayFrom(x, y));
			if (address && !loaded) ready.current = false;
			setTapped(true);
			clearTimeout(waiting.current);
			if (!ready.current)
				waiting.current = setTimeout(() => setFailed(true), TOO_LONG);
			ask();
			return true;
		},
		layer: (text: PageText) => (
			<>
				{offered && (wanted.colors || wanted.furigana) && (
					<Colors
						key={`${text.domRevision} ${theme.backgroundColor} ${settings.hideFurigana}`}
						colors={colors}
						surface={runtime.surfaceRef.current}
						text={text}
						wanted={wanted}
					/>
				)}
				{offered && !colored && reading && !place && (
					<section
						aria-label={m["words.colors"]()}
						style={readerSurface(theme)}
						className="fixed inset-x-4 bottom-[calc(var(--reader-player-reserve-current,0px)+1rem)] z-20 mx-auto flex max-w-md flex-col gap-3 rounded-xl border border-border bg-popover p-4 text-popover-foreground text-sm shadow-xl"
					>
						<p>{m["words.colors_ask"]()}</p>
						<div className="flex justify-end gap-2">
							<Button variant="ghost" onClick={() => chooseColors(false)}>
								{m["words.colors_no"]()}
							</Button>
							<Button onClick={() => chooseColors(true)}>
								{m["words.colors_yes"]()}
							</Button>
						</div>
					</section>
				)}
				{address && loaded && (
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
							key={attempt}
							ref={frame}
							src={address}
							title={m["words.panel"]()}
							allow="autoplay; clipboard-write"
							className={cn("min-h-0 flex-1 border-0", failed && "hidden")}
						/>
					</section>
				)}
			</>
		),
	};
}

function readHidden(): string[] {
	try {
		const kept = JSON.parse(localStorage.getItem(HIDDEN) ?? "[]");
		return Array.isArray(kept) ? kept : [];
	} catch {
		return [];
	}
}

const readStyle = () =>
	COLOR_STYLES.find((style) => style === localStorage.getItem(STYLE)) ??
	"background";

/** What a page of somebody else's says is not always what it should be. */
function settingsFrom(given: unknown): DictionarySetting[] {
	if (!Array.isArray(given)) return [];
	return given.filter(
		(one) =>
			typeof one?.id === "string" &&
			typeof one.name === "string" &&
			["string", "boolean"].includes(typeof one.value) &&
			(one.choices === undefined ||
				(Array.isArray(one.choices) &&
					one.choices.every(
						(choice: unknown) =>
							typeof (choice as { value: unknown })?.value === "string" &&
							typeof (choice as { name: unknown }).name === "string",
					))),
	);
}

/** Paints while it is there, over the text that the reader has then. */
function Colors({
	colors,
	surface,
	text,
	wanted,
}: {
	colors: WordColors;
	surface: HTMLElement | null;
	text: PageText;
	wanted: Wanted;
}) {
	useMountEffect(() =>
		surface ? colors.show(surface, text, wanted) : undefined,
	);
	return null;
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
