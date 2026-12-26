import { goneThrough, Library } from "@nanahoshi/reader/modules/library";
import {
	useShelfSync,
	useSyncState,
} from "@nanahoshi/reader/modules/sync/shelf";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { ChartBar } from "@phosphor-icons/react";
import { type ComponentProps, lazy, Suspense, useRef } from "react";
import {
	bookAddress,
	type Go,
	LICENSES,
	listeningAddress,
	SHELF,
	STATISTICS,
	useAddress,
} from "./address";
import { InstallNotice } from "./install-notice";
import { text } from "./messages";
import { PageLink } from "./page-link";
import { place } from "./place";
import { SOURCE } from "./source";
import { sync } from "./sync";

const loadReader = () => import("./reading");
const Reading = lazy(loadReader);
const Statistics = lazy(() => import("./statistics"));
const Licenses = lazy(() => import("./licenses"));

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
	/** The book whose audio has to go to where its text is. */
	const fromText = useRef<string>(undefined);
	const readListen = (id: string) => {
		fromText.current = address.listening ? undefined : id;
		sync.cancel(id);
		(address.book ? replace : go)(listeningAddress(id));
	};
	const { audioTools, dialog } = useShelfSync(sync, readListen);

	// Fetched once the shelf is up, so the first book opens at once.
	useMountEffect(() => void loadReader().catch(() => {}));

	if (address.statistics !== null)
		return (
			<Suspense>
				<title>{text.statistics}</title>
				<Statistics view={address.statistics} go={go} replace={replace} />
			</Suspense>
		);
	if (address.licenses)
		return (
			<Suspense>
				<title>{text.licenses}</title>
				<Licenses go={go} />
			</Suspense>
		);
	return (
		<>
			{!address.book && <title>Reader</title>}
			<Library
				place={place}
				openId={address.book}
				onOpen={(id) => {
					fromText.current = undefined;
					// Its text already follows: there is nothing more to say.
					if (sync.state(id)?.status === "done") sync.cancel(id);
					(address.book ? replace : go)(bookAddress(id));
				}}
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
				footer={<Footer go={go} />}
				copyParts={copyParts}
				audioTools={audioTools}
			>
				{(book, { onError }) => (
					<>
						<title>{book.title}</title>
						<Suspense>
							<OpenBook
								book={book}
								place={place}
								listening={address.listening}
								onListening={(listening) =>
									replace((listening ? listeningAddress : bookAddress)(book.id))
								}
								startFromText={
									fromText.current === book.id &&
									goneThrough(book)?.medium !== "listening"
								}
								onReadListen={() => readListen(book.id)}
								go={go}
								onError={onError}
							/>
						</Suspense>
					</>
				)}
			</Library>
			{dialog}
		</>
	);
}

/** The AGPL asks for both to be at hand of whoever uses the web. */
function Footer({ go }: { go: Go }) {
	const link =
		"-my-2 py-2 underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring";
	return (
		<footer className="flex justify-center gap-6 text-muted-foreground text-xs">
			<a href={SOURCE} target="_blank" rel="noreferrer" className={link}>
				{text.sourceCode}
			</a>
			<PageLink href={LICENSES} go={go} className={link}>
				{text.licenses}
			</PageLink>
		</footer>
	);
}

/** Audio that arrives while a book is open opens it again. */
function OpenBook(props: ComponentProps<typeof Reading>) {
	const { id, audio } = props.book;
	// Nobody waits for a text that was made while reading: it asks first.
	const asks = useSyncState(sync, id);
	return (
		<Reading
			key={`${id} ${audio?.addedAt} ${asks ? undefined : audio?.syncedText}`}
			{...props}
		/>
	);
}
