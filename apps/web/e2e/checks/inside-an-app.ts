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

/** Says what it was asked, and which word it is: the character and the next. */
const DICTIONARY = `<!doctype html><body><p id="asked"></p><script>
	addEventListener("message", ({ data, source, origin }) => {
		if (data.type !== "reader:sentence") return;
		const { id, sentence, offset } = data;
		asked.textContent = sentence + "|" + sentence[offset];
		source.postMessage({ type: "reader:word", id, start: offset, end: offset + 1 }, origin);
	});
	parent.postMessage({ type: "reader:ready" }, "*");
</script>`;

export const insideAnApp: Check[] = [
	...[
		{ screen: "computer", device: undefined },
		{
			screen: "phone",
			device: { viewport: { width: 390, height: 844 }, hasTouch: true },
		},
	].map(
		({ screen, device }): Check => ({
			name: `app: a tapped word opens in the page of a dictionary (${screen})`,
			device,
			async run(kit) {
				const { page, pages, picture } = kit;
				await page.route("**/dictionary.html", (route) =>
					route.fulfill({ contentType: "text/html", body: DICTIONARY }),
				);
				await openApp(kit, {
					id: `dictionary-${screen}`,
					// Another origin, as it is in real life.
					dictionary: `${pages.replace("127.0.0.1", "localhost")}/dictionary.html`,
				});
				await setFlow(page, "Pages");
				await closeSettings(page);
				const panel = page.getByRole("region", { name: "Dictionary" });
				const asked = page.frameLocator("iframe").locator("#asked");
				/** A character of the text that nothing covers. */
				const character = (last: boolean) =>
					page.evaluate((last) => {
						const book = document.querySelector("[data-reader-renderer]");
						const walker = document.createTreeWalker(
							book as Element,
							NodeFilter.SHOW_TEXT,
						);
						const found = [];
						while (walker.nextNode()) {
							const node = walker.currentNode as Text;
							if (node.parentElement?.closest("rt, rp")) continue;
							const at = node.data.search(/\p{Script=Han}/u);
							if (at < 0) continue;
							const range = document.createRange();
							range.setStart(node, at);
							range.setEnd(node, at + 1);
							const box = range.getBoundingClientRect();
							const x = box.left + box.width / 2;
							const y = box.top + box.height / 2;
							if (!box.width || !node.parentElement) continue;
							const top = document.elementFromPoint(x, y);
							if (top && node.parentElement.contains(top))
								found.push({ x, y, text: node.data[at] as string });
						}
						return last ? found.at(-1) : found[0];
					}, last);

				await panel.waitFor({ state: "detached" });
				for (const last of [true, false]) {
					const target = await character(last);
					assert(target, "There is no character to tap");
					const before = await readProgress(page);
					await page.mouse.click(target.x, target.y);
					await asked.getByText(`|${target.text}`).waitFor();
					const sentence = (await asked.textContent())?.split("|")[0] ?? "";
					assert(
						sentence.includes(target.text) && !/。./.test(sentence),
						`It is not one sentence: ${sentence}`,
					);
					const marked = await page.evaluate(() =>
						[...(CSS.highlights.get("reader-word") ?? [])].map(String).join(),
					);
					assert(marked === target.text, `It marked "${marked}"`);
					const box = await panel.boundingBox();
					assert(box, "There is no panel");
					assert(
						target.x < box.x ||
							target.x > box.x + box.width ||
							target.y < box.y ||
							target.y > box.y + box.height,
						"The panel covers the word",
					);
					assert(
						(await readProgress(page)).current === before.current,
						"The same tap also moved the book",
					);
					await picture(`dictionary-${screen}-${last ? "last" : "first"}`);
					await panel.getByRole("button", { name: "Close" }).click();
					await panel.waitFor({ state: "hidden" });
				}
				assert(
					!(await page.evaluate(() => CSS.highlights.has("reader-word"))),
					"The word is still marked",
				);
			},
		}),
	),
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
