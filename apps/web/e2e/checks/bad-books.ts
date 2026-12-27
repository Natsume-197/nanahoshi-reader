import type { Page } from "playwright-core";
import { badBook, badText } from "../bad-book";
import {
	assert,
	type Check,
	filePicker,
	openFile,
	setFlow,
	waitForBook,
} from "../kit";

declare global {
	interface Window {
		/** What a book got to run. */
		ran?: string[];
	}
}

/** Somebody else's server, and what it was asked for. */
function somebody() {
	const asked = new Set<string>();
	const server = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		fetch(request) {
			asked.add(new URL(request.url).pathname);
			return new Response("", {
				headers: { "access-control-allow-origin": "*" },
			});
		},
	});
	return {
		asked,
		// Another name for this computer, so another site for a browser.
		address: `http://localhost:${server.port}`,
		close: () => server.stop(true),
	};
}

async function nothingCameOut(page: Page, asked: Set<string>, when: string) {
	await page.waitForTimeout(500);
	const ran = await page.evaluate(() => window.ran ?? []);
	assert(!ran.length, `${when}, the book ran its code: ${ran.join(" ")}`);
	assert(!asked.size, `${when}, the book asked for ${[...asked].join(" ")}`);
}

async function press(page: Page, traps: string, count: number) {
	const address = page.url();
	const all = await page.locator(traps).all();
	assert(all.length === count, `There are ${all.length} traps to press`);
	for (const trap of all) {
		// A page it is not let go to would be waited for.
		await trap.click({ force: true, noWaitAfter: true });
		await page.waitForTimeout(100);
		assert(page.url() === address, `A trap led to ${page.url()}`);
	}
}

async function survives(page: Page, asked: Set<string>) {
	await nothingCameOut(page, asked, "Just by being open");
	const found = await page.evaluate(() => {
		const style = (selector: string) => {
			const element = document.querySelector(selector);
			return element ? getComputedStyle(element) : undefined;
		};
		return {
			around: style("body")?.getPropertyValue("--around"),
			drawn: style(".drawn")?.fill,
			text: style(".book-content p")?.color,
			own: document.querySelector<HTMLImageElement>("img.own")?.naturalWidth,
		};
	});
	assert(!found.around, "The styles of the book reach the page around it");
	assert(
		found.drawn === "rgb(1, 2, 3)" &&
			found.text === "rgb(1, 2, 3)" &&
			found.own === 60,
		`What the book does bring is not there: ${JSON.stringify(found)}`,
	);
	await press(page, ".trap", 7);
	await nothingCameOut(page, asked, "After pressing everything");
}

export const badBooks: Check[] = [
	...(["Continuous", "Pages"] as const).map(
		(flow): Check => ({
			name: `bad books: nothing comes out of one inside an app (${flow})`,
			async run({ page, pages, picture }) {
				const { asked, address, close } = somebody();
				try {
					const { name, buffer } = badBook(address);
					await page.route(`**/books/${name}`, (route) =>
						route.fulfill({ body: buffer }),
					);
					const open = async () => {
						await page.goto(`${pages}/app.html?file=${name}&id=bad-${flow}`);
						await waitForBook(page);
					};
					await open();
					await setFlow(page, flow);
					await open();
					await survives(page, asked);
					await picture(`bad-book-${flow}`);
				} finally {
					close();
				}
			},
		}),
	),
	{
		name: "bad books: nor out of the web, from the shelf on",
		async run(kit) {
			const { asked, address, close } = somebody();
			try {
				await openFile(kit, badBook(address));
				await survives(kit.page, asked);
			} finally {
				close();
			}
		},
	},
	{
		name: "bad books: what got past the cleaning would find the web closed",
		ownWeb: true,
		forbidden: true,
		async run({ page, web }) {
			const { asked, address, close } = somebody();
			try {
				await page.goto(web);
				await filePicker(page).waitFor({ state: "attached" });
				await page.evaluate(
					(html) =>
						document.body.append(
							// The way of writing it that does run its scripts.
							document.createRange().createContextualFragment(html),
						),
					// No page can forbid going to another: only the cleaning stops it.
					badText(address).replace(/<meta [^>]+>/, ""),
				);
				await nothingCameOut(page, asked, "Just by being there");
				await press(page, '.trap:not([usemap], [href^="http"])', 5);
				await nothingCameOut(page, asked, "After pressing everything");
			} finally {
				close();
			}
		},
	},
];
