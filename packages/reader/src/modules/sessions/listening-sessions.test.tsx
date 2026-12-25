import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, spyOn, test } from "bun:test";
import type { SessionUpload } from "@nanahoshi/sessions/model";
import type { ReadingSessionsSource } from "@nanahoshi/sessions/source";
import { listeningSessions } from "./listening-sessions";

const { act, cleanup, render } = await import("@testing-library/react");

afterEach(() => {
	cleanup();
	localStorage.clear();
});

const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

function setup(mode: "automatic" | "off") {
	const sent: SessionUpload[] = [];
	const source = {
		worksOffline: true,
		preferences: async () => ({ mode, idleMinutes: 5 }),
		sync: async (upload: SessionUpload) => {
			sent.push(structuredClone(upload));
			return { runId: "00000000-0000-4000-8000-000000000001" };
		},
	} as unknown as ReadingSessionsSource;
	let mono = 0;
	let tick = () => {};
	spyOn(performance, "now").mockImplementation(() => mono);
	spyOn(globalThis, "setInterval").mockImplementation(((run: () => void) => {
		tick = run;
		return 0;
	}) as unknown as typeof setInterval);
	const Follower = listeningSessions({ source });
	let time = 100;
	const show = (active: boolean, bookUuid = "book") => (
		<Follower
			bookUuid={bookUuid}
			active={active}
			getPlaybackState={() => ({
				currentTime: time,
				duration: 1000,
				playbackRate: 2,
			})}
		/>
	);
	return {
		sent,
		show,
		/** Plays at twice the speed. */
		play: (seconds: number) =>
			act(async () => {
				for (let second = 0; second < seconds; second++) {
					tick();
					mono += 1000;
					time += 2;
				}
				tick();
			}),
	};
}

test("what is played is sent as listening, in the time it really took", async () => {
	const { sent, show, play } = setup("automatic");
	const { rerender, unmount } = render(show(true));
	await act(settled);
	await play(20);
	rerender(show(false));
	await play(5);
	unmount();
	await settled();
	const last = sent.at(-1);
	expect(last).toMatchObject({
		bookUuid: "book",
		state: "finished",
		durationSeconds: 1000,
	});
	const heard = new Map(
		sent.flatMap(({ segments }) =>
			segments.map((segment) => [segment.id, segment] as const),
		),
	);
	expect([...heard.values()].every(({ kind }) => kind === "listening")).toBe(
		true,
	);
	const milliseconds = [...heard.values()].reduce(
		(total, { startedAt, endedAt }) =>
			total + Date.parse(endedAt) - Date.parse(startedAt),
		0,
	);
	expect(Math.round(milliseconds / 1000)).toBe(20);
});

test("nothing is counted for those who do not want it", async () => {
	const { sent, show, play } = setup("off");
	render(show(true));
	await act(settled);
	await play(20);
	expect(sent).toEqual([]);
});
