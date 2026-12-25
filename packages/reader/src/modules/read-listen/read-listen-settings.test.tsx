import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, mock, test } from "bun:test";
import {
	defaultReaderSettings,
	getReaderTheme,
} from "../../presentation/settings";
import type { OpenBook } from "../../reader-module";

const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { ReadListenSettings } = await import("./read-listen-settings");

afterEach(cleanup);

function show(renderer: OpenBook["renderer"]) {
	const changeSettings = mock(() => {});
	const view = render(
		<ReadListenSettings
			theme={getReaderTheme(defaultReaderSettings.theme)}
			renderer={renderer}
			settings={defaultReaderSettings}
			changeSettings={changeSettings}
		/>,
	);
	return { view, changeSettings };
}

test("offers line-by-line audio only sentence by sentence", () => {
	const { view, changeSettings } = show("text-focus");
	const row = view.getByText("Line-by-line audio (VN)").closest("div");
	const on = Array.from(row?.querySelectorAll("button") ?? []).find(
		(button) => button.textContent === "On",
	);
	if (!on) throw new Error("Missing line playback toggle");
	fireEvent.click(on);
	expect(changeSettings).toHaveBeenCalledWith({
		focusPauseAudioAfterLine: true,
	});

	cleanup();
	expect(
		show("text-scroll").view.queryByText("Line-by-line audio (VN)"),
	).toBeNull();
});

test("offers highlighting the sentence or the word in every layout", () => {
	const { view, changeSettings } = show("text-scroll");
	fireEvent.click(view.getByRole("button", { name: "Word" }));
	expect(changeSettings).toHaveBeenCalledWith({
		readListenHighlightMode: "word",
	});
});
