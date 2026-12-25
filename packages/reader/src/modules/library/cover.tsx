import { useOnUnmount } from "@nanahoshi/ui/hooks/use-on-unmount";
import { cn } from "@nanahoshi/ui/lib/utils";
import { useState } from "react";
import type { LibraryBook } from "./place";

/** Stands on the bottom of its place, as books of different heights do. */
export function Cover({
	book,
	small = false,
}: {
	book: LibraryBook;
	/** Without the letters, which would not fit. */
	small?: boolean;
}) {
	return (
		<span className="flex aspect-[2/3] items-end">
			{book.cover ? (
				<Picture picture={book.cover} />
			) : (
				<Lettered title={small ? "" : book.title} id={book.id} />
			)}
		</span>
	);
}

function Picture({ picture }: { picture: Blob }) {
	const [url] = useState(() => URL.createObjectURL(picture));
	useOnUnmount(() => URL.revokeObjectURL(url));
	return (
		<img
			src={url}
			alt=""
			className="max-h-full min-h-0 w-full rounded-md object-cover shadow-md ring-1 ring-foreground/10"
		/>
	);
}

/** A cover for the files that bring none, always the same colour for each one. */
function Lettered({ title, id }: { title: string; id: string }) {
	let hue = 0;
	for (const character of id) hue = (hue * 31 + character.charCodeAt(0)) % 360;
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex size-full flex-col justify-between rounded-md text-white shadow-md ring-1 ring-foreground/10",
				title && "p-4",
			)}
			style={{ backgroundColor: `oklch(0.4 0.055 ${hue})` }}
		>
			<span className="line-clamp-6 break-words font-semibold text-sm leading-snug">
				{title}
			</span>
			{title && <span className="h-0.5 w-8 rounded-full bg-white/40" />}
		</span>
	);
}
