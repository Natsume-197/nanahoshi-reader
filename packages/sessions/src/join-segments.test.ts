import { describe, expect, test } from "bun:test";
import { joinSegments } from "./join-segments";
import { summarizeOverview } from "./overview";
import { summarizeReading } from "./statistics";
import type { UploadedSegment } from "./store";

const at = (ms: number) => new Date(ms).toISOString();
const segment = (
	startMs: number,
	endMs: number,
	start: number | null,
	end: number | null,
	kind: UploadedSegment["kind"] = "reading",
): UploadedSegment => ({
	id: crypto.randomUUID(),
	startedAt: at(startMs),
	endedAt: at(endMs),
	seconds: (endMs - startMs) / 1000,
	startPosition: start,
	endPosition: end,
	kind,
});

/** Always the same numbers, so that a failure can be repeated. */
function sequence(seed: number) {
	let state = seed;
	return () => {
		state = (state * 1103515245 + 12345) % 2147483648;
		return state / 2147483648;
	};
}

/** Hours of reading as the reader's clock writes them: a segment a second. */
function reading(start: number, seconds: number, seed: number) {
	const random = sequence(seed);
	const segments: UploadedSegment[] = [];
	let now = start;
	let position = 0.1;
	for (let second = 0; second < seconds; second++) {
		// It rounds each side on its own, and never lasts exactly a second.
		const from = now + (random() < 0.2 ? 1 : 0);
		now += 995 + Math.round(random() * 10);
		if (random() < 0.002) {
			const target = random();
			segments.push(segment(from, now, position, target, "jump"));
			position = target;
		} else {
			const next = Math.min(1, position + (random() < 0.05 ? 0.0004 : 0));
			segments.push(segment(from, now, position, next));
			position = next;
		}
		// A pause now and then.
		if (random() < 0.001) now += Math.round(random() * 600_000);
	}
	return segments;
}

/** The same numbers, but for the last decimals. */
function expectSame(a: unknown, b: unknown, path = ""): void {
	if (typeof a === "number" && typeof b === "number") {
		if (Math.abs(a - b) > 0.1) expect(`${path}: ${a}`).toBe(`${path}: ${b}`);
	} else if (a && b && typeof a === "object" && typeof b === "object") {
		expect(Object.keys(a)).toEqual(Object.keys(b));
		for (const key of Object.keys(a))
			expectSame(
				(a as Record<string, unknown>)[key],
				(b as Record<string, unknown>)[key],
				`${path}.${key}`,
			);
	} else expect(a).toEqual(b);
}

describe("joining the segments of a session", () => {
	test("changes none of the sums, in any zone nor start of the day", () => {
		for (const [zone, dayStart, start] of [
			["America/Bogota", 0, "2026-03-01T03:20:11.123Z"],
			["Asia/Kathmandu", 4, "2026-03-01T21:40:00.000Z"],
			// The night the clocks change.
			["Europe/Madrid", 0, "2026-03-28T22:30:00.500Z"],
		] as const) {
			const segments = reading(Date.parse(start), 3 * 3600, start.length);
			const joined = joinSegments([], segments);
			expect(joined.length).toBeLessThan(segments.length / 50);
			const session = { id: "s", contentVersion: "1", mode: "automatic" };
			const summary = (rows: typeof joined) => {
				const { days, ...rest } = summarizeReading(
					rows.map((row) => ({ ...row, sessionId: "s" })),
					[session],
					zone,
					dayStart,
				);
				// The stretches are what is joined; their sums are what must hold.
				return {
					...rest,
					days: days.map(({ ranges, ...day }) => ({
						...day,
						ranges: ranges.reduce((sum, r) => sum + r.end - r.start, 0),
					})),
				};
			};
			const overview = (rows: typeof joined) =>
				summarizeOverview(
					rows.map((row) => ({
						...row,
						sessionId: "s",
						runId: "r",
						book: 0,
						medium: "reading" as const,
						characterCount: 100_000,
					})),
					[],
					zone,
					dayStart,
				);
			expectSame(summary(joined), summary(segments));
			expectSame(overview(joined), overview(segments));
		}
	});

	test("goes on from what was kept, whatever the size of each upload", () => {
		const segments = reading(Date.parse("2026-03-01T10:00:00Z"), 1000, 7);
		let kept = joinSegments([], []);
		for (let from = 0; from < segments.length; from += 10)
			kept = joinSegments(kept, segments.slice(from, from + 10));
		expect(kept).toEqual(joinSegments([], segments));
	});

	test("a pause, a jump and a declared session stay apart", () => {
		const joined = joinSegments(
			[],
			[
				segment(0, 1000, 0.1, 0.1),
				segment(1000, 2000, 0.1, 0.2),
				segment(2000, 2000, 0.2, 0.5, "jump"),
				segment(2000, 3000, 0.5, 0.5),
				segment(9000, 10_000, 0.5, 0.5),
			],
		);
		expect(joined.map(({ kind, seconds }) => [kind, seconds])).toEqual([
			["reading", 2],
			["jump", 0],
			["reading", 1],
			["reading", 1],
		]);
		expect(
			joinSegments(joined.slice(0, 1), [
				segment(2000, 3000, 0.2, 0.3, "manual"),
			]),
		).toHaveLength(2);
	});
});
