import "@nanahoshi/test-utils/setup-dom";

import { afterEach, expect, test } from "bun:test";
import { m } from "../../i18n/paraglide/messages";
import {
	getReaderTheme,
	type ReaderThemeColors,
	readerThemes,
} from "../../presentation/settings";

// React looks for the page when it loads, so the page has to be there before.
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { ReaderCustomThemeDialog } = await import("./reader-custom-theme");

afterEach(cleanup);

const mine: ReaderThemeColors = {
	fontColor: "rgba(1, 35, 69, 0.5)",
	backgroundColor: "oklch(0.21 0 0)",
	selectionFontColor: "rgb(255, 0, 10)",
	selectionBackgroundColor: "not a colour",
	hintFuriganaShadowColor: "oklch(70% 0.1 200 / 0.25)",
	hintFuriganaFontColor: "rgba(0, 0, 0, 0)",
	tooltipTextFontColor: "rgba(9, 9, 9, 1)",
};

function open(selectedTheme = "Mine") {
	const previews: ReaderThemeColors[] = [];
	const saved: unknown[][] = [];
	const view = render(
		<ReaderCustomThemeDialog
			theme={getReaderTheme("light-theme")}
			selectedTheme={selectedTheme}
			existingThemes={[...readerThemes.map(({ id }) => id), "Mine"]}
			customThemes={{ Mine: mine }}
			onSave={(...args) => saved.push(args)}
			onPreview={(colors) => previews.push(colors)}
			onClose={() => {}}
		/>,
	);
	const colour = (label: string) => {
		const swatch = view.getByLabelText(
			m["reader_settings.choose_color"]({ label }),
		);
		if (swatch.getAttribute("aria-expanded") === "false")
			fireEvent.click(swatch);
		const field = (name: string) =>
			view.getByLabelText(name) as HTMLInputElement;
		return {
			hex: field(m["reader_settings.hex_value"]({ label })),
			rgb: field(m["reader_settings.rgb_value"]({ label })),
			hue: field(m["reader_settings.hue"]({ label })),
		};
	};
	return { view, previews, saved, colour };
}

const write = (field: HTMLInputElement, value: string) =>
	fireEvent.change(field, { target: { value } });

test("each way of writing a colour is read", () => {
	const { colour, previews } = open();
	expect(previews).toEqual([mine]);
	const shown = (label: string) => {
		const { hex, rgb } = colour(label);
		return [hex.value, rgb.value];
	};
	expect(shown(m["reader_settings.text_color"]())).toEqual([
		"#012345",
		"1, 35, 69",
	]);
	expect(shown(m["reader_settings.page_color"]())).toEqual([
		"#181818",
		"24, 24, 24",
	]);
	expect(shown(m["reader_settings.furigana_shadow_color"]())).toEqual([
		"#40b1b7",
		"64, 177, 183",
	]);
	expect(shown(m["reader_settings.furigana_color"]())).toEqual([
		"#000000",
		"0, 0, 0",
	]);
});

test("a new colour keeps how see-through the old one was", () => {
	const { colour, previews, saved, view } = open();
	const text = colour(m["reader_settings.text_color"]());
	write(text.hex, "#FF8000");
	expect(previews.at(-1)).toEqual({
		...mine,
		fontColor: "rgba(255,128,0,0.5)",
	});
	write(text.rgb, "0, 128, 255");
	expect(text.hex.value).toBe("#0080ff");
	expect(previews.at(-1)?.fontColor).toBe("rgba(0,128,255,0.5)");
	fireEvent.keyDown(text.hue, { key: "ArrowRight", shiftKey: true });
	expect(previews.at(-1)?.fontColor).toBe("rgba(0,86,255,0.5)");
	write(colour(m["reader_settings.page_color"]()).hex, "#0a0b0c");
	fireEvent.click(view.getByText(m["common.save"]()));
	expect(saved).toEqual([
		[
			"Mine",
			{
				...mine,
				fontColor: "rgba(0,86,255,0.5)",
				backgroundColor: "rgba(10,11,12,1)",
			},
			"Mine",
		],
	]);
});

test("a colour half written changes nothing", () => {
	const { colour, previews } = open();
	const text = colour(m["reader_settings.text_color"]());
	for (const value of ["", "#", "#12", "#fff", "123456", "#12345g"])
		write(text.hex, value);
	for (const value of ["", "1, 2", "1, 2, 300", "1, 2, 3, 4", "a, b, c"])
		write(text.rgb, value);
	expect(previews).toEqual([mine]);
});

test("a new theme starts from the reader's own, or from another", () => {
	const { previews, view, saved } = open("");
	const { id: _id, ...own } = getReaderTheme("nanahoshi-theme");
	expect(previews).toEqual([own]);
	fireEvent.change(view.getByLabelText(m["reader_settings.start_from"]()), {
		target: { value: "Mine" },
	});
	expect(previews.at(-1)).toEqual(mine);
	fireEvent.click(view.getByText(m["common.save"]()));
	expect(saved).toEqual([]);
	fireEvent.change(
		view.getByPlaceholderText(m["reader_settings.theme_name_example"]()),
		{ target: { value: "Another" } },
	);
	fireEvent.click(view.getByText(m["common.save"]()));
	expect(saved).toEqual([["Another", mine, ""]]);
});
