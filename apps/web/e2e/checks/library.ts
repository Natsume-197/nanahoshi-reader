import { readFile } from "node:fs/promises";
import { comic, novel, paper, small } from "../books";
import {
	assert,
	type BookFile,
	bookFile,
	type Check,
	drop,
	eventually,
	filePicker,
	type Kit,
	openFile,
	readProgress,
	showMenu,
	waitForBook,
} from "../kit";

type Page = Kit["page"];

const emptyShelf = (page: Page) =>
	page.getByRole("heading", { name: "Open a book" });
const shelf = (page: Page) => page.getByRole("heading", { name: "Library" });
const cards = (page: Page) => page.getByRole("main").getByRole("listitem");
const card = (page: Page, title: string) =>
	cards(page).getByRole("button", { name: new RegExp(`^${title}`) });
/** What each card says below its cover, in order. */
const shown = (page: Page) =>
	cards(page).evaluateAll((items) =>
		items.map(
			(item) =>
				item.querySelector<HTMLElement>("button > :last-child")?.innerText ??
				"",
		),
	);

async function add(page: Page, files: BookFile[]) {
	await filePicker(page).setInputFiles(files);
	await page.getByRole("status").waitFor({ state: "detached" });
}

async function exitReader(page: Page) {
	await showMenu(page);
	await page.getByRole("button", { name: "Exit reader" }).click();
	await shelf(page).waitFor();
}

async function options(page: Page, title: string, option: string) {
	await page.getByRole("button", { name: `Options for “${title}”` }).click();
	await page.getByRole("menuitem", { name: option }).click();
}

export const library: Check[] = [
	{
		name: "library: the code and the licenses are at hand, with books or without",
		async run({ page, web, picture }) {
			await page.goto(web);
			await emptyShelf(page).waitFor();
			const code = page.getByRole("link", { name: "Source code" });
			assert(
				(await code.getAttribute("href"))?.startsWith("https://"),
				"The source code is nowhere",
			);
			await add(page, [novel, comic]);
			await shelf(page).waitFor();
			await picture("shelf with licenses");
			await page.getByRole("link", { name: "Licenses" }).click();
			await page.getByRole("heading", { name: "Licenses" }).waitFor();
			await code.waitFor();
			const entry = page.getByRole("listitem").filter({ hasText: "7z-wasm" });
			assert(
				!(await page.getByText("unRAR sources").count()),
				"Every license is drawn before anybody opens it",
			);
			await entry.locator("summary").click();
			await entry.getByText("unRAR sources").first().waitFor();
			await entry
				.getByRole("link", { name: /7z-wasm/ })
				.and(page.locator('[href="https://github.com/use-strict/7z-wasm"]'))
				.waitFor();
			await picture("licenses");
			await page.goBack();
			await shelf(page).waitFor();
		},
	},
	{
		name: "library: each kind of file opens in its own way",
		async run(kit) {
			for (const [file, renderer] of [
				[novel, "text-paginated"],
				[comic, "visual"],
				[paper, "pdf"],
			] as const) {
				await openFile(kit, file, renderer);
				await kit.picture(file.name);
			}
		},
	},
	{
		name: "library: a reload keeps the book and Back returns to the shelf",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			assert((await page.title()) === "夜の駅", "The tab does not name it");
			const address = page.url();

			await page.reload();
			await waitForBook(page);
			assert(page.url() === address, "The address changed on its own");

			await page.goBack();
			await shelf(page).waitFor();
			await page.goForward();
			await waitForBook(page);

			// The reader's own way out leads to the same place, with no trail.
			await exitReader(page);
			await card(page, "夜の駅").click();
			await waitForBook(page);
		},
	},
	{
		name: "library: an address of a book that is not here shows the shelf",
		async run({ page, web }) {
			await page.goto(`${web}/?book=somebody-elses`);
			await emptyShelf(page).waitFor();
			assert(new URL(page.url()).search === "", "The address still names it");
		},
	},
	{
		name: "library: files dropped on the window are added, even over a book",
		async run(kit) {
			const { page } = kit;
			await page.goto(kit.web);
			await drop(page, [novel]);
			await waitForBook(page, "text-paginated");
			await drop(page, [comic]);
			await waitForBook(page, "visual");
			await page.goBack();
			await shelf(page).waitFor();
			// Several stay on the shelf, to choose which one to read.
			await drop(page, [small("雪国 2"), small("雪国 1"), small("雪国 10")]);
			await eventually(
				() => shown(page),
				(titles) => titles.join() === "雪国 1,雪国 2,雪国 10,comic,夜の駅",
				"They are not all there, in order",
			);
		},
	},
	{
		name: "library: a file that is not a book says so and stays out",
		async run({ page, web }) {
			await page.goto(web);
			const nothing = new TextEncoder().encode("nothing");
			await add(
				page,
				["notes.txt", "broken.epub", "broken.pdf", "broken.cbz", "a.zip"].map(
					(name) => bookFile(name, nothing),
				),
			);
			const alert = page.getByRole("alert");
			await alert.getByText(/“notes.txt” cannot be added/).waitFor();
			await alert.getByText(/“a.zip” cannot be added/).waitFor();
			for (const name of ["broken.epub", "broken.pdf", "broken.cbz"])
				await alert
					.getByText(
						`“${name}” was not added. This file is damaged, or it is not really a book.`,
					)
					.waitFor();
			await alert.getByRole("button", { name: "Close" }).click();
			await emptyShelf(page).waitFor();

			// One bad file does not leave the good ones out.
			await add(page, [bookFile("broken.epub", nothing), small("雪国")]);
			await alert.waitFor();
			await card(page, "雪国").waitFor();
		},
	},
	{
		name: "library: the shelf says how far each book has been read",
		async run(kit) {
			const { page } = kit;
			await page.goto(kit.web);
			const colours = Array.from({ length: 9 }, (_, index) =>
				small(`Vol. ${index + 1}`, [30 * index, 90, 140]),
			);
			await add(page, [...colours, novel]);
			await kit.picture("shelf");
			assert(
				(await page.locator("main li img").count()) === 9,
				"The covers are not there",
			);

			await card(page, "夜の駅").click();
			await waitForBook(page);
			for (let turn = 0; turn < 4; turn++) {
				await page.keyboard.press("PageDown");
				await page.waitForTimeout(300);
			}
			const { current, percent } = await readProgress(page);
			assert(current > 0, "The pages did not turn");
			await exitReader(page);
			const [first] = await eventually(
				() => shown(page),
				([first]) => /%/.test(first ?? ""),
				"The shelf does not say how far it was read",
			);
			assert(
				first?.startsWith("夜の駅") &&
					Math.abs(
						Number.parseInt(first.match(/(\d+)\s*%/)?.[1] ?? "", 10) - percent,
					) <= 1,
				`It is not first, or not at ${percent} %: ${first}`,
			);

			await card(page, "Vol. 9").click();
			await waitForBook(page);
			await showMenu(page);
			await page.getByRole("button", { name: "More actions" }).click();
			await page.getByRole("button", { name: "Mark as finished" }).click();
			await eventually(
				() => shown(page),
				([first]) => /^Vol. 9\s+Finished/.test(first ?? ""),
				"It is not finished",
			);
			await page.reload();
			assert(
				/^Vol. 9\s+Finished/.test(
					(
						await eventually(
							() => shown(page),
							({ length }) => length === 10,
							"A reload lost books",
						)
					)[0] ?? "",
				),
				"A reload forgot that it is finished",
			);
		},
	},
	{
		name: "library: searching, ordering and coming back to the closed book",
		device: { viewport: { width: 390, height: 844 } },
		async run(kit) {
			const { page } = kit;
			await page.goto(kit.web);
			const titles = Array.from(
				{ length: 14 },
				(_, index) => `Tomo ${index + 1}`,
			);
			await add(
				page,
				titles.map((title) => small(title)),
			);
			await page.getByRole("button", { name: /^Sort by/ }).click();
			await page.getByRole("menuitemradio", { name: "Title" }).click();
			await card(page, "Tomo 13").click();
			await waitForBook(page);
			await exitReader(page);
			const target = card(page, "Tomo 13");
			const inSight = await target.evaluate((button) => {
				const { top, bottom } = button.getBoundingClientRect();
				return top < innerHeight && bottom > 0;
			});
			assert(inSight, "The shelf does not show the book just closed");
			assert(
				(await shown(page)).join() === titles.join(),
				"The order was lost by reading",
			);

			const search = page.getByRole("searchbox");
			await search.fill("TOMO 1");
			await eventually(
				() => cards(page).count(),
				(count) => count === 6,
				"The search does not find them",
			);
			await search.fill("nada");
			await page.getByText("No book matches “nada”.").waitFor();
		},
	},
	{
		name: "library: a removed book is forgotten, and can be added again",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			for (let turn = 0; turn < 3; turn++) {
				await page.keyboard.press("PageDown");
				await page.waitForTimeout(300);
			}
			await exitReader(page);
			await options(page, "夜の駅", "Remove");
			const dialog = page.getByRole("dialog");
			await dialog.getByRole("button", { name: "Cancel" }).click();
			await dialog.waitFor({ state: "hidden" });
			await card(page, "夜の駅").waitFor();
			await options(page, "夜の駅", "Remove");
			await dialog.getByRole("button", { name: "Remove" }).click();
			await emptyShelf(page).waitFor();
			await page.reload();
			await emptyShelf(page).waitFor();

			await openFile(kit, novel);
			await page.waitForTimeout(500);
			assert(
				(await readProgress(page)).current === 0,
				"It opened at a page that was to be forgotten",
			);
		},
	},
	{
		name: "library: a copy brings it back in another browser",
		async run(kit) {
			const { page } = kit;
			await page.goto(kit.web);
			const snow = small("雪国", [90, 30, 30]);
			await add(page, [novel, snow, comic]);
			await card(page, "夜の駅").click();
			await waitForBook(page);
			await page.keyboard.press("PageDown");
			await page.waitForTimeout(500);
			const { current } = await readProgress(page);
			await exitReader(page);
			await eventually(
				() => shown(page),
				([first]) => /%/.test(first ?? ""),
				"The page is not kept yet",
			);

			const downloading = page.waitForEvent("download");
			await page.getByRole("button", { name: "Save a copy" }).click();
			const download = await downloading;
			const name = download.suggestedFilename();
			assert(/^library-\d{4}-\d\d-\d\d\.zip$/.test(name), `Odd name: ${name}`);
			const copy = bookFile(name, await readFile(await download.path()));

			const file = page.waitForEvent("download");
			await options(page, "雪国", "Save the file");
			const book = await readFile(await (await file).path());
			assert(book.equals(snow.buffer), "Another file");

			const elsewhere = await kit.browser.newContext({
				locale: "en-US",
				serviceWorkers: "block",
			});
			try {
				const other = await elsewhere.newPage();
				await other.goto(kit.web);
				await add(other, [copy]);
				const [here, there] = await Promise.all([shown(page), shown(other)]);
				assert(
					here.join() === there.join(),
					`It brought ${there.join()} and not ${here.join()}`,
				);
				await card(other, "夜の駅").click();
				await waitForBook(other);
				await eventually(
					() => readProgress(other),
					(progress) => progress.current === current,
					"It did not open where it was",
				);
			} finally {
				await elsewhere.close();
			}
		},
	},
	{
		name: "library: without room for the file it is read all the same",
		async run(kit) {
			const { page } = kit;
			await page.addInitScript(() => {
				const put = IDBObjectStore.prototype.put;
				IDBObjectStore.prototype.put = function (value, key) {
					const request = put.call(this, value, key);
					// As a full disk does: all the change is undone.
					if (value instanceof Blob) this.transaction.abort();
					return request;
				};
			});
			await openFile(kit, novel);
			await exitReader(page);
			await eventually(
				() => shown(page),
				([first]) => /^夜の駅\s+Not kept/.test(first ?? ""),
				"It does not say that it is not kept",
			);
			await card(page, "夜の駅").click();
			await waitForBook(page);
		},
	},
	{
		name: "library: two windows keep each its own book and share the shelf",
		async run(kit) {
			await openFile(kit, novel);
			const second = await kit.context.newPage();
			await second.goto(kit.web);
			await card(second, "夜の駅").waitFor();
			await filePicker(second).setInputFiles(comic);
			await waitForBook(second, "visual");
			await kit.page.bringToFront();
			await eventually(
				() => readProgress(kit.page),
				({ total }) => total > 1000,
				"The first window lost its book",
			);
			await exitReader(kit.page);
			await card(kit.page, "comic").waitFor();
		},
	},
	{
		name: "library: it speaks the browser's language",
		device: { locale: "es-MX" },
		async run(kit) {
			await kit.page.goto(kit.web);
			await kit.page.getByRole("heading", { name: "Abre un libro" }).waitFor();
			await openFile(kit, novel);
			await kit.page.getByTitle("Salir del lector").waitFor({
				state: "attached",
			});
			await kit.page.goBack();
			await kit.page.getByRole("heading", { name: "Biblioteca" }).waitFor();
		},
	},
	{
		name: "library: it fits narrow phones, with everything it can say",
		ownWeb: true,
		device: { viewport: { width: 320, height: 640 }, locale: "es-ES" },
		async run({ page, web, picture }) {
			await page.goto(web);
			const fits = () =>
				page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
			const offer = () =>
				page.evaluate(() =>
					window.dispatchEvent(
						Object.assign(new Event("beforeinstallprompt"), {
							prompt: () => {
								document.title = "asked";
								return Promise.resolve();
							},
						}),
					),
				);
			await offer();
			await page.getByText("Instálalo como una app").waitFor();
			assert(await fits(), "The first page does not fit");
			await picture("phone-empty");
			await page.getByRole("button", { name: "Instalar" }).click();
			assert((await page.title()) === "asked", "It does not install");

			await add(
				page,
				[
					"Undíalarguísimosinespaciosparacomprobarquecabe",
					...Array.from({ length: 8 }, (_, index) => `Libro ${index + 1}`),
				].map((title) => small(title)),
			);
			await shelfInSpanish(page).waitFor();
			assert(await fits(), "The shelf does not fit");
			await picture("phone-shelf");
			await page.getByRole("button", { name: "Ahora no" }).click();
			await page.reload();
			await shelfInSpanish(page).waitFor();
			await offer();
			await page.waitForTimeout(200);
			assert(
				!(await page.getByText("Instálalo como una app").isVisible()),
				"It insists after being told no",
			);
		},
	},
	{
		name: "library: it opens without a connection",
		ownWeb: true,
		device: { serviceWorkers: "allow" },
		async run(kit) {
			const { page, context } = kit;
			const installed = () =>
				page.evaluate(async () => {
					await navigator.serviceWorker.ready;
				});
			// On a slow connection the PDF engine is asked for before the web is
			// installed, and arrives after it.
			await page.addInitScript(() => {
				const workers = navigator.serviceWorker;
				const register = workers.register.bind(workers);
				workers.register = async (url) => {
					await new Promise((resolve) =>
						window.addEventListener("install-now", resolve, { once: true }),
					);
					return register(url);
				};
			});
			await page.route("**/*.wasm", async (route) => {
				await page.evaluate(() =>
					window.dispatchEvent(new Event("install-now")),
				);
				await installed();
				await page.waitForTimeout(300);
				await route.continue();
			});
			await page.goto(kit.web);
			await add(page, [novel, paper, comic]);
			await installed();
			// What a visit leaves kept: the PDF engine came with its cover.
			await eventually(
				() =>
					page.evaluate(async () => {
						const heavy = await caches.open("reader-heavy");
						return (await heavy.keys()).map(({ url }) => url);
					}),
				(urls) => urls.some((url) => url.endsWith(".wasm")),
				"The PDF engine is not kept",
			);
			await page.unroute("**/*.wasm");
			await context.setOffline(true);
			for (const [title, renderer] of [
				["夜の駅", "text-paginated"],
				["paper", "pdf"],
				["comic", "visual"],
			] as const) {
				await page.goto(kit.web);
				await card(page, title).click();
				await waitForBook(page, renderer);
			}
			await page
				.getByRole("button", { name: "Exit reader" })
				.waitFor({ state: "attached" });
		},
	},
];

const shelfInSpanish = (page: Page) =>
	page.getByRole("heading", { name: "Biblioteca" });
