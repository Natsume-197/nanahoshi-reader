import { BookOpenText, CaretRight, FileArrowUp } from "@phosphor-icons/react";
import { cn } from "@reader/ui/lib/utils";
import { bookName, type DeviceBook } from "./book-file";
import { text } from "./messages";

export function StartPage({
	dragging,
	last,
	onFile,
	onContinue,
}: {
	dragging: boolean;
	last: DeviceBook | undefined;
	onFile: (file: File) => void;
	onContinue: (book: DeviceBook) => void;
}) {
	return (
		<main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-5 py-[max(2rem,var(--safe-area-top))] font-reader-sans">
			<label
				className={cn(
					"flex cursor-pointer flex-col items-center gap-5 rounded-3xl border-2 border-border border-dashed bg-card px-6 py-14 text-center transition-colors duration-150 hover:border-ring has-focus-visible:outline-2 has-focus-visible:outline-ring has-focus-visible:outline-offset-4",
					dragging && "border-ring bg-muted",
				)}
			>
				<FileArrowUp
					aria-hidden="true"
					weight="light"
					className="size-14 text-muted-foreground"
				/>
				<span className="flex flex-col gap-2">
					<h1 className="text-balance font-semibold text-2xl tracking-tight">
						{dragging ? text.drop : text.title}
					</h1>
					<span className="max-w-sm text-pretty text-muted-foreground text-sm leading-relaxed">
						{text.hint}
					</span>
				</span>
				<span className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-medium text-primary-foreground text-sm">
					{text.choose}
				</span>
				{/* No `accept`: phones grey out the comics, which they do not know. */}
				<input
					type="file"
					className="sr-only"
					aria-label={text.choose}
					onChange={(event) => {
						const file = event.currentTarget.files?.[0];
						// So choosing the same file again counts as a choice.
						event.currentTarget.value = "";
						if (file) onFile(file);
					}}
				/>
			</label>
			{last && (
				<button
					type="button"
					onClick={() => onContinue(last)}
					className="flex min-h-16 cursor-pointer items-center gap-4 rounded-2xl border border-border bg-card px-5 py-3 text-start transition-colors duration-150 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
				>
					<BookOpenText
						aria-hidden="true"
						className="size-6 shrink-0 text-muted-foreground"
					/>
					<span className="min-w-0 flex-1">
						<span className="block text-muted-foreground text-xs">
							{text.continueReading}
						</span>
						<span className="block truncate font-medium text-sm">
							{bookName(last.filename)}
						</span>
					</span>
					<CaretRight
						aria-hidden="true"
						className="size-4 shrink-0 text-muted-foreground"
					/>
				</button>
			)}
		</main>
	);
}
