import { Button } from "@nanahoshi/ui/components/button";
import { Modal } from "@nanahoshi/ui/components/modal";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import { getLocale } from "../../i18n/paraglide/runtime";
import { Cover } from "./cover";
import type { LibraryBook } from "./place";
import { searchBooks, sortBooks, WORTH_SEARCHING } from "./sort-books";

/** Asks which book some audio is for. */
export function ChooseBook({
	files,
	books,
	onChoose,
}: {
	files: File[];
	books: LibraryBook[];
	/** Nothing when it is closed without an answer. */
	onChoose: (book?: LibraryBook) => void;
}) {
	const [query, setQuery] = useState("");
	const found = sortBooks(searchBooks(books, query), "recent", getLocale());
	return (
		<Modal
			open
			onOpenChange={(open) => !open && onChoose()}
			title={m["library.audio_which"]()}
			description={
				<span className="line-clamp-2 break-words">
					{files.map(({ name }) => name).join(", ")}
				</span>
			}
			footer={
				<Button variant="ghost" size="lg" onClick={() => onChoose()}>
					{m["common.cancel"]()}
				</Button>
			}
		>
			<div className="flex min-w-0 flex-col gap-3">
				{books.length >= WORTH_SEARCHING && (
					<label className="relative">
						<MagnifyingGlass
							aria-hidden="true"
							className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
						/>
						<input
							type="search"
							value={query}
							onChange={(event) => setQuery(event.currentTarget.value)}
							placeholder={m["library.search"]()}
							aria-label={m["library.search"]()}
							className="h-11 w-full rounded-xl border border-border bg-card ps-10 pe-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 sm:text-sm"
						/>
					</label>
				)}
				<ul className="-mx-2 flex max-h-[50dvh] flex-col overflow-y-auto p-0.5">
					{found.map((book) => (
						<li key={book.id}>
							<button
								type="button"
								onClick={() => onChoose(book)}
								className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
							>
								<span className="w-9 shrink-0">
									<Cover book={book} small />
								</span>
								<span className="flex min-w-0 flex-col">
									<span className="line-clamp-2 break-words font-medium">
										{book.title}
									</span>
									<span className="truncate text-muted-foreground text-xs">
										{book.authors.join(", ")}
									</span>
								</span>
							</button>
						</li>
					))}
				</ul>
			</div>
		</Modal>
	);
}
