import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { writeZip } from "../../../../packages/reader/src/modules/library/zip-writer";
import { keepSessions } from "../../../../packages/sessions/src/keep-sessions";
import { memoryStore } from "../../../../packages/sessions/src/memory-store";
import { copySessions } from "../../../../packages/sessions/src/sessions-copy";
import { comic, novel, small } from "../books";
import {
	assert,
	type BookFile,
	bookFile,
	type Check,
	eventually,
	filePicker,
	type Kit,
	openFile,
	readProgress,
	showMenu,
	waitForBook,
} from "../kit";

type Page = Kit["page"];

/** What is read counts, seen in the web itself: from the page to the charts. */

const title = (page: Page) =>
	page.getByRole("heading", { name: "Statistics", level: 1 });
const shelf = (page: Page) => page.getByRole("heading", { name: "Library" });
/** The card of today, as somebody would read it. */
const today = (page: Page) =>
	page
		.getByRole("main")
		.innerText()
		.then((text) => text.replace(/\s+/g, " "));

/** Turns pages as slowly as somebody who reads them; the time is not real. */
async function read(page: Page, pages: number, seconds: number) {
	for (let turn = 0; turn < pages; turn++) {
		await page.clock.runFor(seconds * 1000);
		await page.keyboard.press("PageDown");
		await page.clock.runFor(500);
	}
}

async function openPanel(page: Page) {
	await showMenu(page);
	await page.getByRole("button", { name: "Reading session" }).click();
	const panel = page.getByRole("dialog");
	await panel.getByRole("link", { name: "Statistics" }).waitFor();
	return panel;
}

/** How well the text of something stands out from its own background. */
const contrast = (button: ReturnType<Page["getByRole"]>) =>
	button.evaluate((element) => {
		const context = document.createElement("canvas").getContext("2d");
		if (!context) return 0;
		const { backgroundColor, color } = getComputedStyle(element);
		const [paper = 0, ink = 0] = [backgroundColor, color].map((paint) => {
			context.fillStyle = paint;
			context.fillRect(0, 0, 1, 1);
			const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
			return (
				(0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2) / 255 ** 2.2
			);
		});
		return (Math.max(paper, ink) + 0.05) / (Math.min(paper, ink) + 0.05);
	});

const phone = {
	viewport: { width: 390, height: 844 },
	timezoneId: "America/Bogota",
};

export const statistics: Check[] = [
	{
		name: "statistics: what is read shows up, stays and goes in a copy",
		device: phone,
		async run(kit) {
			const { page } = kit;
			await page.clock.install({ time: new Date("2026-03-02T15:00:00Z") });
			await openFile(kit, novel);
			const before = await readProgress(page);
			// The first key starts the clock, and its page counts too.
			await page.keyboard.press("PageDown");
			await page.clock.runFor(500);
			await read(page, 8, 30);
			const after = await readProgress(page);
			const characters = after.current - before.current;
			assert(characters > 1000, "The pages did not turn");

			const panel = await openPanel(page);
			// The device is light and the page dark: the panel goes with the page.
			for (const name of ["Pause", "Close"])
				assert(
					(await contrast(panel.getByRole("button", { name, exact: true }))) >
						4.5,
					`"${name}" cannot be read`,
				);
			await kit.picture("statistics-panel");
			await panel.getByRole("link", { name: "Statistics" }).click();
			await title(page).waitFor();
			const shown = await eventually(
				() => today(page),
				(text) => /Today [\d,]+ 4 min/.test(text),
				"The four minutes are not there",
			);
			const counted = Number(
				shown.match(/Today ([\d,]+)/)?.[1]?.replace(",", ""),
			);
			assert(
				Math.abs(counted - characters) <= characters * 0.02,
				`It counted ${counted} characters and not ${characters}`,
			);
			await page.getByRole("link", { name: /夜の駅.*100%/ }).waitFor();
			await kit.picture("statistics-first-day");

			// Back is the book; the link to the library, the shelf it came from.
			await page.goBack();
			await waitForBook(page);
			await page.goForward();
			await title(page).waitFor();
			await page.getByRole("link", { name: "Library" }).click();
			await shelf(page).waitFor();
			assert(
				await page.evaluate(() => !window.history.state?.fromShelf),
				"It left a second shelf after the first",
			);
			await page.reload();
			await page.getByRole("link", { name: "Statistics" }).click();
			await eventually(
				() => today(page),
				(text) => /Today [\d,]+ 4 min/.test(text),
				"A reload lost what was read",
			);
			// From the list of books straight to the book.
			await page.getByRole("link", { name: /夜の駅/ }).click();
			await waitForBook(page);
			await page.goBack();
			await page.getByRole("link", { name: "Library" }).click();

			const downloading = page.waitForEvent("download");
			await page.getByRole("button", { name: "Save a copy" }).click();
			const download = await downloading;
			const copy = bookFile(
				download.suggestedFilename(),
				await readFile(await download.path()),
			);
			const elsewhere = await kit.browser.newContext({
				locale: "en-US",
				serviceWorkers: "block",
				...phone,
			});
			try {
				const other = await elsewhere.newPage();
				await other.clock.install({ time: new Date("2026-03-02T16:00:00Z") });
				await other.goto(kit.web);
				await filePicker(other).setInputFiles(copy);
				await other.getByRole("link", { name: "Statistics" }).click();
				await eventually(
					() => today(other),
					(text) =>
						text.includes(shown.match(/Today [\d,]+ 4 min/)?.[0] ?? "?"),
					"The copy does not bring what was read",
				);
			} finally {
				await elsewhere.close();
			}
		},
	},
	{
		name: "statistics: a goal, a finished book and one taken away",
		device: phone,
		async run(kit) {
			const { page } = kit;
			await page.clock.install({ time: new Date("2026-03-02T15:00:00Z") });
			await openFile(kit, novel);
			await page.keyboard.press("PageDown");
			const panel = await openPanel(page);
			await panel.getByRole("button", { name: "Set a daily goal" }).click();
			const editor = page.getByRole("dialog", { name: "Daily goals" });
			await editor.getByRole("button", { name: "minutes" }).click();
			await editor.getByRole("spinbutton").fill("2");
			await editor.getByRole("button", { name: "Save" }).click();
			await editor.waitFor({ state: "hidden" });
			// That pressed pause; the next page goes on by itself or by hand.
			await openPanel(page);
			const resume = panel.getByRole("button", { name: "Resume" });
			if (await resume.isVisible()) await resume.click();
			await page.keyboard.press("Escape");
			await panel.waitFor({ state: "hidden" });
			await read(page, 5, 30);

			await showMenu(page);
			await page.getByRole("button", { name: "More actions" }).click();
			await page.getByRole("button", { name: "Mark as finished" }).click();
			await shelf(page).waitFor();
			await page.getByRole("link", { name: "Statistics" }).click();
			const goal = await eventually(
				() => today(page),
				(text) => /Goal met/i.test(text) && /Finished 1\b/.test(text),
				"The goal or the finished book are missing",
			);
			assert(!/listen/i.test(goal), `It talks of listening: ${goal}`);
			await kit.picture("statistics-goal");

			await page.getByRole("link", { name: "Library" }).click();
			await page.getByRole("button", { name: "Options for “夜の駅”" }).click();
			await page.getByRole("menuitem", { name: "Remove" }).click();
			await page
				.getByRole("dialog")
				.getByRole("button", { name: "Remove" })
				.click();
			await page.getByRole("heading", { name: "Open a book" }).waitFor();
			await page.goto(`${kit.web}/?statistics`);
			await page.getByText("Book unavailable").first().waitFor();
			// The same file is the same book: it finds what was read of it.
			await openFile(kit, novel);
			await page.goto(`${kit.web}/?statistics`);
			await page.getByRole("link", { name: /夜の駅/ }).waitFor();
		},
	},
	{
		name: "statistics: another window hears of it, also when it is thrown away",
		device: phone,
		async run(kit) {
			const { page, context } = kit;
			await page.clock.install({ time: new Date("2026-03-02T15:00:00Z") });
			const other = await context.newPage();
			await other.goto(`${kit.web}/?statistics`);
			await other.getByRole("link", { name: "Choose a book" }).waitFor();

			await page.bringToFront();
			await openFile(kit, novel);
			await page.keyboard.press("PageDown");
			await read(page, 4, 30);
			await eventually(
				() => today(other),
				(text) => /Today [\d,]+ 2 min/.test(text),
				"The other window does not know",
			);

			const panel = await openPanel(page);
			await panel.getByRole("button", { name: "Finish session" }).click();
			await panel.getByRole("button", { name: "Discard session" }).click();
			await other.getByRole("link", { name: "Choose a book" }).waitFor();
		},
	},
	{
		name: "statistics: a comic tells time, and its pages are not characters",
		device: phone,
		async run(kit) {
			const { page } = kit;
			await page.clock.install({ time: new Date("2026-03-02T15:00:00Z") });
			await openFile(kit, comic, "visual");
			await page.keyboard.press("PageDown");
			await read(page, 4, 30);
			await (await openPanel(page))
				.getByRole("link", { name: "Statistics" })
				.click();
			await eventually(
				() => today(page),
				(text) => /Today 0 2 min/.test(text),
				"It took pages for characters, or lost the time",
			);
		},
	},
	{
		name: "statistics: a year of reading fits every screen",
		device: { ...phone, locale: "es-ES", colorScheme: "dark" },
		async run(kit) {
			const { page } = kit;
			await page.goto(kit.web);
			const books = [
				small("雪国", [90, 30, 30]),
				small("El nombre del viento: crónica del asesino de reyes"),
				small("こころ", [30, 80, 120]),
			];
			const copy = await yearOfReading(books, 400);
			await filePicker(page).setInputFiles([...books, copy]);
			await page.getByRole("status").waitFor({ state: "detached" });
			assert(
				!(await page.getByRole("alert").isVisible()),
				"The copy could not be read whole",
			);
			const startedAt = performance.now();
			await page.getByRole("link", { name: "Estadísticas" }).click();
			await page.getByRole("heading", { name: "Récords" }).waitFor();
			const took = performance.now() - startedAt;
			assert(took < 5000, `A year took ${Math.round(took)} ms to show`);
			await eventually(
				() => today(page),
				(text) => /Sesiones 400\b/.test(text),
				"Some of the sessions are missing",
			);
			for (const width of [320, 390, 768, 1280]) {
				await page.setViewportSize({ width, height: 900 });
				await page.waitForTimeout(200);
				assert(
					await page.evaluate(
						() => document.documentElement.scrollWidth <= innerWidth,
					),
					`It does not fit at ${width} px`,
				);
				await kit.picture(`statistics-year-${width}`);
			}
		},
	},
	{
		name: "statistics: reading counts without a connection",
		ownWeb: true,
		device: { ...phone, serviceWorkers: "allow" },
		async run(kit) {
			const { page, context } = kit;
			await openFile(kit, novel);
			await page.evaluate(async () => {
				await navigator.serviceWorker.ready;
			});
			await context.setOffline(true);
			await page.reload();
			await waitForBook(page);
			await page.keyboard.press("PageDown");
			await page.waitForTimeout(2500);
			const panel = await openPanel(page);
			await panel.getByText("Reading", { exact: true }).waitFor();
			await panel.getByRole("link", { name: "Statistics" }).click();
			await page.getByText("Active days").first().waitFor();
			await page.reload();
			await eventually(
				() => today(page),
				(text) => /Sessions 1\b/.test(text),
				"What was read without a connection was lost",
			);
		},
	},
];

/** A copy of a library as the web makes it, with no books of its own. */
async function yearOfReading(books: BookFile[], days: number) {
	const store = memoryStore();
	const sessions = keepSessions(store, async () => []);
	const ids = books.map(({ buffer }) =>
		createHash("sha256").update(buffer).digest("hex"),
	);
	// Counted from noon in Bogotá: a session that crosses midnight is of two days,
	// and which ones do must not depend on when this runs.
	const date = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
	const noon = Date.parse(`${date}T12:00:00-05:00`);
	for (let day = days; day > 0; day--) {
		const minutes = 10 + ((day * 37) % 70);
		const start = noon - day * 24 * 3600_000 - (day % 9) * 3600_000;
		const at = (minute: number) =>
			new Date(start + minute * 60_000).toISOString();
		const book = day % books.length;
		const position = (1 - day / days) * 0.9;
		await sessions.sync({
			bookUuid: ids[book] ?? "",
			id: crypto.randomUUID(),
			runId: null,
			startedAt: at(0),
			endedAt: at(minutes),
			state: "finished",
			revision: 1,
			mode: "automatic",
			source: "web",
			device: day % 2 ? "Mobile" : "Desktop",
			installationId: crypto.randomUUID(),
			contentVersion: "1",
			timeZone: "America/Bogota",
			characterCount: 120_000,
			segments: Array.from({ length: Math.ceil(minutes / 15) }, (_, part) => ({
				id: crypto.randomUUID(),
				startedAt: at(part * 15),
				endedAt: at(Math.min(minutes, (part + 1) * 15)),
				seconds: (Math.min(minutes, (part + 1) * 15) - part * 15) * 60,
				startPosition: position + part * 0.004,
				endPosition: position + (part + 1) * 0.004,
				kind: "reading" as const,
			})),
		});
	}
	const files = {
		"library.json": JSON.stringify({ format: "reader-library", books: [] }),
		"sessions.json": await copySessions(store),
	};
	const zip = await writeZip(
		Object.entries(files).map(([name, text]) => ({
			name,
			blob: new Blob([text]),
		})),
	);
	return bookFile("library.zip", new Uint8Array(await zip.arrayBuffer()));
}
