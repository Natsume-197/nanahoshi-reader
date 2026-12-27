import type { Browser, BrowserContext, Page } from "playwright-core";

/** What a check gets: a page nobody else uses, with its own storage. */
export interface Kit {
	browser: Browser;
	context: BrowserContext;
	page: Page;
	/** The reader's own web, as it is published. */
	web: string;
	/** Pages that only exist for these checks, under `e2e/pages`. */
	pages: string;
	/** A page of somebody else's, with the web inside: `e2e/somebody`. */
	somebody: string;
	/** Where to leave pictures, when somebody asked for them. */
	picture(name: string): Promise<void>;
}

export interface Check {
	name: string;
	run(kit: Kit): Promise<void>;
	/** Of what is only in its own web: installing it, making a text follow… */
	ownWeb?: boolean;
	/** It compares two builds: the package makes one with newer dependencies. */
	sameVersions?: boolean;
	/** It tries things that the policy of the web forbids. */
	forbidden?: boolean;
	/** How its browser looks; a desktop in English by default. */
	device?: Parameters<Browser["newContext"]>[0];
}

export function assert(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(message);
}

export async function eventually<T>(
	read: () => Promise<T>,
	matches: (value: T) => boolean,
	message: string,
	timeoutMs = 12_000,
): Promise<T> {
	const deadline = Date.now() + timeoutMs;
	let lastValue: T | undefined;
	while (Date.now() < deadline) {
		try {
			lastValue = await read();
			if (matches(lastValue)) return lastValue;
		} catch {
			// The book may be between two layouts.
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`${message}. Last value: ${JSON.stringify(lastValue)}`);
}

export interface BookFile {
	name: string;
	mimeType: string;
	buffer: Buffer;
}

export const bookFile = (name: string, bytes: Uint8Array): BookFile => ({
	name,
	mimeType: "",
	buffer: Buffer.from(bytes),
});

/** The one that adds files; each book also has its own, for its audio. */
export const filePicker = (page: Page) =>
	page.locator('input[type="file"]').first();

/** Leaves files over the page, as somebody dragging them would. */
export async function drop(page: Page, files: BookFile[]) {
	const data = await page.evaluateHandle(
		(files) => {
			const transfer = new DataTransfer();
			for (const { name, base64 } of files) {
				const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
				transfer.items.add(new File([bytes], name));
			}
			return transfer;
		},
		files.map(({ name, buffer }) => ({
			name,
			base64: buffer.toString("base64"),
		})),
	);
	await page.dispatchEvent("body", "dragover", { dataTransfer: data });
	await page.getByText("Drop to add").waitFor();
	await page.dispatchEvent("body", "drop", { dataTransfer: data });
}

/** Opens a file from the start page, as somebody would. */
export async function openFile(
	{ page, web }: Kit,
	file: BookFile,
	renderer?: Renderer,
) {
	await page.goto(web);
	await filePicker(page).setInputFiles(file);
	await waitForBook(page, renderer);
}

export type Renderer =
	| "text-scroll"
	| "text-paginated"
	| "text-focus"
	| "visual"
	| "pdf";

export async function waitForBook(page: Page, renderer?: Renderer) {
	await page
		.locator(
			renderer
				? `[data-reader-renderer="${renderer}"]`
				: "[data-reader-renderer]",
		)
		.first()
		.waitFor({ timeout: 20_000 });
}

export interface Progress {
	current: number;
	total: number;
	percent: number;
}

export const readProgress = (page: Page): Promise<Progress> =>
	page.locator("[data-reader-progress]").evaluate((footer) => ({
		current: Number(footer.getAttribute("data-reader-progress-current")),
		total: Number(footer.getAttribute("data-reader-progress-total")),
		percent: Number(footer.getAttribute("data-reader-progress-percent")),
	}));

export const waitForProgress = (page: Page) =>
	eventually(
		() => readProgress(page),
		(progress) => Number.isFinite(progress.current) && progress.total > 0,
		"The reader does not say where it is",
	);

export function assertNear(
	before: Progress,
	after: Progress,
	label: string,
	maximumDelta = 8,
) {
	assert(
		Math.abs(before.percent - after.percent) <= maximumDelta,
		`${label} drifted from ${before.percent.toFixed(2)}% to ${after.percent.toFixed(2)}%`,
	);
}

export async function showMenu(page: Page) {
	const bar = page.locator("[data-reader-header]:not([inert])");
	// A PDF brings it and takes it away by itself while it moves.
	await eventually(
		async () => {
			if (!(await bar.isVisible()))
				await page
					.getByRole("button", { name: "Show reader menu" })
					.click({ timeout: 1000 });
			return bar.isVisible();
		},
		Boolean,
		"The menu did not open",
	);
}

export async function hideMenu(page: Page) {
	const hide = page.getByRole("button", { name: "Hide reader menu" });
	if (await hide.isVisible()) await hide.click();
}

const settingsPanel = (page: Page) =>
	page.locator(
		'[aria-labelledby="reader-quick-settings-title"],[aria-labelledby="reader-quick-settings-window-title"]',
	);

/** The panel, with the list of its sections. */
export async function listSettings(page: Page) {
	const panel = settingsPanel(page);
	if (!(await panel.isVisible())) {
		await showMenu(page);
		await page.getByRole("button", { name: "Open Quick Settings" }).click();
		await panel.waitFor();
	}
	const back = panel.getByRole("button", {
		name: "Back to settings categories",
	});
	if (await back.isVisible()) await back.click();
	return panel;
}

/** One of the reader's sections, or the one of a module. */
export async function openSettings(page: Page, section: string) {
	const panel = await listSettings(page);
	await panel.getByRole("button", { name: section, exact: true }).click();
	return panel;
}

export async function closeSettings(page: Page) {
	await page.keyboard.press("Escape");
	await settingsPanel(page).waitFor({ state: "hidden" });
	await hideMenu(page);
}

export const FLOWS = {
	Continuous: "text-scroll",
	Pages: "text-paginated",
	Focus: "text-focus",
} as const;

export async function setFlow(page: Page, flow: keyof typeof FLOWS) {
	const panel = await openSettings(page, "Layout");
	await panel.getByRole("button", { name: flow, exact: true }).click();
	await waitForBook(page, FLOWS[flow]);
}

export async function setOrientation(
	page: Page,
	orientation: "Horizontal" | "Vertical",
) {
	const panel = await openSettings(page, "Text");
	await panel
		.locator('fieldset[aria-label="Text orientation"]')
		.getByRole("button", { name: orientation })
		.click();
	await waitForBook(page);
}

const book = (page: Page) => page.locator("main.reader-route-content");

export async function wheel(page: Page, deltas: number[]) {
	const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
	await page.mouse.move(width / 2, height / 2);
	for (const delta of deltas) await page.mouse.wheel(0, delta);
	await page.waitForTimeout(300);
}

/** Scrolls by hand, as dragging the bar does: the reader hears the wheel first. */
export async function scrollBy(page: Page, pixels: number) {
	await wheel(page, [120, -120]);
	await book(page).evaluate((element, pixels) => {
		element.scrollTop += pixels;
	}, pixels);
	await wheel(page, [10, -10]);
}

export async function scrollTo(page: Page, fraction: number) {
	await scrollBy(
		page,
		await book(page).evaluate(
			(element, fraction) =>
				(element.scrollHeight - element.clientHeight) * fraction -
				element.scrollTop,
			fraction,
		),
	);
}

/** A finger dragged across the middle of the screen; Chromium only. */
export async function swipe(page: Page, dx: number, dy: number) {
	const cdp = await page.context().newCDPSession(page);
	const viewport = page.viewportSize();
	assert(viewport, "A swipe needs a screen of a known size");
	const x = viewport.width / 2 - dx / 2;
	const y = viewport.height / 2 - dy / 2;
	const touch = (type: string, touchPoints: { x: number; y: number }[]) =>
		cdp.send("Input.dispatchTouchEvent", { type, touchPoints } as never);
	await touch("touchStart", [{ x, y }]);
	for (let step = 1; step <= 8; step++)
		await touch("touchMove", [
			{ x: x + (dx * step) / 8, y: y + (dy * step) / 8 },
		]);
	await touch("touchEnd", []);
	await cdp.detach();
	await page.waitForTimeout(400);
}
