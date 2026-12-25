import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { useSessions } from "./sessions-context";

/**
 * A link to one of the app's pages. A real anchor, so the web keeps new-tab
 * clicks; a plain click is handed to the app, which navigates its own way.
 */
export function AppLink({
	href,
	onClick,
	...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
	const { openLink } = useSessions();
	const open = (event: MouseEvent<HTMLAnchorElement>) => {
		onClick?.(event);
		if (
			!openLink ||
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;
		event.preventDefault();
		openLink(href);
	};
	return <a href={href} onClick={open} {...props} />;
}
