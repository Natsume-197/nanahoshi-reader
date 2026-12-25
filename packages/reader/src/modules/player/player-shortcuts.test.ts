import { describe, expect, test } from "bun:test";
import { resolvePlayerShortcut } from "./player-shortcuts";

describe("resolvePlayerShortcut", () => {
	test("does not reuse a key already handled by the reader", () => {
		expect(
			resolvePlayerShortcut(
				{ key: "ArrowRight", defaultPrevented: true },
				{ isExpanded: false },
			),
		).toBeNull();
	});

	test("Escape leaves the whole-screen player, wherever the focus is in it", () => {
		const layer = (sheet: boolean) => ({
			classList: { contains: () => sheet },
		});
		const press = (sheet: boolean, tagName = "BUTTON", isExpanded = true) =>
			resolvePlayerShortcut(
				{ key: "Escape", target: { tagName, closest: () => layer(sheet) } },
				{ isExpanded },
			);
		expect(press(true)).toBe("collapse");
		// A panel over it closes first, and so does what is being written.
		expect(press(false)).toBeNull();
		expect(press(true, "INPUT")).toBeNull();
		expect(press(true, "BUTTON", false)).toBeNull();
	});

	test("the keys work with the focus on the whole-screen player", () => {
		const target = (sheet: boolean) => ({
			tagName: "DIV",
			closest: () => ({ classList: { contains: () => sheet } }),
		});
		const space = (sheet: boolean) =>
			resolvePlayerShortcut(
				{ key: " ", target: target(sheet) },
				{ isExpanded: true },
			);
		expect(space(true)).toBe("toggle-play");
		expect(space(false)).toBeNull();
	});
});
