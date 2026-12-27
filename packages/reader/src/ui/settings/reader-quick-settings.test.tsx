import "@nanahoshi/test-utils/setup-dom";

import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { ComponentProps } from "react";
import type { ReaderPresentation } from "../../presentation/reader-presentation";
import {
	defaultReaderSettings,
	getReaderTheme,
	type ReaderSettings,
} from "../../presentation/settings";
import { defaultVisualReaderSettings } from "../../presentation/visual-settings";

const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { setLocale } = await import("../../i18n/paraglide/runtime");

const { constrainQuickSettingsDialogOffset, ReaderQuickSettings } =
	await import("./reader-quick-settings");

const presentation: ReaderPresentation = {
	readAs: "text",
	resolvedAs: "text",
	textLayout: "scroll",
	visualLayout: "single-page",
	contentKind: "text",
	renderer: "text-scroll",
	supportsVisual: false,
};

function renderPanel(
	onClose: () => void,
	isMobile = false,
	overrides: {
		profilesConflict?: boolean;
		onResolveProfilesConflict?: (choice: "local" | "remote") => void;
		presentation?: ReaderPresentation;
		settings?: ReaderSettings;
		onManualSavingChange?: (manual: boolean) => void;
		onChange?: (patch: Partial<ReaderSettings>) => void;
		profiles?: Array<{
			id: string;
			name: string;
			settings: ReaderSettings;
		}>;
		onProfileCreate?: (name: string) => void;
		onProfileRename?: (id: string, name: string) => void;
		onProfileDuplicate?: (id: string) => void;
		onProfileDelete?: (id: string) => void;
		modules?: ComponentProps<typeof ReaderQuickSettings>["modules"];
	} = {},
) {
	const panelSettings = overrides.settings ?? defaultReaderSettings;
	return render(
		<ReaderQuickSettings
			profilesConflict={overrides.profilesConflict}
			onResolveProfilesConflict={overrides.onResolveProfilesConflict}
			onManualSavingChange={overrides.onManualSavingChange ?? (() => {})}
			open
			presentation={overrides.presentation ?? presentation}
			visualSettings={defaultVisualReaderSettings}
			settings={panelSettings}
			theme={getReaderTheme(panelSettings.theme, {})}
			customThemes={{}}
			profiles={
				overrides.profiles ?? [
					{ id: "default", name: "Default", settings: defaultReaderSettings },
				]
			}
			activeProfileId="default"
			isMobile={isMobile}
			modules={overrides.modules}
			onProfileSwitch={() => {}}
			onProfileCreate={overrides.onProfileCreate ?? (() => {})}
			onProfileRename={overrides.onProfileRename ?? (() => {})}
			onProfileDuplicate={overrides.onProfileDuplicate ?? (() => {})}
			onProfileDelete={overrides.onProfileDelete ?? (() => {})}
			onCustomThemeSave={() => {}}
			onCustomThemeDelete={() => {}}
			onCustomThemePreview={() => {}}
			onCustomThemePreviewCancel={() => {}}
			onChange={overrides.onChange ?? (() => {})}
			onVisualSettingsChange={() => {}}
			onPresentationChange={() => {}}
			onClose={onClose}
		/>,
	);
}

beforeEach(() => {
	setLocale("en", { reload: false });
	Object.defineProperty(window, "innerWidth", {
		configurable: true,
		value: 1024,
	});
	Object.defineProperty(window, "innerHeight", {
		configurable: true,
		value: 768,
	});
});

afterEach(cleanup);

describe("a module with a section of its own", () => {
	for (const mobile of [false, true])
		test(`is after the reader's sections, even with one of their names (${mobile})`, () => {
			const panel = renderPanel(() => {}, mobile, {
				modules: [
					{ id: "text", name: "Our words", icon: <i />, rows: <p>A row</p> },
				],
			});
			const list = panel
				.getByRole("heading", { name: "Settings" })
				.closest("section") as HTMLElement;
			expect(
				[...list.querySelectorAll("button")].map((one) => one.textContent),
			).toEqual(["Visual", "Text", "Layout", "Behaviour", "Our words"]);
			expect(panel.queryByText("A row")).toBeNull();

			fireEvent.click(panel.getByRole("button", { name: "Our words" }));
			panel.getByText("A row");
			expect(panel.queryByText("Text size")).toBeNull();
			fireEvent.click(
				panel.getByRole("button", { name: "Back to settings categories" }),
			);
			fireEvent.click(panel.getByRole("button", { name: "Text" }));
			expect(panel.queryByText("A row")).toBeNull();
		});
});

describe("ReaderQuickSettings desktop dialog", () => {
	for (const mobile of [false, true]) {
		test(`offers explicit sync conflict choices without changing settings automatically (${mobile})`, () => {
			const resolve = mock(() => {});
			const panel = renderPanel(() => {}, mobile, {
				profilesConflict: true,
				onResolveProfilesConflict: resolve,
			});
			expect(panel.getByRole("status").textContent).toContain("another device");
			expect(resolve).not.toHaveBeenCalled();
			fireEvent.click(panel.getByRole("button", { name: "Keep my changes" }));
			expect(resolve).toHaveBeenLastCalledWith("local");
			fireEvent.click(
				panel.getByRole("button", { name: "Use synced changes" }),
			);
			expect(resolve).toHaveBeenLastCalledWith("remote");
		});
	}

	test("keeps a dragged window inside the viewport", () => {
		expect(
			constrainQuickSettingsDialogOffset(
				{ x: 900, y: -500 },
				{ x: 0, y: 0 },
				{ left: 224, right: 800, top: 48, bottom: 720 },
				{ width: 1024, height: 768 },
			),
		).toEqual({ x: 208, y: -32 });
	});

	test("keeps background clicks available without closing", () => {
		const onClose = mock(() => {});
		const backgroundButton = document.createElement("button");
		const onBackgroundClick = mock(() => {});
		backgroundButton.addEventListener("click", onBackgroundClick);
		document.body.append(backgroundButton);
		renderPanel(onClose);

		fireEvent.click(backgroundButton);

		expect(onBackgroundClick).toHaveBeenCalledTimes(1);
		expect(onClose).not.toHaveBeenCalled();
	});

	test("tracks pointer movement directly on the floating window", () => {
		const panel = renderPanel(() => {});
		const dialog = panel.getByRole("dialog", { name: "Reader settings" });
		const moveButton = panel.getByRole("button", {
			name: /Move settings window/,
		}) as HTMLButtonElement;
		dialog.getBoundingClientRect = () =>
			({ left: 224, right: 800, top: 48, bottom: 720 }) as DOMRect;
		moveButton.setPointerCapture = () => {};

		fireEvent.pointerDown(moveButton, {
			button: 0,
			clientX: 300,
			clientY: 100,
			isPrimary: true,
			pointerId: 1,
		});
		fireEvent.pointerMove(moveButton, {
			clientX: 340,
			clientY: 120,
			pointerId: 1,
		});

		expect((dialog as HTMLElement).style.transform).toContain("-50% + 40px");
		expect((dialog as HTMLElement).style.transform).toContain("-50% + 20px");
	});

	test("offers a keyboard path for repositioning and centering", () => {
		const panel = renderPanel(() => {});
		const surface = panel.container.ownerDocument.querySelector(
			"[data-reader-overlay]",
		) as HTMLDivElement;
		surface.getBoundingClientRect = () =>
			({ left: 224, right: 800, top: 48, bottom: 720 }) as DOMRect;
		const moveButton = panel.getByRole("button", {
			name: /Move settings window/,
		});
		const dialog = panel.getByRole("dialog", { name: "Reader settings" });

		fireEvent.keyDown(moveButton, { key: "ArrowRight" });
		expect((dialog as HTMLElement).style.transform).toContain("-50% + 8px");
		fireEvent.keyDown(moveButton, { key: "Home" });
		expect((dialog as HTMLElement).style.transform).toContain("-50% + 0px");
	});

	test("opens at its content height and returns to it after collapsing", () => {
		const panel = renderPanel(() => {});
		const dialog = panel.getByRole("dialog", { name: "Reader settings" });
		const surface = dialog as HTMLElement;
		surface.getBoundingClientRect = () => {
			const width = Number.parseFloat(surface.style.width) || 576;
			const height = Number.parseFloat(surface.style.height) || 672;
			return {
				left: 224,
				right: 224 + width,
				top: 48,
				bottom: 48 + height,
				width,
				height,
			} as DOMRect;
		};

		fireEvent.click(
			panel.getByRole("button", { name: "Collapse settings window" }),
		);

		expect(surface.dataset.collapsed).toBe("true");
		expect(surface.style.height).toBe("44px");
		expect(panel.queryByRole("button", { name: "Add" })).toBeNull();

		fireEvent.click(
			panel.getByRole("button", { name: "Expand settings window" }),
		);

		expect(surface.dataset.collapsed).toBeUndefined();
		expect(surface.style.height).toBe("auto");
		expect(surface.dataset.autoSize).toBe("true");
		expect(panel.getByRole("button", { name: "Add" })).toBeTruthy();
	});

	test("keeps a hand-resized height through collapse and expand", () => {
		const panel = renderPanel(() => {});
		const surface = panel.getByRole("dialog", {
			name: "Reader settings",
		}) as HTMLElement;
		expect(surface.style.height).toBe("auto");
		surface.getBoundingClientRect = () => {
			const width = Number.parseFloat(surface.style.width) || 480;
			const height = Number.parseFloat(surface.style.height) || 400;
			return {
				left: 224,
				right: 224 + width,
				top: 48,
				bottom: 48 + height,
				width,
				height,
			} as DOMRect;
		};
		fireEvent.keyDown(
			panel.getByRole("button", { name: /Resize settings window/ }),
			{ key: "ArrowDown" },
		);
		expect(surface.dataset.autoSize).toBeUndefined();
		expect(surface.style.height).toBe("408px");

		fireEvent.click(
			panel.getByRole("button", { name: "Collapse settings window" }),
		);
		fireEvent.click(
			panel.getByRole("button", { name: "Expand settings window" }),
		);
		expect(surface.style.height).toBe("408px");
	});

	test("resizes directly from the bottom-right handle", () => {
		const panel = renderPanel(() => {});
		const dialog = panel.getByRole("dialog", { name: "Reader settings" });
		const resizeButton = panel.getByRole("button", {
			name: /Resize settings window/,
		}) as HTMLButtonElement;
		expect(resizeButton.querySelectorAll("path")).toHaveLength(2);
		dialog.getBoundingClientRect = () =>
			({
				left: 224,
				right: 800,
				top: 48,
				bottom: 720,
				width: 576,
				height: 672,
			}) as DOMRect;
		resizeButton.setPointerCapture = () => {};

		fireEvent.pointerDown(resizeButton, {
			button: 0,
			clientX: 800,
			clientY: 720,
			isPrimary: true,
			pointerId: 2,
		});
		fireEvent.pointerMove(resizeButton, {
			clientX: 880,
			clientY: 740,
			pointerId: 2,
		});

		expect((dialog as HTMLElement).style.width).toBe("656px");
		expect((dialog as HTMLElement).style.height).toBe("692px");
		expect((dialog as HTMLElement).style.transform).toContain("-50% + 40px");
		expect((dialog as HTMLElement).style.transform).toContain("-50% + 10px");
	});

	test("offers a keyboard path for resizing", () => {
		const panel = renderPanel(() => {});
		const dialog = panel.getByRole("dialog", { name: "Reader settings" });
		dialog.getBoundingClientRect = () =>
			({
				left: 224,
				right: 800,
				top: 48,
				bottom: 720,
				width: 576,
				height: 672,
			}) as DOMRect;
		const resizeButton = panel.getByRole("button", {
			name: /Resize settings window/,
		});

		fireEvent.keyDown(resizeButton, { key: "ArrowRight" });

		expect((dialog as HTMLElement).style.width).toBe("584px");
		expect((dialog as HTMLElement).style.transform).toContain("-50% + 4px");
	});

	test("creates a named profile from an explicit form", () => {
		const onProfileCreate = mock(() => {});
		const panel = renderPanel(() => {}, false, { onProfileCreate });

		fireEvent.click(panel.getByRole("button", { name: "Add" }));
		const input = panel.getByRole("textbox", { name: "Profile name" });
		expect(input.closest('[data-slot="popover-content"]')).toBeTruthy();
		fireEvent.change(input, {
			target: { value: "Night reading" },
		});
		fireEvent.click(panel.getByRole("button", { name: "Create" }));

		expect(onProfileCreate).toHaveBeenCalledWith("Night reading");
		expect(panel.queryByRole("textbox", { name: "Profile name" })).toBeNull();
	});

	test("renames a profile with visible save and cancel actions", () => {
		const onProfileRename = mock(() => {});
		const panel = renderPanel(() => {}, false, { onProfileRename });

		fireEvent.click(panel.getByRole("button", { name: "Manage" }));
		fireEvent.click(panel.getByRole("menuitem", { name: "Rename" }));
		const input = panel.getByRole("textbox", { name: "Profile name" });
		expect(input.closest('[data-slot="popover-content"]')).toBeTruthy();
		fireEvent.change(input, { target: { value: "Focused" } });
		fireEvent.click(panel.getByRole("button", { name: "Save" }));

		expect(onProfileRename).toHaveBeenCalledWith("default", "Focused");
	});

	test("duplicates the active profile from the manage menu", () => {
		const onProfileDuplicate = mock(() => {});
		const panel = renderPanel(() => {}, false, { onProfileDuplicate });

		fireEvent.click(panel.getByRole("button", { name: "Manage" }));
		fireEvent.click(panel.getByRole("menuitem", { name: "Duplicate" }));

		expect(onProfileDuplicate).toHaveBeenCalledWith("default");
	});

	test("confirms before deleting a profile", () => {
		const onProfileDelete = mock(() => {});
		const panel = renderPanel(() => {}, false, {
			onProfileDelete,
			profiles: [
				{ id: "default", name: "Default", settings: defaultReaderSettings },
				{ id: "night", name: "Night", settings: defaultReaderSettings },
			],
		});

		fireEvent.change(
			panel.getByRole("combobox", { name: "Active reading profile" }),
			{ target: { value: "night" } },
		);
		fireEvent.click(panel.getByRole("button", { name: "Manage" }));
		fireEvent.click(panel.getByRole("menuitem", { name: "Delete" }));
		expect(onProfileDelete).not.toHaveBeenCalled();
		expect(
			panel.getByRole("dialog", { name: "Delete “Default”?" }),
		).toBeTruthy();
		expect(panel.getByText(/This action cannot be undone/)).toBeTruthy();

		fireEvent.click(panel.getByRole("button", { name: "Delete profile" }));
		expect(onProfileDelete).toHaveBeenCalledWith("default");
	});
});
