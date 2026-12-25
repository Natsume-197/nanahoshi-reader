import type { Page } from "playwright-core";
import { assert, type Check, type Kit } from "../kit";
import type {} from "../pages/read-listen";

/**
 * Following the narration: the sentence being read is the one marked, and it is
 * on the screen, in every layout and on every size of screen.
 */
const PLAYBACK = [
	"columns=1&ruby=true&playback=true",
	"columns=2&ruby=true&playback=true",
	"vertical=true&ruby=true&playback=true",
];
const LAYOUTS = [
	"columns=1",
	"columns=1&boundary=true&avoid=true",
	"columns=2&boundary=true&avoid=true",
	"vertical=true&boundary=true&avoid=true",
	"columns=1&boundary=true&avoid=false",
	"columns=2&boundary=true&avoid=false",
	"vertical=true&boundary=true&avoid=false",
	"columns=2",
	"vertical=true",
	"mode=scroll",
	"mode=scroll&vertical=true",
	"columns=1&delay=100",
	"columns=2&delay=100",
	"vertical=true&delay=100",
	"columns=1&packed=true",
	"columns=1&touch=true",
	"columns=2&touch=true",
	"vertical=true&touch=true",
	"columns=2&packed=true",
	"vertical=true&packed=true",
];
const half = Math.ceil(LAYOUTS.length / 2);
/** Each group in windows of its own, side by side: playing is mostly waiting. */
const GROUPS = {
	"while it plays": PLAYBACK.map((config) => [config]),
	"wherever it goes": [LAYOUTS.slice(0, half), LAYOUTS.slice(half)],
};

/**
 * The marked text is the narrated sentence and it can be seen. While it plays
 * the sentence is asked for each time: another one may have begun meanwhile.
 */
async function sentenceIsShown(page: Page, label: string, timeout = 2000) {
	try {
		await page.waitForFunction(
			() => {
				const ranges = [
					...(CSS.highlights.get("read-listen-active") ?? []),
				] as Range[];
				const text = ranges.map((range) => range.toString()).join("");
				const boxes = ranges
					.flatMap((range) => [...range.getClientRects()])
					.filter((box) => box.width > 0 && box.height > 0);
				// In pages it is the beginning of the sentence that must be seen, not
				// just its end on the page next to it.
				const candidates = document.querySelector(".book-content--paginated")
					? boxes.slice(0, 1)
					: boxes;
				return (
					text === window.fixture.expected &&
					candidates.some(
						(box) =>
							box.right > 0 &&
							box.left < innerWidth &&
							box.bottom > 0 &&
							box.top < innerHeight - 80,
					)
				);
			},
			undefined,
			{ timeout },
		);
	} catch {
		const state = await page.evaluate(() => ({
			narrated: window.fixture.expected,
			marked: (
				[...(CSS.highlights.get("read-listen-active") ?? [])] as Range[]
			).map((range) => ({
				text: range.toString(),
				box: range.getBoundingClientRect().toJSON(),
			})),
		}));
		throw new Error(
			`${label}: the sentence is not shown: ${JSON.stringify(state)}`,
		);
	}
}

async function touchReader(page: Page, dx: number, dy: number) {
	await page.evaluate(
		({ dx, dy }) => {
			const target = document.querySelector(".book-content p");
			if (!target) throw new Error("Missing reader paragraph");
			const start = new Touch({
				identifier: 1,
				target,
				clientX: 100,
				clientY: 100,
			});
			const end = new Touch({
				identifier: 1,
				target,
				clientX: 100 + dx,
				clientY: 100 + dy,
			});
			target.dispatchEvent(
				new TouchEvent("touchstart", {
					bubbles: true,
					cancelable: true,
					touches: [start],
					changedTouches: [start],
				}),
			);
			target.dispatchEvent(
				new PointerEvent("pointermove", {
					bubbles: true,
					pointerType: "touch",
					buttons: 1,
					movementX: dx,
					movementY: dy,
				}),
			);
			target.dispatchEvent(
				new TouchEvent("touchmove", {
					bubbles: true,
					cancelable: true,
					touches: [end],
					changedTouches: [end],
				}),
			);
			target.dispatchEvent(
				new TouchEvent("touchend", {
					bubbles: true,
					cancelable: true,
					touches: [],
					changedTouches: [end],
				}),
			);
		},
		{ dx, dy },
	);
}

async function goToSentence(page: Page, index: number) {
	await page.evaluate((index) => window.fixture.cue(index), index);
	await page.waitForFunction((index) => window.fixture.index === index, index);
}

async function follow(page: Page, url: string, config: string) {
	const viewport = page.viewportSize();
	if (!viewport) throw new Error("It needs a screen of a known size");
	const shown = (step: string) => sentenceIsShown(page, `${config}, ${step}`);
	await page.goto(`${url}?${config}`);
	await page.waitForFunction(() => Boolean(window.fixture));
	await shown("on opening");

	if (config.includes("playback")) {
		await page.evaluate(() => window.fixture.play());
		const deadline = Date.now() + 25_000;
		let last = -1;
		while (!(await page.evaluate(() => window.fixture.audio?.ended))) {
			if (Date.now() > deadline)
				throw new Error(`${config}: the audio did not finish`);
			await page.waitForTimeout(80);
			const index = await page.evaluate(() => window.fixture.index);
			if (index === last) continue;
			last = index;
			await shown(`playing sentence ${index}`);
			if (!(await page.evaluate(() => window.fixture.following)))
				throw new Error(`${config}: it stopped following by itself`);
		}
		if (last < 62)
			throw new Error(`${config}: it never got to the second chapter`);
		await shown("when the audio ended");
	}

	if (config.includes("touch")) {
		await touchReader(page, 2, 1);
		await page.waitForTimeout(50);
		if (!(await page.evaluate(() => window.fixture.following)))
			throw new Error(`${config}: resting a finger stopped following`);
	}
	// Sentences in a row go over several pages and into the next chapter.
	for (const index of config.includes("packed") || config.includes("boundary")
		? [...Array.from({ length: 64 }, (_, index) => index), 0]
		: [1, 6, 15, 30, 31, 32, 33, 256, 263, 32, 288, 0]) {
		await goToSentence(page, index);
		await shown(`at sentence ${index}`);
	}
	await page.evaluate(() => window.fixture.replace());
	await page.waitForTimeout(100);
	await shown("after the chapter was drawn again");
	await page.evaluate(() => window.fixture.reenter());
	await page.waitForFunction(() => window.fixture.entry === 1);
	await shown("after leaving and coming back");
	for (const index of [263, 32, 288, 6, 0]) {
		await goToSentence(page, index);
		await page.waitForTimeout(10);
	}
	await page.waitForTimeout(200);
	await shown("after jumping around quickly");
	await goToSentence(page, 263);
	await shown("far into the book");
	const turns =
		viewport.width === 1280 && config === "mode=scroll&vertical=true" ? 5 : 1;
	for (let turn = 0; turn < turns; turn++) {
		await page.setViewportSize({
			width: viewport.height,
			height: viewport.width,
		});
		await page.waitForTimeout(250);
		await shown("with the screen turned");
		await page.setViewportSize(viewport);
		await page.waitForTimeout(250);
		await shown("with the screen turned back");
	}
	if (config.includes("touch")) {
		// Vertical pages turn with horizontal swipes too, from right to left.
		await touchReader(page, config.includes("vertical=true") ? 80 : -80, 0);
		await page.waitForFunction(() => !window.fixture.following, undefined, {
			timeout: 1000,
		});
		await page.evaluate(() => window.fixture.resume());
		await page.waitForFunction(() => window.fixture.following);
		await shown("following again after turning the page by hand");
	}
}

const screens = [
	{ width: 360, height: 640 },
	{ width: 390, height: 844 },
	{ width: 844, height: 390 },
	{ width: 768, height: 1024 },
	{ width: 1280, height: 900 },
];

const address = ({ pages }: Kit) => `${pages}/read-listen.html`;

export const readListen: Check[] = [
	...screens.flatMap((viewport) => {
		const phone = Math.min(viewport.width, viewport.height) < 600;
		const device = {
			viewport,
			reducedMotion: "reduce" as const,
			isMobile: phone,
			hasTouch: phone,
			deviceScaleFactor: phone ? 2 : 1,
		};
		const size = `${viewport.width}×${viewport.height}`;
		return Object.entries(GROUPS).map(
			([when, windows]): Check => ({
				name: `read-listen: the narrated sentence is on screen ${when} (${size})`,
				async run(kit) {
					await Promise.all(
						windows.map(async (configs) => {
							// Not a tab: the browser stops drawing the ones behind.
							const context = await kit.browser.newContext(device);
							const crashes: string[] = [];
							context.on("weberror", (error) =>
								crashes.push(error.error().message),
							);
							try {
								const page = await context.newPage();
								for (const config of configs)
									await follow(page, address(kit), config);
								assert(
									!crashes.length,
									`The page broke: ${crashes.join(" | ")}`,
								);
							} finally {
								await context.close();
							}
						}),
					);
				},
			}),
		);
	}),
	{
		name: "read-listen: a chapter that takes long to arrive is still marked",
		device: {
			viewport: { width: 390, height: 844 },
			reducedMotion: "reduce",
		},
		async run(kit) {
			for (const config of [
				"columns=1",
				"columns=2",
				"vertical=true",
				"mode=scroll",
				"mode=scroll&vertical=true",
			])
				for (const index of [0, 263]) {
					await kit.page.goto(
						`${address(kit)}?delay=800&cue=${index}&${config}`,
					);
					await kit.page.waitForFunction(() => Boolean(window.fixture));
					await sentenceIsShown(kit.page, `${config}, ${index}`, 3000);
				}
		},
	},
];
