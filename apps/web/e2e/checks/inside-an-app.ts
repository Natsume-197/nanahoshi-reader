import type { Page } from "playwright-core";
import { comic, novel, paper } from "../books";
import {
	assert,
	assertNear,
	type Check,
	closeSettings,
	eventually,
	type Kit,
	listSettings,
	openSettings,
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

/** A character of the text that nothing covers: the first there is, or the last. */
const character = (page: Page, last: boolean) =>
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

/** It knows three words, and learns one when it is told. */
const COLOURS = `<!doctype html><body><script>
	const KEYS = { 雨: 1, 傘: 2, 駅: 3 };
	const asked = [], keys = new Set();
	let learnt = false, reader;
	const paint = () => reader.source.postMessage({ type: "reader:marks", marks: [
		{ color: "#5eead4", keys: learnt ? [2] : [1, 2] }, { color: "#f87171", keys: [3] },
		{ color: "red; } body { display: none", keys: [1] },
	] }, reader.origin);
	addEventListener("message", (event) => {
		reader = event;
		const { type, id, sentences } = event.data;
		if (type === "reader:keys") { for (const key of event.data.keys) keys.add(key); paint(); }
		if (type !== "reader:text") return;
		asked.push(sentences);
		// The first time it fails.
		const words = asked.length > 1 && sentences.map((text) =>
			[...text.matchAll(/[雨傘駅]/gu)].flatMap(({ index, 0: word }) => [index, index + 1, KEYS[word]]));
		setTimeout(() => event.source.postMessage({ type: "reader:words", id, words: words || undefined }, event.origin), 30);
	});
	parent.postMessage({ type: "reader:ready" }, "*");
	parent.postMessage({ type: "reader:colors" }, "*");
</script>`;

/** The coloured words that can be seen, by colour, and the seen ones without. */
const colours = (page: Page) =>
	page.evaluate(() => {
		const seen = (range: AbstractRange) => {
			const live = document.createRange();
			live.setStart(range.startContainer, range.startOffset);
			live.setEnd(range.endContainer, range.endOffset);
			const box = live.getBoundingClientRect();
			return (
				range.startContainer.isConnected &&
				box.width > 0 &&
				box.right > 0 &&
				box.left < innerWidth &&
				box.bottom > 0 &&
				box.top < innerHeight &&
				live.toString()
			);
		};
		const of = (name: string) =>
			[...(CSS.highlights.get(name) ?? [])].flatMap((r) => seen(r) || []);
		let words = 0;
		const book = document.querySelector("[data-reader-renderer]") as Element;
		const walker = document.createTreeWalker(book, NodeFilter.SHOW_TEXT);
		while (walker.nextNode()) {
			const node = walker.currentNode as Text;
			for (const { index } of node.data.matchAll(/[雨傘駅]/gu))
				if (
					seen(
						new StaticRange({
							startContainer: node,
							startOffset: index,
							endContainer: node,
							endOffset: index + 1,
						}),
					)
				)
					words++;
		}
		const [fresh, learning] = [of("reader-mark-0"), of("reader-mark-1")];
		return {
			fresh: [...new Set(fresh)].sort().join(""),
			learning: [...new Set(learning)].join(""),
			missing: words - fresh.length - learning.length,
		};
	});

export const insideAnApp: Check[] = [
	...(["Continuous", "Pages", "Focus"] as const).map(
		(flow): Check => ({
			name: `app: a dictionary colours the words of the book (${flow})`,
			async run(kit) {
				const { page, pages } = kit;
				await page.route("**/dictionary.html", (route) =>
					route.fulfill({
						contentType: "text/html; charset=utf-8",
						body: COLOURS,
					}),
				);
				const open = () =>
					openApp(kit, {
						id: `colours-${flow}`,
						dictionary: `${pages.replace("127.0.0.1", "localhost")}/dictionary.html`,
					});
				const asked = () => {
					const frame = page.frames().find((one) => one !== page.mainFrame());
					assert(frame, "There is no dictionary");
					return frame.evaluate<string[][]>("asked");
				};
				const painted = () =>
					eventually(
						() => colours(page),
						({ fresh, learning, missing }) =>
							fresh + learning !== "" && missing === 0,
						"Not every word on screen has its colour",
					);
				await open();
				await setFlow(page, flow);
				await closeSettings(page);
				const offer = page.getByRole("region", { name: "Colour new words" });
				await offer.waitFor();
				await page.waitForTimeout(300);
				assert((await asked()).length === 0, "It sent the text before a yes");
				await offer.getByRole("button", { name: "Colour them" }).click();
				// One sentence at a time: past the chapter's title and number.
				const pastTheTitle = async () => {
					for (let tap = 0; tap < 2 && flow === "Focus"; tap++) {
						await page.mouse.click(1000, 840);
						await page.waitForTimeout(400);
					}
				};
				await pastTheTitle();
				await painted();
				await kit.picture(`colours-${flow}`);

				// The rest of the book is asked for without going there, once.
				const all = await eventually(
					async () => (await asked()).slice(1).flat(),
					(all) => all.some((text) => text.includes("8章の40番目")),
					"It did not ask for the whole book",
				);
				assert(
					new Set(all).size === all.length,
					"It asked twice for the same sentence",
				);
				await page.waitForTimeout(700);
				const before = (await asked()).length;
				if (flow === "Continuous") await scrollTo(page, 0.7);
				else {
					await showMenu(page);
					await page.getByRole("button", { name: "Contents" }).click();
					await page.getByText("第6章").last().click();
					await page.waitForTimeout(400);
					await pastTheTitle();
				}
				await painted();
				assert(
					(await asked()).length === before,
					"The next chapter had to be asked for",
				);
				if (flow === "Continuous") {
					await setOrientation(page, "Vertical");
					await closeSettings(page);
					await scrollTo(page, 0.3);
					await painted();
					await kit.picture("colours-vertical");
				}

				// The dictionary changes its mind: a word was learnt.
				const frame = page.frames().find((one) => one !== page.mainFrame());
				await frame?.evaluate("learnt = true, paint()");
				await eventually(
					() => colours(page),
					({ fresh }) => !fresh.includes("雨"),
					"The learnt word still has its colour",
				);

				// The next time it is all there, and nothing is asked.
				await open();
				await eventually(
					() => colours(page),
					({ fresh, learning }) => fresh + learning !== "",
					"The colours did not come back",
				);
				await page.waitForTimeout(500);
				assert((await asked()).length === 0, "It asked for the book again");
				assert(!(await offer.isVisible()), "It asked again for permission");

				await openSettings(page, "Dictionary");
				await page
					.getByRole("group", { name: "Colour new words" })
					.getByRole("button", { name: "Off" })
					.click();
				await closeSettings(page);
				assert(
					await page.evaluate(
						() =>
							![...CSS.highlights.keys()].some((name) =>
								name.startsWith("reader-mark"),
							),
					),
					"Without colours, there are colours",
				);
			},
		}),
	),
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
				await panel.waitFor({ state: "detached" });
				for (const last of [true, false]) {
					const target = await character(page, last);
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
	{
		name: "app: a dictionary of the app shows its own card next to the word",
		device: { viewport: { width: 390, height: 844 }, hasTouch: true },
		async run(kit) {
			const { page, picture } = kit;
			await openApp(kit, { id: "card", card: "" });
			await setFlow(page, "Pages");
			await closeSettings(page);
			await page.getByRole("button", { name: "Colour them" }).click();
			const card = page.getByRole("dialog", { name: "Card" });
			const menu = page.locator("[data-reader-header]:not([inert])");
			const marked = () =>
				page.evaluate(() =>
					[...(CSS.highlights.get("reader-word") ?? [])].map(String).join(),
				);
			for (const last of [true, false]) {
				const target = await character(page, last);
				assert(target, "There is no character to tap");
				await page.touchscreen.tap(target.x, target.y);
				await card.getByText(`|${target.text}`).waitFor();
				const box = await card.boundingBox();
				assert(box, "There is no card");
				const apart = Math.max(
					box.y - target.y,
					target.y - (box.y + box.height),
				);
				assert(
					apart > 0 && apart < 40,
					`The card is ${apart} pixels away from the word`,
				);
				assert((await marked()) === target.text, `It marked ${await marked()}`);
			}
			await picture("card");

			// Between the letters, in the middle: it would open the menu.
			const beside = await page.evaluate(() => {
				const range = document.createRange();
				range.selectNodeContents(
					document.querySelector("[data-reader-renderer]") as Element,
				);
				const lines = [...range.getClientRects()].filter(
					({ height }) => height < 100,
				);
				const x = innerWidth / 2;
				for (let y = 200; y < innerHeight - 200; y += 4)
					if (
						!lines.some(
							(line) =>
								x > line.left - 4 &&
								x < line.right + 4 &&
								y > line.top - 4 &&
								y < line.bottom + 4,
						)
					)
						return { x, y };
			});
			assert(beside, "There are letters everywhere");
			await page.touchscreen.tap(beside.x, beside.y);
			await card.waitFor({ state: "detached" });
			await page.waitForTimeout(300);
			assert((await marked()) === "", "The word is still marked");
			assert(!(await menu.isVisible()), "The same tap also opened the menu");
			await page.touchscreen.tap(beside.x, beside.y);
			await menu.waitFor();
			await page.touchscreen.tap(beside.x, beside.y);
			await menu.waitFor({ state: "detached" });

			const target = await character(page, false);
			assert(target, "There is no character to tap");
			for (const leave of ["Escape", "ArrowRight"]) {
				await page.touchscreen.tap(target.x, target.y);
				await card.waitFor();
				await page.keyboard.press(leave);
				await card.waitFor({ state: "detached" });
				assert((await marked()) === "", `After ${leave} there is a mark`);
			}

			// The same messages as a page in a panel, so it colours the words too.
			await eventually(
				() => colours(page),
				({ fresh, learning, missing }) =>
					fresh + learning !== "" && missing === 0,
				"Not every word on screen has its colour",
			);
			const sentences = await page.evaluate(() => window.sentences?.flat());
			assert(sentences?.length, "It was not asked for the words");

			// Closing the book takes the card away.
			const again = await character(page, false);
			assert(again, "There is no character to tap");
			await showMenu(page);
			await page.getByRole("button", { name: "Exit reader" }).click();
			await page.getByRole("heading", { name: "The app's library" }).waitFor();
			assert(!(await card.isVisible()), "The card stayed without its book");
		},
	},
	{
		name: "app: a dictionary has its own section in the settings",
		async run(kit) {
			const { page, picture } = kit;
			const open = (book: string) =>
				page.goto(
					`${kit.pages}/app.html?${new URLSearchParams({ file: book, id: `section-${book}`, card: "" })}`,
				);
			const seen = (fresh: string, learning: string, what: string) =>
				eventually(
					() => colours(page),
					(now) =>
						Boolean(now.fresh) === Boolean(fresh) &&
						Boolean(now.learning) === Boolean(learning),
					what,
				);
			const turn = (row: string, to: "On" | "Off") =>
				page
					.getByRole("group", { name: row })
					.getByRole("button", { name: to, exact: true })
					.click();
			await open(novel.name);
			await waitForBook(page);
			await waitForProgress(page);
			await setFlow(page, "Pages");
			const layout = await openSettings(page, "Layout");
			assert(
				!(await layout.getByText("Look words up").isVisible()),
				"Its rows are still among the ones of the layout",
			);
			await closeSettings(page);
			await page.getByRole("button", { name: "Colour them" }).click();
			await seen("new", "learning", "There are no colours");
			await listSettings(page);
			await picture("section-list");
			const panel = await openSettings(page, "Our words");
			for (const row of ["Look words up", "Colour new", "New", "Learning"])
				await panel.getByText(row).first().waitFor();
			await picture("section");

			await turn("Learning", "Off");
			await seen("new", "", "A colour cannot be turned off alone");
			// It is remembered.
			await open(novel.name);
			await waitForBook(page);
			await seen("new", "", "The colour came back by itself");
			await openSettings(page, "Our words");
			await turn("Learning", "On");
			await seen("new", "learning", "The colour did not come back");

			await turn("Colour new words", "Off");
			await seen("", "", "There are colours when nobody wants them");
			assert(
				!(await panel.getByText("Learning").isVisible()),
				"Without colours, it still explains them",
			);
			await turn("Colour new words", "On");
			await seen("new", "learning", "The colours did not come back");

			// There are no words to touch in pictures or in a PDF.
			for (const book of [comic, paper]) {
				await open(book.name);
				await waitForBook(page);
				const list = await listSettings(page);
				await list.getByRole("button", { name: "Visual" }).waitFor();
				assert(
					!(await list.getByRole("button", { name: "Our words" }).isVisible()),
					`${book.name} has a section for its words`,
				);
			}
		},
	},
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
