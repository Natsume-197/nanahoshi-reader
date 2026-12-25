/** The clock in the bar and the diary of a book, over an invented month of reading. */
import "../../src/styles.css";
import {
	ReadingHistory,
	SessionsProvider,
} from "@nanahoshi/reader/modules/sessions";
import type { SessionUpload } from "@nanahoshi/sessions/model";
import type {
	ReadingRun,
	ReadingSessionsSource,
	TrackingPreferences,
} from "@nanahoshi/sessions/source";
import { summarizeReading } from "@nanahoshi/sessions/statistics";
import { createRoot } from "react-dom/client";
import { bindReaderHost } from "../../../../packages/reader/src/host/reader-host";
import { ReadingSessionControl } from "../../../../packages/reader/src/modules/sessions/reading-session-control";
import { useReadingTracker } from "../../../../packages/reader/src/modules/sessions/tracking/use-reading-tracker";
import {
	ReaderHeader,
	ReaderIconButton,
} from "../../../../packages/reader/src/ui/chrome/reader-header";

bindReaderHost({
	openFile: () => Promise.reject(new Error("There is no book here")),
	locale: () => "es",
});
const scenario = new URLSearchParams(location.search).get("history");
const now = Date.now() - (scenario === "old" ? 60 * 86400000 : 0);
const runId = crypto.randomUUID();
// A reproducible reading diary: commute sessions, longer evenings, skipped
// days, a manual entry with no positions, and a short reread of an earlier passage.
const diary: [
	number,
	number,
	number,
	number,
	number | null,
	number | null,
	string,
][] = [
	[27, 21, 12, 1164, 0.03, 0.054, "Desktop"],
	[26, 7, 38, 637, 0.054, 0.067, "Mobile"],
	[24, 8, 5, 843, 0.067, 0.081, "Mobile"],
	[24, 21, 17, 2462, 0.081, 0.128, "Desktop"],
	[23, 22, 8, 1328, 0.128, 0.15, "Desktop"],
	[21, 15, 42, 3216, 0.15, 0.21, "Tablet"],
	[20, 20, 56, 1941, 0.21, 0.245, "Desktop"],
	[18, 7, 51, 492, 0.245, 0.252, "Mobile"],
	[17, 22, 3, 1687, 0.252, 0.281, "Desktop"],
	[15, 8, 12, 725, 0.281, 0.268, "Mobile"],
	[15, 20, 34, 2143, 0.268, 0.311, "Desktop"],
	[13, 18, 20, 1500, null, null, "manual"],
	[10, 21, 9, 2786, 0.338, 0.383, "Tablet"],
	[9, 7, 46, 954, 0.383, 0.398, "Mobile"],
	[8, 21, 31, 1846, 0.398, 0.426, "Desktop"],
	[6, 16, 4, 3518, 0.426, 0.491, "Tablet"],
	[4, 8, 7, 681, 0.491, 0.503, "Mobile"],
	[4, 22, 18, 1557, 0.503, 0.529, "Desktop"],
	[2, 20, 47, 2339, 0.529, 0.576, "Desktop"],
	[1, 21, 23, 2924, 0.576, 0.631, "Tablet"],
];
const sessions = (scenario === "empty" ? [] : diary).map(
	([daysAgo, hour, minute, seconds, , , device]) => {
		const start = new Date(now);
		start.setDate(start.getDate() - daysAgo);
		start.setHours(hour, minute, 0, 0);
		return {
			id: crypto.randomUUID(),
			runId,
			startedAt: start.toISOString(),
			endedAt: new Date(start.getTime() + seconds * 1000).toISOString(),
			state: "finished",
			mode: device === "manual" ? "retrospective" : "automatic",
			source: device === "manual" ? "manual" : "web",
			device: device === "manual" ? "" : device,
			contentVersion: "test",
			characterCount: null,
			durationSeconds: null,
			chapters: null,
			timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			revision: 1,
		};
	},
);
const segments = sessions.map((s, i) => ({
	id: crypto.randomUUID(),
	sessionId: s.id,
	startedAt: s.startedAt,
	endedAt: s.endedAt,
	seconds: diary[i]?.[3] ?? 0,
	startPosition: diary[i]?.[4] ?? null,
	endPosition: diary[i]?.[5] ?? null,
	kind: s.mode === "retrospective" ? "manual" : "reading",
}));
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const run = { closureReason: null, goalDate: null, goalSetAt: null };
const runs: ReadingRun[] = [
	{
		id: runId,
		...run,
		startedAt: sessions[0]?.startedAt ?? new Date(now).toISOString(),
		endedAt: null,
		state: "reading",
	},
	...(scenario === "runs"
		? [1, 2, 3].map((monthsAgo) => ({
				id: crypto.randomUUID(),
				...run,
				startedAt: new Date(now - monthsAgo * 30 * 86400000).toISOString(),
				endedAt: new Date(now - (monthsAgo * 30 - 7) * 86400000).toISOString(),
				state: "finished",
			}))
		: []),
];
const history = {
	runs,
	runId,
	characterCount: null,
	durationSeconds: null,
	chapters: null,
	sessions,
	segments,
	legacySeconds: 0,
	dayStartHour: 0,
	...summarizeReading(segments, sessions, timezone),
};
const preferences: TrackingPreferences = {
	mode: "manual",
	idleMinutes: 5,
	dayStartHour: 0,
	goals: { readingUnit: "minutes", reading: null, listeningMinutes: null },
};

declare global {
	interface Window {
		readingTestUploads: SessionUpload[];
		readingTestPosition: number;
	}
}
window.readingTestUploads = [];
// Past what the diary covers: reading the same again adds nothing.
window.readingTestPosition = 0.7;

/** Only what these pages ask for; anything else would fail loudly. */
const source = {
	preferences: async () => preferences,
	history: async () => history,
	async sync(upload: SessionUpload) {
		if (!navigator.onLine) throw new TypeError("There is no network");
		window.readingTestUploads.push(structuredClone(upload));
		return { runId };
	},
	discard: async () => ({}),
} as unknown as ReadingSessionsSource;

function Page() {
	const fullToolbar = new URLSearchParams(location.search).has("toolbar");
	const tracker = useReadingTracker({
		userId: "preview",
		bookUuid: "preview",
		contentVersion: "test",
		enabled: true,
		bookCharCount: 100000,
		getPosition: () => window.readingTestPosition,
	});
	return (
		<>
			<ReaderHeader
				open
				onOpen={() => {}}
				theme={{ fontColor: "#eee", backgroundColor: "#171717" } as never}
				bookTitle="El nombre del viento"
				hasChapterData
				hasImages={fullToolbar}
				searchAvailable={fullToolbar}
				onTocClick={() => {}}
				onCompleteBook={() => {}}
				onFullscreenClick={() => {}}
				onImageGalleryClick={() => {}}
				onSearchClick={() => {}}
				onQuickSettingsClick={() => {}}
				onExitClick={() => {}}
				moduleControls={
					<>
						{fullToolbar && (
							<ReaderIconButton title="Read & Listen" onClick={() => {}}>
								♪
							</ReaderIconButton>
						)}
						<ReadingSessionControl tracker={tracker} />
					</>
				}
			/>
			<main className="mx-auto max-w-5xl px-5 py-24 sm:px-10">
				<p className="mb-2 text-muted-foreground text-sm">Patrick Rothfuss</p>
				<h1 className="mb-10 font-medium text-3xl">El nombre del viento</h1>
				<ReadingHistory bookUuid="preview" />
			</main>
		</>
	);
}

createRoot(document.getElementById("root") as HTMLElement).render(
	<SessionsProvider source={source}>
		<Page />
	</SessionsProvider>,
);
