import type { OwnDictionary } from "@nanahoshi/reader/modules/words";

declare global {
	interface Window {
		/** The sentences that the card was asked for, to colour them. */
		sentences?: string[][];
	}
}

const KEYS: Record<string, number> = { 雨: 1, 傘: 2, 駅: 3 };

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
	tell({ type: "reader:colors" });
	return {
		hear(message) {
			if (message.type === "reader:close") box.remove();
			else if (message.type === "reader:sentence") {
				const { id, sentence, offset, range, background } = message;
				tell({ type: "reader:word", id, start: offset, end: offset + 1 });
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
				const words = sentences.map((text) =>
					[...text.matchAll(/[雨傘駅]/gu)].flatMap(({ index, 0: word }) => [
						index,
						index + 1,
						KEYS[word] as number,
					]),
				);
				tell({ type: "reader:words", id, words });
			} else
				tell({
					type: "reader:marks",
					marks: [
						{ color: "#5eead4", keys: [1, 2], name: "New", id: "new" },
						{ color: "#f87171", keys: [3], name: "Learning", id: "learning" },
					],
				});
		},
		remove() {
			box.remove();
			document.removeEventListener("pointerdown", press);
		},
	};
};
