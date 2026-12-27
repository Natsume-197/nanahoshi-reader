import type { Locator, Page } from "playwright-core";
import type { ReaderApp, ReaderView } from "../../../../packages/reader/app";
import { narrated, narration, novel, small } from "../books";
import {
	assert,
	type BookFile,
	type Check,
	eventually,
	filePicker,
	openSettings,
	setFlow,
	showMenu,
	waitForBook,
} from "../kit";

declare global {
	interface Window {
		/** In e2e/somebody/index.html. */
		start(options?: object): void;
		reader: ReaderApp;
		views: ReaderView[];
		heard: unknown[][];
	}
}

/** The whole web in a page of somebody else's: neither changes the other. */

const BOXES = "[data-nanahoshi]";
const shelf = (page: Page) => page.getByRole("heading", { name: "Library" });

async function add(page: Page, files: BookFile[]) {
	await filePicker(page).setInputFiles(files);
	await page.getByRole("status").waitFor({ state: "detached" });
}

const open = (page: Page, title: string) =>
	page.getByRole("listitem").filter({ hasText: title }).click();

async function exit(page: Page) {
	await showMenu(page);
	await page.getByRole("button", { name: "Exit reader" }).click();
	await shelf(page).waitFor();
}

const lastView = (page: Page) => page.evaluate(() => window.views.at(-1));

/** Everything the browser knows of how some elements look, one by one. */
const looks = (page: Page, elements: string) =>
	page.evaluate((elements) => {
		const parts = ["", "::before", "::after", "::marker", "::selection"];
		return [...document.querySelectorAll(elements)].map((element) => ({
			who: `${element.localName}.${(element.getAttribute("class") ?? "").slice(0, 40)}`,
			parts: parts.map((part) => {
				const style = getComputedStyle(element, part || undefined);
				const values: Record<string, string> = {};
				// Of Tailwind, for itself: inside they have another name.
				for (const name of style)
					if (!name.startsWith("--"))
						values[name] = style.getPropertyValue(name);
				return values;
			}),
		}));
	}, elements);
type Looks = Awaited<ReturnType<typeof looks>>;

function assertSameLooks(before: Looks, after: Looks = [], what = "") {
	assert(
		before.length === after.length && before.length > 0,
		`${what}: ${before.length} elements, and then ${after.length}`,
	);
	const different = before.flatMap(({ who, parts }, index) =>
		parts.flatMap((values, part) =>
			Object.entries(values).flatMap(([name, value]) => {
				const now = after[index]?.parts[part]?.[name]?.replaceAll(
					"nanahoshi-",
					"",
				);
				return now === value ? [] : `${who} ${part} ${name}: ${value} → ${now}`;
			}),
		),
	);
	assert(
		!different.length,
		`${what} looks different:\n${different.slice(0, 30).join("\n")}`,
	);
}

/** Nothing moves any more, nor is about to. */
async function settled(page: Page) {
	await page.evaluate(() => document.fonts.ready);
	for (let still = 0; still < 3; ) {
		await page.waitForTimeout(80);
		const moving = await page.evaluate(
			() =>
				document
					.getAnimations()
					.filter(
						({ playState, effect }) =>
							playState === "running" &&
							effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY,
					).length,
		);
		still = moving ? 0 : still + 1;
	}
}

/** What the reader could leave in the page. */
const traces = (page: Page) =>
	page.evaluate(() => ({
		elements: [...document.body.children].map(({ outerHTML }) =>
			outerHTML.slice(0, 60),
		),
		attributes: [document.documentElement, document.body].flatMap((element) =>
			[...element.attributes].flatMap(({ name, value }) =>
				value ? `${name}=${value}` : [],
			),
		),
		color: getComputedStyle(document.documentElement).getPropertyValue(
			"--background",
		),
	}));

type Visit = (
	page: Page,
	look: (what: string) => Promise<void>,
) => Promise<void>;
const VISITS: [string, Visit][] = [
	[
		"the shelf",
		async (page, look) => {
			await look("The shelf");
			await page.getByRole("button", { name: "Options for “雪国”" }).click();
			await page.getByRole("menuitem").first().waitFor();
			await look("A menu");
		},
	],
	[
		"a book",
		async (page, look) => {
			await open(page, "雪国");
			await waitForBook(page);
			await look("A book");
			await openSettings(page, "Text");
			await look("The settings");
		},
	],
];

export const insideAPage: Check[] = [
	...VISITS.map(
		([name, visit]): Check => ({
			name: `inside: the styles of the page do not change ${name}`,
			ownWeb: true,
			sameVersions: true,
			async run({ page, web, somebody, picture }) {
				const books = [small("雪国", [90, 30, 30]), narrated];
				const see = async (place: string, elements: string) => {
					const seen = new Map<string, Looks>();
					await page.goto(place);
					await add(page, books);
					await shelf(page).waitFor();
					if (place === somebody) await picture(`${name} inside a page`);
					// What is above it moves some of it, but nothing else.
					await page.addStyleTag({
						content: `#top, #end { display: none !important }
							/* Its own page is as tall as the window, and not a column. */
							${BOXES} { --app-height: 100dvh }
							${BOXES} > main { min-width: 0 !important }`,
					});
					await visit(page, async (what) => {
						await settled(page);
						seen.set(what, await looks(page, elements));
					});
					return seen;
				};
				const own = await see(web, "body *:not(#root, script)");
				const inside = await see(somebody, `${BOXES} *`);
				for (const [what, before] of own)
					assertSameLooks(before, inside.get(what), what);
			},
		}),
	),
	{
		name: "inside: it does not change the page, and leaves without a trace",
		ownWeb: true,
		async run({ page, somebody, picture }) {
			const THEIRS = "html, body, #top, #top *, #end, #end *";
			await page.goto(`${somebody}#wait`);
			const [before, clean] = [await looks(page, THEIRS), await traces(page)];
			const assertSame = async (what: string) => {
				await page.mouse.move(640, 600);
				await settled(page);
				// The page is longer now, and nothing else.
				const height =
					/^(height|block-size|perspective-origin|transform-origin)$/;
				const now = await looks(page, THEIRS);
				for (const [index, { parts }] of now.entries())
					if (index < 2)
						for (const name of Object.keys(parts[0] ?? {}))
							if (height.test(name) && before[index]?.parts[0])
								(parts[0] as Record<string, string>)[name] = before[index]
									.parts[0][name] as string;
				assertSameLooks(before, now, `The page, with ${what},`);
			};
			await page.evaluate(() => window.start());
			await add(page, [novel, narrated]);
			await shelf(page).waitFor();
			await assertSame("the shelf");

			await page.getByRole("button", { name: "Options for “夜の駅”" }).click();
			await page.getByRole("menuitem", { name: "Remove" }).click();
			await page.getByRole("dialog").waitFor();
			await picture("inside a page, a question");
			await page.keyboard.press("Escape");
			await page.getByRole("dialog").waitFor({ state: "detached" });
			await assertSame("a question answered");

			await open(page, "夜の駅");
			await waitForBook(page);
			assert(
				!(await page.locator("#top").isVisible()),
				"The page does not know that a book is open",
			);
			for (const flow of ["Continuous", "Pages"] as const)
				await setFlow(page, flow);
			await page.keyboard.press("Escape");
			await exit(page);
			await assertSame("a book closed");

			await open(page, "夜の駅");
			await waitForBook(page);
			await page.evaluate(() => {
				window.reader.unmount();
				document.body.classList.remove("reading");
			});
			const left = await traces(page);
			assert(
				JSON.stringify(left) === JSON.stringify(clean),
				`It left ${JSON.stringify(left)} instead of ${JSON.stringify(clean)}`,
			);
		},
	},
	{
		name: "inside: the page knows what is open, and changes its light and language",
		ownWeb: true,
		async run({ page, somebody }) {
			await page.goto(somebody);
			await add(page, [novel, narrated]);
			const start = await lastView(page);
			assert(
				start?.title === "Reader" && !start.reading && start.color === null,
				`On the shelf it says ${JSON.stringify(start)}`,
			);
			await open(page, "夜の駅");
			await waitForBook(page);
			const book = await lastView(page);
			assert(
				book?.title === "夜の駅" && book.reading && book.color,
				`With a book it says ${JSON.stringify(book)}`,
			);
			assert(
				(await page.title()) === "夜の駅" && /\?book=/.test(page.url()),
				`The tab is ${await page.title()} in ${page.url()}`,
			);
			await page.reload();
			await waitForBook(page);
			await page.goBack();
			await shelf(page).waitFor();
			assert(!(await lastView(page))?.reading, "It still says it is reading");

			const paper = () =>
				page
					.locator(BOXES)
					.first()
					.evaluate((box) => getComputedStyle(box).backgroundColor);
			const library = () =>
				page.locator("main").evaluate((main) => {
					const { width, height } = main.getBoundingClientRect();
					const { fontFamily } = getComputedStyle(main);
					return { width, height, fontFamily };
				});
			const small = await library();
			assert(
				small.height < 700 && small.fontFamily.startsWith('"Geist'),
				`By itself it is ${JSON.stringify(small)}`,
			);
			await page.addStyleTag({
				content: `#reader { width: 1400px; min-height: 800px; display: flex; flex-direction: column }
					${BOXES} { --app-font: serif; --app-width: 90% }`,
			});
			const given = await library();
			assert(
				given.height === 800 &&
					given.width === 1260 &&
					given.fontFamily === "serif",
				`In what it was given it is ${JSON.stringify(given)}`,
			);
			const left = (what: Locator) =>
				what.evaluate((element) => element.getBoundingClientRect().x);
			const title = await left(shelf(page));
			await page.getByRole("link", { name: "Statistics" }).click();
			const inner = await left(
				page.getByRole("heading", { name: "Statistics", level: 1 }),
			);
			assert(
				title === inner,
				`The shelf starts at ${title} and what opens from it at ${inner}`,
			);
			await page.getByRole("link", { name: "Library" }).click();
			await shelf(page).waitFor();
			await page.addStyleTag({
				content: `${BOXES} { --background: rgb(1, 2, 3) }
					[data-nanahoshi="dark"] { --background: rgb(4, 5, 6) }`,
			});
			assert(
				(await paper()) === "rgb(1, 2, 3)",
				"It ignores the page's colour",
			);
			await page.evaluate(() => window.reader.update({ dark: true }));
			assert((await paper()) === "rgb(4, 5, 6)", "It stays light");
			await page.evaluate(() => window.reader.update({ language: "es-MX" }));
			await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
			assert(
				(await paper()) === "rgb(4, 5, 6)",
				"The language put the light back",
			);
			await page.evaluate(() => window.reader.update({ dark: false }));
			assert((await paper()) === "rgb(1, 2, 3)", "It stays dark");
		},
	},
	{
		name: "inside: a router that takes its time has the last word",
		ownWeb: true,
		async run({ page, somebody }) {
			await page.goto(`${somebody}#wait`);
			await page.evaluate(() => {
				let steps = 0;
				window.start({
					navigate: async (
						search: string,
						{ state, replace }: { state: object | null; replace: boolean },
					) => {
						await new Promise((resolve) => setTimeout(resolve, 120));
						history[replace ? "replaceState" : "pushState"](
							{ ...state, step: ++steps },
							"",
							search || location.pathname,
						);
					},
				});
			});
			const step = () => page.evaluate(() => history.state?.step);
			await add(page, [novel, narrated]);
			for (const way of ["button", "Back", "button"]) {
				const before = await page.evaluate(() => history.length);
				await open(page, "夜の駅");
				await waitForBook(page);
				assert(await step(), "The router did not write the address");
				assert(/\?book=/.test(page.url()), `It is in ${page.url()}`);
				if (way === "Back") await page.goBack();
				else await exit(page);
				await shelf(page).waitFor();
				const url = new URL(page.url());
				assert(url.search === "", `The shelf is in ${url.search}`);
				const now = await page.evaluate(() => history.length);
				assert(now <= before + 1, `The history grew from ${before} to ${now}`);
			}
			await page.getByRole("link", { name: "Statistics" }).click();
			await page
				.getByRole("heading", { name: "Statistics", level: 1 })
				.waitFor();
			await page.getByRole("link", { name: "Library" }).click();
			await shelf(page).waitFor();
		},
	},
	{
		name: "inside: whoever takes it away takes the sound too, and can put it back",
		ownWeb: true,
		async run({ page, somebody }) {
			await page.goto(somebody);
			await page.evaluate(() => {
				// Not all of them are in the page.
				const play = HTMLMediaElement.prototype.play;
				const played = new Set<HTMLMediaElement>();
				HTMLMediaElement.prototype.play = function () {
					played.add(this);
					return play.call(this);
				};
				Object.assign(window, { played });
			});
			const sounding = () =>
				page.evaluate(
					() =>
						[
							...(window as unknown as { played: Set<HTMLMediaElement> })
								.played,
						].filter(({ paused }) => !paused).length,
				);
			await add(page, [narrated, ...narration]);
			await waitForBook(page);
			await showMenu(page);
			await page
				.locator("[data-reader-header]")
				.getByRole("button", { name: /listen/i })
				.first()
				.click();
			const dock = page.locator(".read-listen-player-dock");
			await dock.getByRole("button", { name: "Play", exact: true }).click();
			await eventually(sounding, (now) => now === 1, "It does not sound");
			await page.evaluate(() => {
				window.reader.unmount();
				document.body.classList.remove("reading");
			});
			await eventually(sounding, (now) => now === 0, "It goes on sounding");
			await page.evaluate(() => {
				history.replaceState(null, "", location.pathname);
				window.start();
			});
			await shelf(page).waitFor();
			await open(page, "朗読");
			await waitForBook(page);
		},
	},
	{
		name: "inside: a dictionary of the page hears where the tapped word is",
		ownWeb: true,
		device: { viewport: { width: 390, height: 844 }, hasTouch: true },
		async run({ page, somebody }) {
			await page.goto(`${somebody}#wait`);
			await page.evaluate(() => {
				window.heard = [];
				window.start({
					dictionary: {
						name: "Somebody's words",
						panel: () => ({
							hear({ type, sentence, offset, range, background }: never) {
								if (type !== "reader:sentence") return;
								const word = (range as (a: number, b: number) => Range)(
									offset,
									(offset as number) + 1,
								);
								const { x, y, width, height } = word.getBoundingClientRect();
								window.heard.push([
									(sentence as string)[offset],
									`${word}`,
									{ x, y, width, height },
									background,
								]);
							},
						}),
					},
				});
			});
			await add(page, [novel]);
			await waitForBook(page);
			const find = () =>
				page.evaluate(() => {
					const walker = document.createTreeWalker(
						document.querySelector("[data-reader-renderer]") as Element,
						NodeFilter.SHOW_TEXT,
					);
					while (walker.nextNode()) {
						const node = walker.currentNode as Text;
						const at = node.data.indexOf("駅");
						const range = document.createRange();
						if (at < 0 || !node.parentElement) continue;
						range.setStart(node, at);
						range.setEnd(node, at + 1);
						const { x, y, width, height } = range.getBoundingClientRect();
						const [cx, cy] = [x + width / 2, y + height / 2];
						const top = document.elementFromPoint(cx, cy);
						if (top && node.parentElement.contains(top))
							return { x: cx, y: cy };
					}
				});
			// A slow computer is still laying the page out when the book is there.
			let before = "";
			const letter = await eventually(
				async () => {
					const now = await find();
					const isStill = JSON.stringify(now) === before;
					before = JSON.stringify(now);
					await page.waitForTimeout(150);
					return isStill ? now : undefined;
				},
				Boolean,
				"The word is not on the first page, or does not stand still",
			);
			assert(letter, "The word is not on the first page");
			await page.touchscreen.tap(letter.x, letter.y);
			const [character, text, box, background] = (await eventually(
				() => page.evaluate(() => window.heard[0]),
				Boolean,
				"Nobody was asked",
			)) as [string, string, Record<string, number>, string];
			assert(character === "駅" && text === "駅", `Asked for ${character}`);
			const { x = 0, y = 0, width = 0, height = 0 } = box;
			assert(
				letter.x > x &&
					letter.x < x + width &&
					letter.y > y &&
					letter.y < y + height,
				`The word is somewhere else: ${JSON.stringify(box)}`,
			);
			assert(CSS_COLOR.test(background), `The colour is ${background}`);
			await page.keyboard.press("Escape");
			await openSettings(page, "Somebody's words");
		},
	},
];
const CSS_COLOR = /^(#|rgb|oklch|hsl)/;
