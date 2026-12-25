import { DropdownMenuItem } from "@nanahoshi/ui/components/dropdown-menu";
import {
	CheckCircle,
	CircleNotch,
	Hourglass,
	WarningCircle,
} from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { m } from "../../i18n/paraglide/messages";
import type { AudioTools } from "../library/audio-tools";
import { ReadListenIcon } from "../read-listen/read-listen-icon";
import { percent } from "./rough-time";
import type { SyncSource } from "./source";
import { SyncDialog, useSyncState } from "./sync-dialog";

/**
 * What synchronizing adds to the library: how it goes on the card of each book,
 * its option in the menu, and an offer when an audiobook arrives.
 */
export function useShelfSync(
	source: SyncSource,
	onReadListen: (bookId: string) => void,
): { audioTools: AudioTools; dialog: ReactNode } {
	const [asking, setAsking] = useState<string>();
	return {
		audioTools: {
			state: (book) => <State source={source} bookId={book.id} />,
			options: (book) =>
				!book.audio?.syncedText && (
					<DropdownMenuItem onClick={() => setAsking(book.id)}>
						<ReadListenIcon aria-hidden="true" />
						{m["sync.option"]()}
					</DropdownMenuItem>
				),
			onAdded: async ({ id }) => {
				// There is no use in offering what cannot be done.
				const forecast = await source.forecast?.(id).catch(() => undefined);
				if (!forecast?.problem) setAsking(id);
			},
		},
		dialog: (
			<SyncDialog
				source={source}
				bookId={asking}
				onClose={() => setAsking(undefined)}
				onReadListen={(bookId) => {
					setAsking(undefined);
					onReadListen(bookId);
				}}
			/>
		),
	};
}

function State({ source, bookId }: { source: SyncSource; bookId: string }) {
	const state = useSyncState(source, bookId);
	if (!state) return null;
	const [Icon, label] =
		state.status === "waiting"
			? [Hourglass, m["sync.waiting_short"]()]
			: state.status === "done"
				? [CheckCircle, m["sync.ready_short"]()]
				: state.status === "failed"
					? [WarningCircle, m["sync.failed"]()]
					: [
							CircleNotch,
							state.step === "download"
								? m["sync.preparing"]()
								: m["sync.running_short"]({ percent: percent(state.share) }),
						];
	return (
		<span className="mt-1 flex items-center gap-1 text-muted-foreground text-xs tabular-nums">
			<Icon
				aria-hidden="true"
				className={`size-3.5 shrink-0 ${state.status === "running" ? "animate-spin motion-reduce:animate-none" : ""}`}
			/>
			{label}
		</span>
	);
}
