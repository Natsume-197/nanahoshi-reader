import { CaretLeft } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { type Go, SHELF } from "./address";
import { text } from "./messages";
import { PageLink } from "./page-link";

/** A page opened from the shelf, with the way back to it. */
export function InnerPage({ go, children }: { go: Go; children: ReactNode }) {
	return (
		<main className="mx-auto min-h-[var(--app-height,100dvh)] w-full max-w-[var(--app-width,72rem)] grow px-[max(1.25rem,var(--safe-area-left))] pt-[max(1.5rem,var(--safe-area-top))] pb-[max(2.5rem,var(--safe-area-bottom))] font-reader-sans sm:px-8 sm:pt-10">
			<PageLink
				href={SHELF}
				go={go}
				className="-ms-2 mb-3 inline-flex h-10 items-center gap-1 rounded-lg ps-1.5 pe-3 text-muted-foreground text-sm hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
			>
				<CaretLeft aria-hidden="true" className="size-4" />
				{text.library}
			</PageLink>
			{children}
		</main>
	);
}
