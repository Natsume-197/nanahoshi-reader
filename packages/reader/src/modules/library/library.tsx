import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useWindowEvent } from "@nanahoshi/ui/hooks/use-window-event";
import { CircleNotch, X } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useRef, useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import { SharedQueryClient } from "../shared-query-client";
import { type Adding, addFiles } from "./add-files";
import type { AudioTools } from "./audio-tools";
import { ChooseBook } from "./choose-book";
import type { CopyPart, LibraryBook, LibraryPlace } from "./place";
import { Shelf, type ShelfView } from "./shelf";
import { loadSort, saveSort } from "./sort-books";

export interface LibraryProps {
	place: LibraryPlace;
	/** The book to show; without one, the shelf. */
	openId: string | null;
	onOpen: (id: string) => void;
	/** The book to show is not in the place, or it was just removed. */
	onMissing: () => void;
	/** The open book. */
	children: (
		book: LibraryBook,
		tools: { onError: (message: string) => void },
	) => ReactNode;
	/** What the app has to say, above the books. */
	notice?: ReactNode;
	/** The app's own buttons, next to the one that adds books. */
	actions?: ReactNode;
	/** The last thing on the page, with books or without them. */
	footer?: ReactNode;
	/** What else goes in the copies, such as the reading sessions. */
	copyParts?: CopyPart[];
	audioTools?: AudioTools;
}

const BOOKS = ["reader-library", "books"];

/** The shelf, and the book taken from it. Files can be dropped on either. */
export function Library(props: LibraryProps) {
	return (
		<SharedQueryClient>
			<LibraryScreen {...props} />
		</SharedQueryClient>
	);
}

function LibraryScreen({
	place,
	openId,
	onOpen,
	onMissing,
	children,
	notice,
	actions,
	footer,
	copyParts,
	audioTools,
}: LibraryProps) {
	const queries = useQueryClient();
	const [adding, setAdding] = useState<Adding>();
	const [problems, setProblems] = useState<string[]>([]);
	const [dragging, setDragging] = useState(false);
	const [asking, setAsking] = useState<{
		files: File[];
		answer: (book?: LibraryBook) => void;
	}>();
	const [view, setView] = useState<ShelfView>(() => ({
		query: "",
		sort: loadSort(),
	}));
	const { data: books, isFetching } = useQuery({
		queryKey: BOOKS,
		queryFn: () => place.list(),
		// The books of this device are there without a connection.
		networkMode: "always",
	});
	const refresh = () => queries.invalidateQueries({ queryKey: BOOKS });
	useMountEffect(() => place.watch?.(() => void refresh()));

	const shownRef = useRef(openId);
	const closedRef = useRef<string>(undefined);
	if (shownRef.current && !openId) closedRef.current = shownRef.current;
	shownRef.current = openId;
	const queue = useRef(Promise.resolve());
	const choose = (files: File[]) =>
		new Promise<LibraryBook | undefined>((resolve) =>
			setAsking({
				files,
				answer: (book) => {
					setAsking(undefined);
					resolve(book);
				},
			}),
		);
	const add = (files: File[], into?: string) => {
		const shown = openId;
		// At once: the first file may take a while to be read.
		setAdding((before) => before ?? { current: 1, total: files.length });
		queue.current = queue.current.then(async () => {
			setProblems([]);
			const owner = { into: into ?? shown ?? undefined, choose };
			const result = await addFiles(
				place,
				files,
				setAdding,
				owner,
				copyParts,
			).catch((error) => {
				console.error(error);
				return { alone: undefined, unsynced: [], problems: [String(error)] };
			});
			await refresh();
			setAdding(undefined);
			setProblems(result.problems);
			// One alone is to be read now, unless another was opened meanwhile.
			if (result.alone && shownRef.current === shown) onOpen(result.alone.id);
			// Several at once are left for later: each one has it in its menu.
			// And whatever went wrong has to be read first.
			const [first, second] = result.unsynced;
			if (first && !second && !result.problems.length)
				audioTools?.onAdded(first);
		});
	};

	useWindowEvent("dragover", (event) => {
		if (!event.dataTransfer?.types.includes("Files")) return;
		event.preventDefault();
		setDragging(true);
	});
	useWindowEvent("dragleave", (event) => {
		// Null when it leaves the window, and not just one of its parts.
		if (!event.relatedTarget) setDragging(false);
	});
	useWindowEvent("drop", (event) => {
		setDragging(false);
		const files = [...(event.dataTransfer?.files ?? [])];
		if (!files.length) return;
		event.preventDefault();
		add(files);
	});

	// Neither page while the shelf is read, which takes an instant.
	if (!books) return null;
	const open = books.find((book) => book.id === openId);
	const problem = (message: string) => setProblems([message]);
	return (
		<>
			{open ? (
				children(open, { onError: problem })
			) : openId ? (
				!isFetching && <Missing key={openId} onMissing={onMissing} />
			) : (
				<Shelf
					place={place}
					books={books}
					closedId={closedRef.current}
					view={view}
					onView={(next) => {
						setView(next);
						if (next.sort !== view.sort) saveSort(next.sort);
					}}
					notice={notice}
					actions={actions}
					footer={footer}
					copyParts={copyParts}
					audioTools={audioTools}
					onFiles={add}
					onOpen={onOpen}
					onProblem={problem}
				/>
			)}
			{dragging && (
				<div className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-3xl border-2 border-ring border-dashed bg-background/85 font-reader-sans">
					<p className="font-semibold text-2xl text-foreground">
						{m["library.drop"]()}
					</p>
				</div>
			)}
			{asking && (
				<ChooseBook {...asking} books={books} onChoose={asking.answer} />
			)}
			{adding && !asking ? (
				<div role="status" className={cardClasses}>
					<CircleNotch
						aria-hidden="true"
						className="size-5 shrink-0 animate-spin text-muted-foreground"
					/>
					<p className="tabular-nums">{m["library.adding"]({ ...adding })}</p>
				</div>
			) : (
				problems.length > 0 && (
					<div role="alert" className={cardClasses}>
						<ul className="flex max-h-[40dvh] min-w-0 flex-1 flex-col gap-2 overflow-y-auto">
							{problems.map((message) => (
								<li key={message} className="break-words">
									{message}
								</li>
							))}
						</ul>
						<button
							type="button"
							aria-label={m["common.close"]()}
							onClick={() => setProblems([])}
							className="-m-2 grid size-9 shrink-0 cursor-pointer place-items-center self-start rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
						>
							<X aria-hidden="true" className="size-4" />
						</button>
					</div>
				)
			)}
		</>
	);
}

const cardClasses =
	"fixed inset-x-4 bottom-[calc(1rem+var(--safe-area-bottom))] z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-border bg-popover p-4 font-reader-sans text-popover-foreground text-sm shadow-lg";

function Missing({ onMissing }: { onMissing: () => void }) {
	useMountEffect(onMissing);
	return null;
}
