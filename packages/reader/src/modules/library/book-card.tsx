import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@nanahoshi/ui/components/dropdown-menu";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import {
	CheckCircle,
	DotsThreeVertical,
	DownloadSimple,
	Headphones,
	Trash,
	WarningCircle,
} from "@phosphor-icons/react";
import { useRef } from "react";
import { m } from "../../i18n/paraglide/messages";
import { getLocale } from "../../i18n/paraglide/runtime";
import type { AudioTools } from "./audio-tools";
import { Cover } from "./cover";
import { FileInput } from "./file-picker";
import { goneThrough } from "./library-host";
import type { LibraryBook } from "./place";

export function BookCard({
	book,
	justClosed,
	audioTools,
	onOpen,
	onAudio,
	onRemoveAudio,
	onDownload,
	onRemove,
}: {
	book: LibraryBook;
	/** Its reader has just closed: the shelf comes back to it. */
	justClosed: boolean;
	onOpen: () => void;
} & Actions) {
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
				<span className="relative w-full transition-transform duration-200 ease-out group-hover:-translate-y-1 motion-reduce:transition-none">
					<Cover book={book} />
					{book.audio && (
						<span className="absolute end-2 bottom-2 grid size-7 place-items-center rounded-full bg-background/90 text-foreground shadow-sm">
							<Headphones aria-hidden="true" weight="fill" className="size-4" />
							<span className="sr-only">{m["library.with_audio"]()}</span>
						</span>
					)}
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
					{book.audio && audioTools?.state(book)}
				</span>
			</button>
			<Options
				book={book}
				audioTools={audioTools}
				onAudio={onAudio}
				onRemoveAudio={onRemoveAudio}
				onDownload={onDownload}
				onRemove={onRemove}
			/>
		</li>
	);
}

/** How far it has been read, or that it will not be here tomorrow. */
function State({ book }: { book: LibraryBook }) {
	if (book.temporary)
		return (
			<span
				title={m["library.temporary_hint"]()}
				className="mt-1 flex items-center gap-1 text-destructive text-xs"
			>
				<WarningCircle aria-hidden="true" className="size-3.5" />
				{m["library.temporary"]()}
			</span>
		);
	const gone = goneThrough(book);
	const listened = gone?.medium === "listening";
	if (gone?.finished)
		return (
			<span className="mt-1 flex items-center gap-1 text-muted-foreground text-xs">
				<CheckCircle aria-hidden="true" weight="fill" className="size-3.5" />
				{listened ? m["library.listened"]() : m["library.finished"]()}
			</span>
		);
	if (gone?.share === undefined) return null;
	return (
		<span className="mt-1.5 flex items-center gap-2 text-muted-foreground text-xs tabular-nums">
			{listened && (
				<Headphones
					aria-label={m["library.listened"]()}
					className="size-3.5 shrink-0"
				/>
			)}
			<span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/10">
				<span
					className="block h-full rounded-full bg-primary"
					style={{ width: `${gone.share * 100}%` }}
				/>
			</span>
			{new Intl.NumberFormat(getLocale(), { style: "percent" }).format(
				gone.share,
			)}
		</span>
	);
}

interface Actions {
	/** Missing where books cannot have audio. */
	onAudio?: (files: File[]) => void;
	onRemoveAudio: () => void;
	audioTools?: AudioTools;
	onDownload: () => void;
	onRemove: () => void;
}

function Options({
	book,
	onAudio,
	onRemoveAudio,
	audioTools,
	onDownload,
	onRemove,
}: Actions & { book: LibraryBook }) {
	// Outside the menu, which is gone by the time the files are chosen.
	const picker = useRef<HTMLInputElement>(null);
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
						{onAudio && !book.audio && (
							<DropdownMenuItem onClick={() => picker.current?.click()}>
								<Headphones aria-hidden="true" />
								{m["library.audio_add"]()}
							</DropdownMenuItem>
						)}
						{book.audio && audioTools?.options(book)}
						{book.audio && (
							<DropdownMenuItem onClick={onRemoveAudio}>
								<Headphones aria-hidden="true" />
								{m["library.audio_remove"]()}
							</DropdownMenuItem>
						)}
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
				{onAudio && <FileInput ref={picker} hidden onFiles={onAudio} />}
			</div>
		</div>
	);
}
