import type { AnchorHTMLAttributes } from "react";
import type { Go } from "./address";

/** A real link, so it can be opened in another tab; a plain click stays here. */
export function PageLink({
	href,
	go,
	...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; go: Go }) {
	return (
		<a
			href={href}
			onClick={(event) => {
				if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
					return;
				event.preventDefault();
				go(href);
			}}
			{...props}
		/>
	);
}
