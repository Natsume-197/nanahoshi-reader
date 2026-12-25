import type {
	OpenBook,
	ReaderModule,
	ReaderModuleParts,
} from "../../reader-module";
import { readerSurface } from "../../ui/controls/reader-controls";
import { ReadingSessionControl } from "./reading-session-control";
import { type SessionsOptions, SessionsProvider } from "./sessions-context";
import { readerChapters } from "./tracking/chapters";
import { useReadingTracker } from "./tracking/use-reading-tracker";

/** Records what is read and for how long, with its clock in the top bar. */
export function sessions(options: SessionsOptions): ReaderModule {
	return {
		id: "sessions",
		wrap: (reader) => (
			<SessionsProvider {...options}>{reader}</SessionsProvider>
		),
		useBook: useSessionsModule,
	};
}

function useSessionsModule(open: OpenBook): ReaderModuleParts {
	const { book, contents, getVisiblePosition } = open;
	const { bookCharCountRef } = open.runtime;
	// Pages are not characters: these only tell time and how far one got.
	const byPages = open.renderer === "pdf" || open.renderer === "visual";
	const tracker = useReadingTracker({
		getLocator: () => JSON.stringify(getVisiblePosition()) ?? null,
		getChapters: () =>
			byPages ? null : readerChapters(contents, bookCharCountRef.current),
		userId: open.owner,
		bookUuid: book.id,
		contentVersion: book.hash ?? book.id,
		bookCharCount: byPages ? undefined : bookCharCountRef.current,
		enabled: open.reading,
		getPosition: () => {
			const position = getVisiblePosition();
			const total = bookCharCountRef.current;
			return position !== undefined && total > 0
				? Math.max(0, Math.min(1, position.exploredCharCount / total))
				: null;
		},
	});
	return {
		headerControl: (
			<ReadingSessionControl
				tracker={tracker}
				surface={readerSurface(open.theme)}
			/>
		),
		onPosition: tracker.reportPosition,
		onJump: tracker.markJump,
		onComplete: tracker.completeReading,
	};
}
