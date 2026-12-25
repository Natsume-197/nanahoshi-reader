import { useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import type { OpenBook, ReaderModule } from "../../reader-module";
import { ReaderIconButton } from "../../ui/chrome/reader-header";
import { readerSurface } from "../../ui/controls/reader-controls";
import { ReadListenIcon } from "../read-listen/read-listen-icon";
import { percent } from "./rough-time";
import type { SyncSource } from "./source";
import { SyncDialog, useSyncState } from "./sync-dialog";

export interface SyncOptions {
	source: SyncSource;
	/** Opens the book again, now with its text following the audio. */
	onReadListen: () => void;
}

/**
 * For a book whose audio has no text that follows it yet: its button is where
 * the one of Read & Listen will be.
 */
export function sync(options: SyncOptions): ReaderModule {
	return {
		id: "sync",
		useBook: (open) => ({
			headerControl: open.format !== "pdf" && (
				<SyncControl open={open} {...options} />
			),
		}),
	};
}

function SyncControl({
	open: { book, theme },
	source,
	onReadListen,
}: SyncOptions & { open: OpenBook }) {
	const [asking, setAsking] = useState(false);
	const state = useSyncState(source, book.id);
	const share =
		state?.status === "running" && state.step === "listen"
			? percent(state.share)
			: undefined;
	const title =
		state?.status === "done"
			? m["read_listen.title"]()
			: share
				? m["sync.running_short"]({ percent: share })
				: m["sync.option"]();
	return (
		<>
			<ReaderIconButton
				title={title}
				expanded={asking}
				className={share && "w-auto gap-1.5 px-2.5 text-sm tabular-nums"}
				onClick={() =>
					state?.status === "done" ? onReadListen() : setAsking(true)
				}
			>
				<ReadListenIcon aria-hidden="true" className="size-5" />
				{share && <span aria-hidden="true">{share}</span>}
			</ReaderIconButton>
			<SyncDialog
				source={source}
				bookId={asking ? book.id : undefined}
				onClose={() => setAsking(false)}
				onReadListen={onReadListen}
				style={readerSurface(theme)}
			/>
		</>
	);
}
