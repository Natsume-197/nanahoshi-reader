import {
	type ContentClickConfig,
	handleReaderContentClick,
} from "./reader-content-click";

/**
 * The one place that decides whose a tap on the text is: first the book's own
 * links and furigana, then the modules, and last what the reading mode does
 * with it (the menu, the next sentence). Only one of them gets it.
 */
export function routeReaderTap(
	event: MouseEvent,
	{
		furigana,
		navigateToSection,
		onTextTap,
		action,
	}: {
		furigana: ContentClickConfig;
		navigateToSection: (reference: string) => void;
		onTextTap: ((event: MouseEvent) => boolean) | undefined;
		action: () => void;
	},
) {
	if (handleReaderContentClick(event, furigana, navigateToSection)) return;
	// Letting go of a selection is not a tap.
	const selecting = !(document.getSelection()?.isCollapsed ?? true);
	if (!selecting && onTextTap?.(event)) return;
	action();
}
