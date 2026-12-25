import type { Page } from "playwright-core";
import { novel } from "../books";
import {
	assert,
	assertNear,
	type Check,
	closeSettings,
	eventually,
	type Kit,
	readProgress,
	scrollTo,
	setFlow,
	setOrientation,
	showMenu,
	waitForBook,
	waitForProgress,
} from "../kit";

async function openApp({ page, pages }: Kit, query: Record<string, string>) {
	await page.goto(
		`${pages}/app.html?${new URLSearchParams({ file: novel.name, ...query })}`,
	);
	await waitForBook(page);
	await waitForProgress(page);
}

/** Where one of the known words is on the screen, and how many are marked. */
const markedWords = (page: Page) =>
	page.evaluate(() => {
		const ranges = [...(CSS.highlights.get("known-words") ?? [])] as Range[];
		const boxes = ranges
			.filter((range) => range.startContainer.isConnected)
			.map((range) => ({
				word: range.toString(),
				box: range.getBoundingClientRect(),
			}))
			.filter(
				({ box }) =>
					box.width > 0 &&
					box.left > 60 &&
					box.right < innerWidth - 60 &&
					box.top > 60 &&
					box.bottom < innerHeight - 60,
			);
		return {
			lost: ranges.filter((range) => !range.startContainer.isConnected).length,
			visible: boxes.map(({ word, box }) => ({
				word,
				x: box.left + box.width / 2,
				y: box.top + box.height / 2,
			})),
		};
	});

export const insideAnApp: Check[] = [
	...(["Continuous", "Pages", "Focus"] as const).map(
		(flow): Check => ({
			name: `app: a module from outside reads and marks the text (${flow})`,
			async run(kit) {
				const { page } = kit;
				await openApp(kit, { words: "", id: `words-${flow}` });
				for (const orientation of ["Horizontal", "Vertical"] as const) {
					if (flow === "Focus" && orientation === "Vertical") continue;
					await setFlow(page, flow);
					await setOrientation(page, orientation);
					await closeSettings(page);
					// One sentence at a time: past the chapter's title and number.
					if (flow === "Focus")
						for (let tap = 0; tap < 2; tap++) {
							await page.mouse.click(1000, 840);
							await page.waitForTimeout(400);
						}
					const marked = await eventually(
						() => markedWords(page),
						({ lost, visible }) => lost === 0 && visible.length > 0,
						`${orientation}: no word of the page is marked`,
					);
					await kit.picture(`words-${flow}-${orientation}`);
					const target = marked.visible.at(-1);
					assert(target, "There is no word to tap");
					const before = await readProgress(page);
					await page.mouse.click(target.x, target.y);
					await page
						.getByRole("status", { name: "Word" })
						.getByText(target.word, { exact: true })
						.waitFor();
					const tapped = await page.evaluate(() =>
						[...(CSS.highlights.get("tapped-word") ?? [])].map(String),
					);
					assert(
						tapped.join() === target.word,
						`It marked "${tapped}" and not "${target.word}"`,
					);
					// The tap was the module's: the reader did nothing else with it.
					assert(
						(await readProgress(page)).current === before.current,
						"The same tap also moved the book",
					);
					assert(
						await page
							.getByRole("button", { name: "Show reader menu" })
							.isVisible(),
						"The same tap also opened the menu",
					);
				}
			},
		}),
	),
	{
		name: "app: another device resumes where the first one stopped",
		async run(kit) {
			const { page, browser } = kit;
			await openApp(kit, { id: "two-devices" });
			await setFlow(page, "Continuous");
			await closeSettings(page);
			await scrollTo(page, 0.5);
			const read = await eventually(
				() => readProgress(page),
				({ percent }) => percent > 30 && percent < 90,
				"The book did not move to its middle",
			);
			await showMenu(page);
			await page.getByRole("button", { name: "Exit reader" }).click();
			await page.getByRole("heading", { name: "The app's library" }).waitFor();

			const other = await browser.newContext({ locale: "en-US" });
			try {
				const second = await other.newPage();
				await openApp({ ...kit, page: second }, { id: "two-devices" });
				const resumed = await eventually(
					() => readProgress(second),
					({ current }) => current > 0,
					"The other device started from the beginning",
				);
				assertNear(read, resumed, "The other device", 5);
			} finally {
				await other.close();
			}
		},
	},
	{
		name: "app: a book already downloaded opens without the network",
		async run(kit) {
			const { page } = kit;
			await openApp(kit, { id: "cached" });
			await setFlow(page, "Continuous");
			await closeSettings(page);
			await page.waitForTimeout(1_000);
			let downloads = 0;
			await page.route("**/books/**", (route) => {
				downloads++;
				return route.abort("internetdisconnected");
			});
			await page.reload();
			await waitForBook(page, "text-scroll");
			await eventually(
				() =>
					page
						.locator('[data-reader-renderer="text-scroll"]')
						.evaluate((book) => book.textContent?.trim().length ?? 0),
				(length) => length > 200,
				"The saved book did not show its text",
				20_000,
			);
			assert(downloads === 0, `It was asked for again ${downloads} times`);
		},
	},
];
