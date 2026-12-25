import type { KeptSegment, UploadedSegment } from "./store";

// Days, hours and quarters are all counted apart, in every time zone, from one
// of these on: within one, a long segment adds up to the same as many short.
const QUARTER = 15 * 60_000;
/** The clock rounds to milliseconds on both sides of the same instant. */
const SAME_INSTANT = 10;

/**
 * The reader's clock writes a segment every second. Those that go on from the
 * last one are added to it, or an hour of reading would take up megabytes.
 */
export function joinSegments(kept: KeptSegment[], added: UploadedSegment[]) {
	const joined = [...kept];
	const inOrder = [...added].sort((a, b) =>
		a.startedAt.localeCompare(b.startedAt),
	);
	for (const { startLocator: _, endLocator: __, ...segment } of inOrder) {
		const last = joined.at(-1);
		if (last && goesOn(last, segment))
			joined[joined.length - 1] = {
				...last,
				endedAt: segment.endedAt,
				seconds: last.seconds + segment.seconds,
				endPosition: segment.endPosition,
			};
		else joined.push(segment);
	}
	return joined;
}

function goesOn(last: KeptSegment, next: KeptSegment) {
	const quarter = (iso: string) => Math.floor(Date.parse(iso) / QUARTER);
	return (
		last.kind === next.kind &&
		(last.kind === "reading" || last.kind === "listening") &&
		last.endPosition === next.startPosition &&
		Math.abs(Date.parse(next.startedAt) - Date.parse(last.endedAt)) <=
			SAME_INSTANT &&
		quarter(last.startedAt) === quarter(next.endedAt)
	);
}
