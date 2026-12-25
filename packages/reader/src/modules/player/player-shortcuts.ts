export type PlayerShortcut =
	| "toggle-play"
	| "seek-back"
	| "seek-forward"
	| "prev-chapter"
	| "next-chapter"
	| "volume-up"
	| "volume-down"
	| "toggle-mute"
	| "toggle-expanded"
	| "collapse";

export interface ShortcutEvent {
	key: string;
	defaultPrevented?: boolean;
	shiftKey?: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
	altKey?: boolean;
	target?: {
		tagName?: string;
		isContentEditable?: boolean;
		closest?: (selector: string) => unknown;
	} | null;
}

const INTERACTIVE_TAGS = new Set([
	"INPUT",
	"TEXTAREA",
	"SELECT",
	"BUTTON",
	"A",
	"SUMMARY",
]);

const INTERACTIVE_ROLES =
	'[role="button"], [role="link"], [role="slider"], [role="switch"], [role="checkbox"], [role="tab"], [role="menu"], [role="menuitem"], [role="dialog"], [role="listbox"], [role="textbox"]';

/** The whole-screen player is a dialog too, but the keys in it are ours. */
const isAnother = (layer: unknown) =>
	Boolean(
		layer && !(layer as Element).classList?.contains("expanded-player-sheet"),
	);

/** Space activates a focused button, arrows move a slider: those win over us. */
function isOwnedElsewhere(target: ShortcutEvent["target"]): boolean {
	if (!target) return false;
	if (target.isContentEditable) return true;
	if (target.tagName && INTERACTIVE_TAGS.has(target.tagName.toUpperCase()))
		return true;
	return isAnother(target.closest?.(INTERACTIVE_ROLES));
}

const TEXT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const LAYERS = '[role="dialog"], [role="menu"], [role="listbox"]';

/** Escape means nothing to a button, but it closes what is open over the player. */
function closesSomethingElse(target: ShortcutEvent["target"]): boolean {
	if (!target) return false;
	if (target.isContentEditable) return true;
	if (target.tagName && TEXT_TAGS.has(target.tagName.toUpperCase()))
		return true;
	return isAnother(target.closest?.(LAYERS));
}

export function resolvePlayerShortcut(
	event: ShortcutEvent,
	options: { isExpanded: boolean },
): PlayerShortcut | null {
	if (event.defaultPrevented) return null;
	if (event.ctrlKey || event.metaKey || event.altKey) return null;
	if (event.key === "Escape")
		return options.isExpanded && !closesSomethingElse(event.target)
			? "collapse"
			: null;
	if (isOwnedElsewhere(event.target)) return null;

	switch (event.key) {
		case " ":
		case "Spacebar":
		case "k":
		case "K":
			return "toggle-play";
		case "ArrowLeft":
			return event.shiftKey ? "prev-chapter" : "seek-back";
		case "ArrowRight":
			return event.shiftKey ? "next-chapter" : "seek-forward";
		case "ArrowUp":
			return "volume-up";
		case "ArrowDown":
			return "volume-down";
		case "m":
		case "M":
			return "toggle-mute";
		case "f":
		case "F":
			return "toggle-expanded";
		default:
			return null;
	}
}

export const VOLUME_STEP = 0.05;
