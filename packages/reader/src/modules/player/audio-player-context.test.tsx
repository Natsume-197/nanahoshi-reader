import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, test } from "bun:test";
import type { ListeningUpdate, PlayerSource } from "./source";

const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { AudioPlayerProvider, useAudioPlayerActions } = await import(
	"./audio-player-context"
);

afterEach(cleanup);

const audiobook = {
	uuid: "book",
	title: "Book",
	filename: "book.mp3",
	cover: null,
	duration: 60,
	authors: [],
	narrators: [],
	chapters: [],
	audioFiles: [
		{ index: 0, duration: 20 },
		{ index: 1, duration: 40 },
	],
};

/** A player in the second file, 5 seconds into it. */
async function playing() {
	const saved: ListeningUpdate[] = [];
	const source: PlayerSource = {
		trackUrl: (_, index) => `https://audio.test/${index}`,
		loadProgress: async () => ({ currentTimeSeconds: 25 }),
		saveProgress: async (update) => void saved.push(update),
	};
	let actions: ReturnType<typeof useAudioPlayerActions> | undefined;
	function Take() {
		actions = useAudioPlayerActions();
		return null;
	}
	const { container, unmount } = render(
		<AudioPlayerProvider source={source}>
			<Take />
		</AudioPlayerProvider>,
	);
	await act(async () => actions?.loadAudiobook(audiobook, { autoplay: false }));
	const media = container.querySelector("audio") as HTMLAudioElement;
	let time = 5;
	Object.defineProperty(media, "currentTime", {
		get: () => time,
		set: (value) => {
			time = value;
		},
	});
	media.load = () => {
		time = 0;
	};
	await act(async () => {
		fireEvent.loadedMetadata(media);
		fireEvent.canPlay(media);
	});
	return { saved, unmount, stop: () => act(async () => actions?.stop()) };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

test("where it was is saved when it is closed", async () => {
	const { saved, stop } = await playing();
	await stop();
	await settled();
	expect(saved.at(-1)).toMatchObject({
		bookUuid: "book",
		currentTimeSeconds: 25,
		durationSeconds: 60,
	});
});

test("and also when the page around it goes away", async () => {
	const { saved, unmount } = await playing();
	unmount();
	await settled();
	expect(saved.at(-1)).toMatchObject({ currentTimeSeconds: 25 });
});

/** The page after a reload: the book is back in the player, paused. */
async function restored() {
	let arrive = () => {};
	const progress = new Promise<{ currentTimeSeconds: number }>((resolve) => {
		arrive = () => resolve({ currentTimeSeconds: 25 });
	});
	localStorage.setItem("audio-active-book", "book");
	const source: PlayerSource = {
		trackUrl: (_, index) => `https://audio.test/${index}`,
		loadProgress: () => progress,
		saveProgress: async () => {},
		getAudiobook: async () => audiobook,
	};
	let actions: ReturnType<typeof useAudioPlayerActions> | undefined;
	function Take() {
		actions = useAudioPlayerActions();
		return null;
	}
	const { container } = render(
		<AudioPlayerProvider source={source}>
			<Take />
		</AudioPlayerProvider>,
	);
	const media = container.querySelector("audio") as HTMLAudioElement;
	const state = { paused: true, ended: false, time: 0, src: "", loaded: 0 };
	Object.defineProperties(media, {
		paused: { get: () => state.paused },
		ended: { get: () => state.ended },
		readyState: { get: () => state.loaded },
		currentTime: {
			get: () => state.time,
			set: (value) => {
				state.time = value;
				state.ended = false;
			},
		},
		// As in a browser, another file stops the one that was playing.
		src: {
			get: () => state.src,
			set: (value) => {
				Object.assign(state, {
					src: value,
					paused: true,
					ended: false,
					time: 0,
					loaded: 0,
				});
			},
		},
	});
	media.play = async () => {
		state.paused = false;
		fireEvent.play(media);
	};
	await act(settled);
	return {
		state,
		progressArrives: () =>
			act(async () => {
				arrive();
				await settled();
			}),
		ready: () =>
			act(async () => {
				state.loaded = 4;
				fireEvent.loadedMetadata(media);
				fireEvent.canPlay(media);
			}),
		finish: () =>
			act(async () => {
				Object.assign(state, { paused: true, ended: true, time: 40 });
				fireEvent.ended(media);
				await settled();
			}),
		/** What the "Listen" button of an app does. */
		listen: () =>
			act(async () => {
				actions?.loadAudiobook(audiobook, { startTime: 25 });
				await settled();
			}),
	};
}

test("listening to the book that is there, paused, goes on from its place", async () => {
	const { state, progressArrives, ready, listen } = await restored();
	await progressArrives();
	await ready();
	expect(state).toMatchObject({ paused: true, time: 5 });
	await listen();
	expect(state).toMatchObject({
		paused: false,
		time: 5,
		src: "https://audio.test/1",
	});
});

test("also when its place has not arrived yet", async () => {
	const { state, progressArrives, ready, listen } = await restored();
	await listen();
	await progressArrives();
	await ready();
	expect(state).toMatchObject({
		paused: false,
		time: 5,
		src: "https://audio.test/1",
	});
});

test("and one that had finished starts again", async () => {
	const { state, progressArrives, ready, finish, listen } = await restored();
	await progressArrives();
	await ready();
	await finish();
	await listen();
	await ready();
	expect(state).toMatchObject({
		paused: false,
		time: 0,
		src: "https://audio.test/0",
	});
});

test("bringing the book back does not start it", async () => {
	const { state, progressArrives, ready } = await restored();
	await progressArrives();
	await ready();
	expect(state.paused).toBe(true);
});
