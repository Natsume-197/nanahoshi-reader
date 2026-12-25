import { CaretLeft } from "@phosphor-icons/react";
import { SessionsProvider, StatsPage } from "@reader/reader/modules/statistics";
import { useState } from "react";
import { type Go, SHELF } from "./address";
import { text } from "./messages";
import { PageLink } from "./page-link";
import { sessionOptions } from "./sessions";

export default function Statistics({ go }: { go: Go }) {
	const [options] = useState(() => sessionOptions(go));
	return (
		<main className="mx-auto min-h-dvh max-w-6xl px-[max(1.25rem,var(--safe-area-left))] pt-[max(1.5rem,var(--safe-area-top))] pb-[max(2.5rem,var(--safe-area-bottom))] font-reader-sans sm:px-8 sm:pt-10">
			<PageLink
				href={SHELF}
				go={go}
				className="-ms-2 mb-3 inline-flex h-10 items-center gap-1 rounded-lg ps-1.5 pe-3 text-muted-foreground text-sm hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
			>
				<CaretLeft aria-hidden="true" className="size-4" />
				{text.library}
			</PageLink>
			<SessionsProvider {...options}>
				{/* Nothing to listen to yet. */}
				<StatsPage view="reading" />
			</SessionsProvider>
		</main>
	);
}
