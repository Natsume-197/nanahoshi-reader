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
