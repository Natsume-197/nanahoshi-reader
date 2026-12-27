import { Button } from "@nanahoshi/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@nanahoshi/ui/components/dropdown-menu";
import { Modal } from "@nanahoshi/ui/components/modal";
import {
	ArrowsDownUp,
	FileArrowUp,
	HardDrives,
	MagnifyingGlass,
	Plus,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import { getLocale } from "../../i18n/paraglide/runtime";
import { forgetBook } from "../../session/forget-book";
import { forgetAudiobook } from "../player/forget-audiobook";
import { audiobookId, namesOf, sizeOf } from "./audio-files";
import type { AudioTools } from "./audio-tools";
import { BookCard } from "./book-card";
import { FilePicker } from "./file-picker";
import {
	type CopyPart,
	type LibraryBook,
	type LibraryPlace,
	LibraryTooBigError,
} from "./place";
import { saveFile } from "./save-file";
import {
	SORTS,
	type Sort,
	searchBooks,
	sortBooks,
	WORTH_SEARCHING,
} from "./sort-books";

/** Kept outside the shelf, which goes away while a book is open. */
export interface ShelfView {
	query: string;
	sort: Sort;
}

interface ShelfProps {
	place: LibraryPlace;
	books: LibraryBook[];
	/** The one whose reader has just closed. */
	closedId: string | undefined;
	view: ShelfView;
	onView: (view: ShelfView) => void;
	notice?: ReactNode;
	actions?: ReactNode;
	footer?: ReactNode;
	copyParts?: CopyPart[];
	audioTools?: AudioTools;
	/** With a book, the audio among them is of that one. */
	onFiles: (files: File[], into?: string) => void;
	onOpen: (id: string) => void;
	onProblem: (message: string) => void;
}

export function Shelf(props: ShelfProps) {
	return props.books.length ? <Books {...props} /> : <Empty {...props} />;
}

function Empty({ notice, footer, onFiles }: ShelfProps) {
	return (
		<main className="mx-auto flex min-h-[var(--app-height,100dvh)] w-full max-w-xl grow flex-col justify-center gap-4 px-5 py-[max(2rem,var(--safe-area-top))] font-reader-sans">
			<FilePicker
				label={m["library.choose"]()}
				onFiles={onFiles}
				className="flex cursor-pointer flex-col items-center gap-5 rounded-3xl border-2 border-border border-dashed bg-card px-6 py-14 text-center transition-colors duration-150 hover:border-ring has-focus-visible:outline-2 has-focus-visible:outline-ring has-focus-visible:outline-offset-4"
			>
				<FileArrowUp
					aria-hidden="true"
					weight="light"
					className="size-14 text-muted-foreground"
				/>
				<span className="flex flex-col gap-2">
					<h1 className="text-balance font-semibold text-2xl tracking-tight">
						{m["library.open"]()}
					</h1>
					<span className="max-w-sm text-pretty text-muted-foreground text-sm leading-relaxed">
						{m["library.hint"]()}
					</span>
				</span>
				<span className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-medium text-primary-foreground text-sm">
					{m["library.choose"]()}
				</span>
			</FilePicker>
			{notice}
			{footer}
		</main>
	);
}

function Books({
	place,
	books,
	closedId,
	view,
	onView,
	notice,
	actions,
	footer,
	copyParts,
	audioTools,
	onFiles,
	onOpen,
	onProblem,
}: ShelfProps) {
	// A search nobody can see, once few books are left, must not hide any.
	const searchable = books.length >= WORTH_SEARCHING;
	const { sort } = view;
	const query = searchable ? view.query : "";
	const [removing, setRemoving] = useState<{
		book: LibraryBook;
		/** Only its audiobook. */
		audio: boolean;
	}>();
	const found = sortBooks(searchBooks(books, query), sort, getLocale());

	const download = async ({ id, filename }: LibraryBook) => {
		try {
			saveFile(await place.read(id), filename);
		} catch (error) {
			console.error(error);
			onProblem(m["library.unreadable"]({ name: filename }));
		}
	};
	const remove = async () => {
		if (!removing) return;
		const { id, filename, audio } = removing.book;
		setRemoving(undefined);
		try {
			if (removing.audio) {
				await place.extras?.save(
					{ id, audio: undefined },
					Object.fromEntries(namesOf(audio).map((name) => [name, null])),
				);
				return;
			}
			await place.remove(id);
			forgetBook(id);
			forgetAudiobook(audiobookId(id));
		} catch (error) {
			console.error(error);
			onProblem(m["library.unreadable"]({ name: filename }));
		}
	};

	return (
		<main className="mx-auto flex min-h-[var(--app-height,100dvh)] w-full max-w-[var(--app-width,72rem)] grow flex-col gap-6 px-[max(1.25rem,var(--safe-area-left))] pt-[max(1.5rem,var(--safe-area-top))] pb-[max(1.5rem,var(--safe-area-bottom))] font-reader-sans sm:gap-8 sm:px-8 sm:pt-10">
			<header className="flex flex-wrap items-center gap-x-3 gap-y-4">
				<h1 className="me-auto font-semibold text-2xl tracking-tight">
					{m["library.title"]()}
				</h1>
				{searchable && (
					<div className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
						<label className="relative flex-1 sm:w-64">
							<MagnifyingGlass
								aria-hidden="true"
								className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
							/>
							<input
								type="search"
								value={query}
								onChange={(event) =>
									onView({ ...view, query: event.currentTarget.value })
								}
								placeholder={m["library.search"]()}
								aria-label={m["library.search"]()}
								className="h-11 w-full rounded-xl border border-border bg-card ps-10 pe-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 sm:text-sm"
							/>
						</label>
						<SortMenu
							sort={sort}
							onSort={(sort) => onView({ ...view, sort })}
						/>
					</div>
				)}
				{actions}
				<FilePicker
					label={m["library.add"]()}
					onFiles={onFiles}
					className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 font-medium text-primary-foreground text-sm transition-colors duration-150 hover:bg-primary/85 has-focus-visible:outline-2 has-focus-visible:outline-ring has-focus-visible:outline-offset-2"
				>
					<Plus aria-hidden="true" weight="bold" className="size-4" />
					{m["library.add"]()}
				</FilePicker>
			</header>
			{notice}
			{found.length ? (
				<ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] sm:gap-x-7 sm:gap-y-10">
					{found.map((book) => (
						<BookCard
							key={book.id}
							book={book}
							justClosed={book.id === closedId}
							audioTools={audioTools}
							onOpen={() => onOpen(book.id)}
							onDownload={() => void download(book)}
							onRemove={() => setRemoving({ book, audio: false })}
							onAudio={place.extras && ((files) => onFiles(files, book.id))}
							onRemoveAudio={() => setRemoving({ book, audio: true })}
						/>
					))}
				</ul>
			) : (
				<p role="status" className="py-16 text-center text-muted-foreground">
					{m["library.no_matches"]({ query })}
				</p>
			)}
			<Storage
				place={place}
				books={books}
				copyParts={copyParts}
				onProblem={onProblem}
			/>
			{footer}
			<Modal
				open={Boolean(removing)}
				onOpenChange={(open) => !open && setRemoving(undefined)}
				title={(removing?.audio
					? m["library.audio_remove_title"]
					: m["library.remove_title"])({ title: removing?.book.title ?? "" })}
				description={
					removing?.audio
						? m["library.audio_remove_hint"]()
						: removing?.book.audio
							? m["library.remove_hint_audio"]()
							: m["library.remove_hint"]()
				}
				footer={
					<>
						<Button
							variant="ghost"
							size="lg"
							onClick={() => setRemoving(undefined)}
						>
							{m["common.cancel"]()}
						</Button>
						<Button
							variant="destructive"
							size="lg"
							onClick={() => void remove()}
						>
							{m["library.remove"]()}
						</Button>
					</>
				}
			/>
		</main>
	);
}

function SortMenu({
	sort,
	onSort,
}: {
	sort: Sort;
	onSort: (sort: Sort) => void;
}) {
	const names = {
		recent: m["library.sort_recent"](),
		title: m["library.sort_title"](),
		author: m["library.sort_author"](),
	};
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				aria-label={`${m["library.sort"]()}: ${names[sort]}`}
				title={m["library.sort"]()}
				className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-border bg-card outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-expanded:bg-muted"
			>
				<ArrowsDownUp aria-hidden="true" className="size-4" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-40">
				<DropdownMenuRadioGroup
					value={sort}
					onValueChange={(value) => onSort(value as Sort)}
				>
					{SORTS.map((name) => (
						<DropdownMenuRadioItem key={name} value={name} closeOnClick>
							{names[name]}
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** What they take up, whether they are safe, and a way to have them elsewhere. */
function Storage({
	place,
	books,
	copyParts,
	onProblem,
}: {
	place: LibraryPlace;
	books: LibraryBook[];
	copyParts?: CopyPart[];
	onProblem: (message: string) => void;
}) {
	const [copying, setCopying] = useState(false);
	const { data: safe = true } = useQuery({
		queryKey: ["reader-library", "safe", books.length],
		queryFn: () => place.isSafe?.() ?? true,
		networkMode: "always",
	});
	const copy = async () => {
		setCopying(true);
		try {
			const { backupName, writeBackup } = await import("./backup");
			const { copy, withoutAudio } = await writeBackup(place, copyParts);
			saveFile(copy, backupName());
			if (withoutAudio) onProblem(m["library.backup_without_audio"]());
		} catch (error) {
			console.error(error);
			onProblem(
				error instanceof LibraryTooBigError
					? m["library.backup_too_big"]()
					: m["library.backup_failed"](),
			);
		} finally {
			setCopying(false);
		}
	};
	const size = books.reduce(
		(total, { size, audio }) => total + size + sizeOf(audio),
		0,
	);
	return (
		<footer className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-3 border-border border-t pt-5 text-muted-foreground text-sm">
			<HardDrives aria-hidden="true" className="size-5 shrink-0" />
			<p className="min-w-0 flex-1 basis-48 text-pretty">
				{m["library.stored"]({ size: fileSize(size) })}
				{!safe && ` · ${m["library.at_risk"]()}`}
			</p>
			<Button
				variant="outline"
				className="h-10 px-4"
				disabled={copying}
				onClick={() => void copy()}
			>
				{copying ? m["library.backup_making"]() : m["library.backup"]()}
			</Button>
		</footer>
	);
}

function fileSize(bytes: number) {
	const units = ["kilobyte", "megabyte", "gigabyte"];
	let value = bytes / 1000;
	let unit = 0;
	for (; value >= 1000 && unit < units.length - 1; unit++) value /= 1000;
	return new Intl.NumberFormat(getLocale(), {
		style: "unit",
		unit: units[unit],
		maximumSignificantDigits: value < 100 ? 2 : 4,
		minimumFractionDigits: 0,
	}).format(value);
}
