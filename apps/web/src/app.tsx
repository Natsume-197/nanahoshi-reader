import { ChartBar } from "@phosphor-icons/react";
import { Library } from "@reader/reader/modules/library";
import { useMountEffect } from "@reader/ui/hooks/use-mount-effect";
import { lazy, Suspense } from "react";
import {
	bookAddress,
	listeningAddress,
	SHELF,
	STATISTICS,
	useAddress,
} from "./address";
import { InstallNotice } from "./install-notice";
import { text } from "./messages";
import { PageLink } from "./page-link";
import { place } from "./place";

const loadReader = () => import("./reading");
const Reading = lazy(loadReader);
const Statistics = lazy(() => import("./statistics"));

// The shelf opens without them: they come with the reader, or for a copy.
const loadSessions = async () => (await import("./sessions")).readingSessions;
const copyParts = [
	{
		name: "sessions",
		copy: async () => (await loadSessions()).copy(),
		restore: async (copy: string) => (await loadSessions()).restore(copy),
	},
];

export function App() {
	const { address, go, replace } = useAddress();

	// Fetched once the shelf is up, so the first book opens at once.
	useMountEffect(() => void loadReader().catch(() => {}));

	if (address.statistics !== null)
		return (
			<Suspense>
				<title>{text.statistics}</title>
				<Statistics view={address.statistics} go={go} replace={replace} />
			</Suspense>
		);
	return (
		<>
			{!address.book && <title>Reader</title>}
			<Library
				place={place}
				openId={address.book}
				onOpen={(id) => (address.book ? replace : go)(bookAddress(id))}
				onMissing={() => go(SHELF)}
				notice={<InstallNotice />}
				actions={
					<PageLink
						href={STATISTICS}
						go={go}
						aria-label={text.statistics}
						title={text.statistics}
						className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-card hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
					>
						<ChartBar aria-hidden="true" className="size-4.5" />
					</PageLink>
				}
				copyParts={copyParts}
			>
				{(book, { onError }) => (
					<>
						<title>{book.title}</title>
						<Suspense>
							<Reading
								// Audio that arrives while it is open opens it again.
								key={`${book.id} ${book.audio?.addedAt} ${book.audio?.syncedText}`}
								book={book}
								place={place}
								listening={address.listening}
								onListening={(listening) =>
									replace((listening ? listeningAddress : bookAddress)(book.id))
								}
								go={go}
								onError={onError}
							/>
						</Suspense>
					</>
				)}
			</Library>
		</>
	);
}
