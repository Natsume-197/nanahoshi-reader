import {
	CheckCircle,
	DotsThreeVertical,
	DownloadSimple,
	Trash,
	WarningCircle,
} from "@phosphor-icons/react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@reader/ui/components/dropdown-menu";
import { useMountEffect } from "@reader/ui/hooks/use-mount-effect";
import { useRef } from "react";
import { m } from "../../i18n/paraglide/messages";
import { getLocale } from "../../i18n/paraglide/runtime";
import { Cover } from "./cover";
import { readShare } from "./library-host";
import type { LibraryBook } from "./place";

export function BookCard({
	book,
	justClosed,
	onOpen,
	onDownload,
	onRemove,
}: {
	book: LibraryBook;
	/** Its reader has just closed: the shelf comes back to it. */
	justClosed: boolean;
	onOpen: () => void;
	onDownload: () => void;
	onRemove: () => void;
}) {
	const button = useRef<HTMLButtonElement>(null);
	useMountEffect(() => {
		if (!justClosed) return;
		button.current?.scrollIntoView({ block: "center" });
		button.current?.focus({ preventScroll: true });
	});
	return (
		<li className="group relative min-w-0">
			<button
				ref={button}
				type="button"
				onClick={onOpen}
				className="flex w-full cursor-pointer flex-col gap-3 rounded-md text-start outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4"
			>
				<span className="w-full transition-transform duration-200 ease-out group-hover:-translate-y-1 motion-reduce:transition-none">
					<Cover book={book} />
				</span>
				<span className="flex w-full flex-col gap-0.5 pe-8">
					<span className="line-clamp-2 break-words font-medium text-sm leading-snug">
						{book.title}
					</span>
					{book.authors.length > 0 && (
						<span className="truncate text-muted-foreground text-xs">
							{book.authors.join(", ")}
						</span>
					)}
					<State book={book} />
				</span>
			</button>
			<Options book={book} onDownload={onDownload} onRemove={onRemove} />
		</li>
	);
}

/** How far it has been read, or that it will not be here tomorrow. */
function State({ book: { progress, temporary } }: { book: LibraryBook }) {
	if (temporary)
		return (
			<span
				title={m["library.temporary_hint"]()}
				className="mt-1 flex items-center gap-1 text-destructive text-xs"
			>
				<WarningCircle aria-hidden="true" className="size-3.5" />
				{m["library.temporary"]()}
			</span>
		);
	if (progress?.finished)
		return (
			<span className="mt-1 flex items-center gap-1 text-muted-foreground text-xs">
				<CheckCircle aria-hidden="true" weight="fill" className="size-3.5" />
				{m["library.finished"]()}
			</span>
		);
	const share = readShare(progress);
	if (share === undefined) return null;
	return (
		<span className="mt-1.5 flex items-center gap-2 text-muted-foreground text-xs tabular-nums">
			<span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/10">
				<span
					className="block h-full rounded-full bg-primary"
					style={{ width: `${share * 100}%` }}
				/>
			</span>
			{new Intl.NumberFormat(getLocale(), { style: "percent" }).format(share)}
		</span>
	);
}

function Options({
	book,
	onDownload,
	onRemove,
}: {
	book: LibraryBook;
	onDownload: () => void;
	onRemove: () => void;
}) {
	return (
		// Over the corner the text leaves free, right below the cover.
		<div className="pointer-events-none absolute inset-x-0 top-0">
			<div className="aspect-[2/3]" />
			<div className="flex justify-end pt-2">
				<DropdownMenu>
					<DropdownMenuTrigger
						aria-label={m["library.options"]({ title: book.title })}
						className="pointer-events-auto -me-2 grid size-9 cursor-pointer place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-expanded:bg-muted"
					>
						<DotsThreeVertical aria-hidden="true" className="size-5" />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" className="min-w-48">
						<DropdownMenuItem onClick={onDownload}>
							<DownloadSimple aria-hidden="true" />
							{m["library.download"]()}
						</DropdownMenuItem>
						<DropdownMenuItem variant="destructive" onClick={onRemove}>
							<Trash aria-hidden="true" />
							{m["library.remove"]()}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</div>
	);
}
