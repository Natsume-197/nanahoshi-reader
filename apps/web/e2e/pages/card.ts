import type {
	DictionarySetting,
	OwnDictionary,
} from "@nanahoshi/reader/modules/words";

declare global {
	interface Window {
		/** The sentences that the card was asked for, to colour them. */
		sentences?: string[][];
	}
}

/** Its key, and how it is usually read. */
const WORDS: Record<string, [number, string]> = {
	雨: [1, "あめ"],
	傘: [2, "かさ"],
	駅: [3, "えき"],
	彼: [4, "かれ"],
	家: [5, "いえ"],
};

/**
 * The dictionary of an app, that draws its card on the page and next to the
 * word. Like most, it closes as soon as something else is pressed.
 */
export const card: OwnDictionary = (tell) => {
	const box = document.createElement("div");
	box.role = "dialog";
	box.ariaLabel = "Card";
	box.style.cssText =
		"position:fixed;z-index:50;width:160px;height:90px;overflow:hidden;background:#234;color:#fff";
	const press = ({ target }: Event) => {
		if (!box.isConnected || box.contains(target as Node)) return;
		box.remove();
		tell({ type: "reader:close" });
	};
	document.addEventListener("pointerdown", press);
	window.sentences = [];
	let settings: DictionarySetting[] = [
		{ id: "sound", name: "Say it aloud", about: "word", value: false },
		{
			id: "deck",
			name: "Save it in",
			about: "word",
			value: "2",
			choices: ["1", "2", "3", "4"].map((value) => ({
				value,
				name: `Deck ${value}`,
			})),
		},
		{
			id: "common",
			name: "Only common words",
			about: "colors",
			value: "all",
			choices: [
				{ value: "all", name: "No" },
				{ value: "few", name: "5,000" },
			],
		},
	];
	const paint = () => {
		const isAll = settings.some(({ value }) => value === "all");
		const New = { color: "#5eead4", name: "New", id: "new" };
		const Learning = { color: "#f87171", name: "Learning", id: "learning" };
		tell({
			type: "reader:marks",
			marks: [
				{ ...New, keys: isAll ? [1, 2] : [1] },
				{ ...Learning, keys: [3] },
			],
			known: [4, 5],
		});
	};
	const isStranger =
		new URLSearchParams(location.search).get("card") === "stranger";
	if (isStranger)
		tell({ type: "reader:colors-need", text: "Sign in to colour them" });
	else tell({ type: "reader:colors", known: true });
	tell({ type: "reader:settings", settings });
	return {
		hear(message) {
			if (message.type === "reader:close") box.remove();
			else if (message.type === "reader:colors-need")
				tell({ type: "reader:colors", known: true });
			else if (message.type === "reader:setting") {
				const { id, value } = message;
				settings = settings.map((setting) =>
					setting.id === id ? { ...setting, value } : setting,
				);
				tell({ type: "reader:settings", settings });
				paint();
			} else if (message.type === "reader:sentence") {
				const { id, sentence, offset, range, background } = message;
				// The word is two letters long, and may take its time.
				const isSlow =
					new URLSearchParams(location.search).get("card") === "slow";
				const answer = () =>
					tell({
						type: "reader:word",
						id,
						start: offset,
						end: offset + (isSlow ? 2 : 1),
					});
				if (isSlow) setTimeout(answer, 400);
				else answer();
				const word = range?.(offset, offset + 1)?.getBoundingClientRect();
				if (!word) return;
				box.textContent = `${sentence}|${sentence[offset]}`;
				box.dataset.background = background;
				const below = word.bottom + 98 < window.innerHeight;
				box.style.top = `${below ? word.bottom + 8 : word.top - 98}px`;
				box.style.left = `${Math.min(word.left, window.innerWidth - 168)}px`;
				document.body.append(box);
			} else if (message.type === "reader:text") {
				const { id, sentences } = message;
				window.sentences?.push(sentences);
				const found = sentences.map((text) =>
					[...text.matchAll(/[雨傘駅彼家]/gu)].map(
						({ index, 0: word }) =>
							[index, ...(WORDS[word] as [number, string])] as const,
					),
				);
				tell({
					type: "reader:words",
					id,
					words: found.map((words) =>
						words.flatMap(([start, key]) => [start, start + 1, key]),
					),
					readings: found.map((words) => words.map(([, , reading]) => reading)),
				});
			} else paint();
		},
		remove() {
			box.remove();
			document.removeEventListener("pointerdown", press);
		},
	};
};
