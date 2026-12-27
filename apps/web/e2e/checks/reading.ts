import { annotated, comic, illustrated, novel, paper } from "../books";
import {
	assert,
	assertNear,
	type Check,
	closeSettings,
	eventually,
	FLOWS,
	hideMenu,
	openFile,
	openSettings,
	readProgress,
	scrollBy,
	scrollTo,
	setFlow,
	setOrientation,
	showMenu,
	swipe,
	waitForBook,
	waitForProgress,
	wheel,
} from "../kit";

const phone = {
	viewport: { width: 390, height: 844 },
	hasTouch: true,
	isMobile: true,
};

export const reading: Check[] = [
	{
		name: "text: scrolling moves the position and a reload keeps it",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			await setFlow(page, "Continuous");
			await closeSettings(page);
			await scrollTo(page, 0.2);
			await wheel(page, [900, 900, -420, 1_100, -280, 720]);
			const before = await eventually(
				() => readProgress(page),
				({ percent }) => percent > 1 && percent < 99,
				"The wheel did not move the book",
			);

			await page.reload();
			await waitForBook(page, "text-scroll");
			const after = await waitForProgress(page);
			assert(after.current > 0, "The book reopened at the start");
			assertNear(before, after, "Reopening", 2);
		},
	},
	{
		name: "text: every layout keeps the place",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			await setFlow(page, "Continuous");
			await closeSettings(page);
			await scrollTo(page, 0.5);
			const scrolled = await waitForProgress(page);
			assert(scrolled.percent > 30, "The book did not move to its middle");

			await setFlow(page, "Pages");
			const pages = await waitForProgress(page);
			assertNear(scrolled, pages, "Continuous to pages");

			const layout = await openSettings(page, "Layout");
			await layout
				.locator('fieldset[aria-label="Columns"]')
				.getByRole("button", { name: "2" })
				.click();
			const text = await openSettings(page, "Text");
			await text
				.locator('fieldset[aria-label="Text size"]')
				.getByRole("button", { name: "Increase" })
				.click();
			await page.setViewportSize({ width: 1120, height: 760 });
			await page.waitForTimeout(900);
			const reflowed = await waitForProgress(page);
			assertNear(pages, reflowed, "Another size");

			await setOrientation(page, "Vertical");
			await page.waitForTimeout(500);
			const vertical = await waitForProgress(page);
			assertNear(reflowed, vertical, "Vertical writing");
			await setOrientation(page, "Horizontal");

			await setFlow(page, "Focus");
			const focus = await waitForProgress(page);
			assertNear(vertical, focus, "Pages to focus");
			await closeSettings(page);
			// A tap moves on; the leftmost fifth goes back.
			await page
				.locator('[data-reader-renderer="text-focus"]')
				.click({ position: { x: 1000, y: 450 } });
			const next = await eventually(
				() => readProgress(page),
				({ current }) => current > focus.current,
				"A tap did not go to the next sentence",
			);

			await setFlow(page, "Continuous");
			assertNear(next, await waitForProgress(page), "Focus to continuous");
			await closeSettings(page);
		},
	},
	{
		name: "text: the last page of a chapter keeps its place among the others",
		// With this height it only has text in the first of its two columns.
		device: { viewport: { width: 1280, height: 840 } },
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			await setFlow(page, "Pages");
			await setOrientation(page, "Horizontal");
			await closeSettings(page);
			await showMenu(page);
			await page.getByTitle("Open Table of Contents").click();
			await page.getByTitle("Go to 第2章", { exact: true }).click();
			await hideMenu(page);
			/** The paragraphs on the page, by how they start. */
			const onPage = () =>
				page.locator(".book-content--paginated").evaluate((book) => {
					const { left, right } = book.getBoundingClientRect();
					return [...book.querySelectorAll("p")]
						.filter((paragraph) =>
							[...paragraph.getClientRects()].some(
								(line) => line.right > left && line.left < right,
							),
						)
						.map(({ textContent }) => textContent?.split("の段落")[0] ?? "");
				});
			const seen = (paragraph: string, message: string) =>
				eventually(onPage, (all) => all.includes(paragraph), message);
			await seen("2章の1番目", "The contents did not lead to the chapter");
			await wheel(page, [-120]);
			await seen("1章の40番目", "It did not turn back");

			const text = await openSettings(page, "Text");
			const bigger = text
				.locator('fieldset[aria-label="Text size"]')
				.getByRole("button", { name: "Increase" });
			for (let times = 0; times < 8; times++) await bigger.click();
			await page.waitForTimeout(900);
			await closeSettings(page);
			await seen("1章の40番目", "Bigger letters lost the page");
			await wheel(page, [-120]);
			await seen("1章の36番目", "It turned back more than a page");
			await wheel(page, [120]);
			await seen("1章の40番目", "It did not come back to the last page");
			await wheel(page, [120]);
			await seen(
				"2章の1番目",
				"The next chapter does not follow the last page",
			);
		},
	},
	{
		name: "text: pages never leave a second scrollbar",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel, "text-paginated");
			const check = async (state: string) => {
				await page.waitForTimeout(400);
				const metrics = await page.evaluate(() => {
					const route = document.querySelector("main.reader-route-content");
					const frame = document.querySelector(
						'[data-reader-renderer="text-paginated"]',
					)?.parentElement;
					if (!route || !frame) throw new Error("There is no book in pages");
					return {
						overflowY: getComputedStyle(route).overflowY,
						extra: [document.documentElement, document.body, route, frame].map(
							(element) => element.scrollHeight - element.clientHeight,
						),
					};
				});
				assert(
					metrics.overflowY === "hidden" &&
						metrics.extra.every((pixels) => pixels <= 1),
					`Something scrolls ${state}: ${JSON.stringify(metrics)}`,
				);
			};
			await check("with the book alone");
			await openSettings(page, "Layout");
			await check("with the settings open");
			await page
				.getByRole("button", { name: "Collapse settings window" })
				.click();
			await check("with the settings collapsed");
			await page
				.getByRole("button", { name: "Expand settings window" })
				.click();
			await setOrientation(page, "Vertical");
			await check("in vertical writing with the settings open");
			await closeSettings(page);
			await check("in vertical writing");
		},
	},
	{
		name: "text: on a phone, vertical pages turn from left to right",
		device: phone,
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel, "text-paginated");
			await setOrientation(page, "Vertical");
			await closeSettings(page);
			await page.waitForTimeout(500);
			const start = await waitForProgress(page);

			await swipe(page, 200, 0);
			const next = await eventually(
				() => readProgress(page),
				({ current }) => current > start.current,
				"A swipe to the right did not turn the page",
			);
			await kit.picture("phone-vertical");

			await swipe(page, 0, -250);
			assert(
				(await readProgress(page)).current === next.current,
				"A swipe up turned the page",
			);

			await swipe(page, -200, 0);
			await eventually(
				() => readProgress(page),
				({ current }) => current < next.current,
				"A swipe to the left did not go back",
			);
		},
	},
	{
		name: "text: the contents lead to their chapter",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			const { total } = await waitForProgress(page);
			const openContents = async () => {
				await showMenu(page);
				await page.getByTitle("Open Table of Contents").click();
				await page.locator('button[title^="Go to 第"]').first().waitFor();
			};
			await openContents();
			const chapters = await page
				.locator('button[title^="Go to 第"]')
				.evaluateAll((buttons) =>
					buttons.map((button) => ({
						title: button.getAttribute("title") ?? "",
						start: Number(button.lastElementChild?.textContent ?? Number.NaN),
					})),
				);
			await page
				.getByRole("button", { name: "Close Table of Contents" })
				.last()
				.click();
			const index = chapters.findIndex(({ start }) => start > total * 0.3);
			const [first, target] = [chapters[0], chapters[index]];
			assert(first && target, `Odd contents: ${JSON.stringify(chapters)}`);
			const end = chapters[index + 1]?.start ?? total;

			for (const flow of ["Continuous", "Pages"] as const) {
				await setFlow(page, flow);
				await closeSettings(page);
				if (flow === "Continuous") await scrollTo(page, 0.05);
				await openContents();
				await page.getByTitle(target.title, { exact: true }).click();
				await hideMenu(page);
				await eventually(
					() => readProgress(page),
					({ current }) => current >= target.start - 50 && current < end,
					`${flow}: "${target.title}" did not lead there (${target.start}–${end})`,
				);
				await openContents();
				await page.getByTitle(first.title, { exact: true }).click();
				await hideMenu(page);
				await eventually(
					() => readProgress(page),
					({ current }) => current < target.start,
					`${flow}: the first chapter did not lead back`,
				);
			}
		},
	},
	{
		name: "text: the first line keeps its furigana after a jump",
		async run(kit) {
			const { page, picture } = kit;
			await openFile(kit, annotated);
			await setFlow(page, "Continuous");
			for (const orientation of ["Vertical", "Horizontal"] as const) {
				await scrollTo(page, 0.4);
				// The place is found again by its letter, as in any jump.
				await setOrientation(page, orientation);
				await closeSettings(page);
				await hideMenu(page);
				await picture(`first-line-${orientation}`);
				const [first] = await page.evaluate((isVertical) => {
					const text = getComputedStyle(
						document.querySelector("[data-reader-renderer]") as Element,
					);
					const margin =
						Number.parseFloat(
							isVertical ? text.paddingRight : text.paddingTop,
						) || 0;
					return [...document.querySelectorAll("[data-reader-renderer] ruby")]
						.map((ruby) => {
							const letters = document.createRange();
							letters.selectNode(ruby.firstChild as Node);
							const base = letters.getBoundingClientRect();
							const box = (
								ruby.querySelector("rt") as Element
							).getBoundingClientRect();
							const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
							return {
								gone: isVertical
									? innerWidth - margin - base.right
									: base.top - margin,
								isCovered: !document
									.elementFromPoint(x, y)
									?.closest("[data-reader-renderer]"),
							};
						})
						.filter(({ gone }) => gone > -12)
						.sort((a, b) => a.gone - b.gone);
				}, orientation === "Vertical");
				assert(
					first && first.gone < 12,
					`${orientation}: no line at the edge, ${first?.gone}`,
				);
				assert(!first.isCovered, `${orientation}: its furigana is covered`);
			}
		},
	},
	{
		name: "text: a jump right after opening is kept",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			for (const orientation of ["Horizontal", "Vertical"] as const) {
				await setFlow(page, "Continuous");
				await setOrientation(page, orientation);
				await closeSettings(page);
				await page.getByRole("button", { name: "Show reader menu" }).click();
				await page.getByRole("button", { name: "Exit reader" }).click();
				await page.getByRole("button", { name: /^夜の駅/ }).click();
				await waitForBook(page, FLOWS.Continuous);
				const start = await waitForProgress(page);
				await showMenu(page);
				await page.getByTitle("Open Table of Contents").click();
				await page
					.getByTitle(
						orientation === "Horizontal" ? "Go to 第4章" : "Go to 第6章",
						{ exact: true },
					)
					.click();
				const there = await eventually(
					() => readProgress(page),
					({ current }) => current > start.current + 2000,
					`${orientation}: the counter did not follow the jump`,
				);
				await page.reload();
				await waitForBook(page, FLOWS.Continuous);
				assertNear(there, await waitForProgress(page), "Reopening it");
			}
		},
	},
	{
		name: "text: reopening at a picture shows the picture",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, illustrated);
			await setFlow(page, "Continuous");
			await closeSettings(page);
			const image = page.locator(
				`[data-reader-renderer="${FLOWS.Continuous}"] img`,
			);
			await image.waitFor();
			const fromCentre = () =>
				image.evaluate((element) => {
					const main = document.querySelector("main.reader-route-content");
					if (!main) throw new Error("There is no book");
					const box = element.getBoundingClientRect();
					return {
						distance: box.top + box.height / 2 - main.clientHeight / 2,
						height: main.clientHeight,
					};
				});
			await scrollBy(page, (await fromCentre()).distance);
			await page.waitForTimeout(750);

			await page.reload();
			await image.waitFor({ timeout: 20_000 });
			await eventually(
				fromCentre,
				({ distance, height }) => Math.abs(distance) < height * 0.4,
				"The picture is not where it was",
			);
		},
	},
	{
		name: "comic: pages turn, the strip scrolls and a reload keeps the place",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, comic, "visual");
			const layout = await openSettings(page, "Layout");
			await layout
				.locator("#reader-quick-page-layout")
				.selectOption("single-page");
			await layout
				.locator('fieldset[aria-label="Reading direction"]')
				.getByRole("button", { name: "Western" })
				.click();
			await closeSettings(page);
			const before = await waitForProgress(page);
			await page.mouse.click(1280 * 0.85, 450);
			const after = await eventually(
				() => readProgress(page),
				({ current }) => current > before.current,
				"A click on the right did not turn the page",
			);

			await openSettings(page, "Layout");
			await page
				.locator("#reader-quick-page-layout")
				.selectOption("vertical-strip");
			await closeSettings(page);
			await wheel(page, [900, 900, -420, 1_100, -280, 720]);
			const strip = await eventually(
				() => readProgress(page),
				({ current }) => current > after.current,
				"The strip did not scroll",
			);
			await page.reload();
			await waitForBook(page, "visual");
			const restored = await eventually(
				() => readProgress(page),
				({ current }) => current > 1,
				"The comic reopened at its cover",
			);
			assertNear(strip, restored, "Reopening the comic", 10);
		},
	},
	{
		name: "pdf: printing hands it to the browser",
		// Playwright cannot block them in the frame of a document.
		device: { serviceWorkers: "allow" },
		async run(kit) {
			const { page } = kit;
			await page.addInitScript(() => {
				window.print = () => window.top?.postMessage("printed");
				addEventListener("message", ({ data }) => {
					if (data === "printed") document.body.dataset.printed = "";
				});
			});
			await openFile(kit, paper, "pdf");
			await page.getByLabel("PDF document viewport").waitFor();
			await showMenu(page);
			await page.getByRole("button", { name: "More actions" }).click();
			await page.getByRole("button", { name: "Print" }).click();
			await page.locator("body[data-printed]").waitFor();
		},
	},
	{
		name: "pdf: zoom, hand, layouts, pages and search",
		async run(kit) {
			const { page } = kit;
			const errors: string[] = [];
			page.on("console", (message) => {
				if (message.type() === "error") errors.push(message.text());
			});
			await openFile(kit, paper, "pdf");
			const viewport = page.getByLabel("PDF document viewport");
			await viewport.waitFor({ timeout: 30_000 });
			const { total } = await waitForProgress(page);
			assert(total === 24, `It counts ${total} pages`);
			const menu = async () => {
				await showMenu(page);
				await page.getByRole("button", { name: "More actions" }).click();
			};

			await menu();
			// Zooming moves the page, and the menu stays to go on zooming.
			for (let step = 0; step < 3; step++) {
				await page
					.getByRole("button", { name: "Zoom in" })
					.click({ timeout: 2000 });
				await page.waitForTimeout(700);
			}
			await page.getByRole("button", { name: "Hand tool" }).click();
			await page.waitForTimeout(300);
			const top = () => viewport.evaluate((element) => element.scrollTop);
			const beforePan = await top();
			await page.mouse.move(640, 600);
			await page.mouse.down();
			await page.mouse.move(640, 300, { steps: 24 });
			await page.mouse.up();
			await eventually(
				top,
				(value) => value > beforePan + 30,
				"The hand did not move the page",
			);

			for (const name of [
				"Two pages, cover alone",
				"Scroll horizontally",
				"Scroll vertically",
				"Single page",
			]) {
				await menu();
				await page.getByRole("button", { name, exact: true }).click();
				await page.waitForTimeout(500);
				assert(await viewport.isVisible(), `"${name}" lost the document`);
			}

			await showMenu(page);
			await page.getByRole("button", { name: "Pages", exact: true }).click();
			const navigator = page.locator('aside[aria-label="PDF page navigator"]');
			await navigator.locator("img, canvas").first().waitFor();
			await navigator.getByLabel("Go to page").fill("16");
			await navigator.getByLabel("Go to page").press("Enter");
			await eventually(
				() => readProgress(page),
				({ current }) => current === 16,
				"It did not go to page 16",
			);
			await navigator.waitFor({ state: "detached" });

			await showMenu(page);
			await page.getByRole("button", { name: "Search this PDF" }).click();
			const search = page.getByLabel("Search PDF");
			await search.getByRole("searchbox").fill("Page 21");
			await search.getByText("1 / 1").waitFor();
			await search.getByRole("button", { name: "Page 21" }).click();
			await eventually(
				() => readProgress(page),
				({ current }) => current === 21,
				"The search did not lead to page 21",
			);
			assert(
				!errors.some((text) => text.includes("Maximum update depth")),
				"The PDF fell into a loop of updates",
			);

			// The position is saved a moment after moving, not on every frame.
			await page.waitForTimeout(750);
			await page.reload();
			await waitForBook(page, "pdf");
			await eventually(
				() => readProgress(page),
				({ current }) => Math.abs(current - 21) <= 1,
				"The PDF did not reopen at its page",
				20_000,
			);
		},
	},
];
