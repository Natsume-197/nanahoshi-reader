import { readFile } from "node:fs/promises";
import { narrated, narration, novel, small, syncedText } from "../books";
import {
	assert,
	bookFile,
	type Check,
	drop,
	eventually,
	filePicker,
	hideMenu,
	type Kit,
	readProgress,
	showMenu,
	waitForBook,
} from "../kit";

type Page = Kit["page"];

/** Audiobooks next to their books: played, followed by the text and counted. */

const shelf = (page: Page) => page.getByRole("heading", { name: "Library" });
const card = (page: Page, title: string) =>
	page.getByRole("listitem").filter({ hasText: title });
const header = (page: Page, name: string) =>
	page.locator("[data-reader-header]").getByRole("button", { name });
const control = (page: Page, name: string) =>
	page
		.locator(".read-listen-player-dock")
		.getByRole("button", { name, exact: true });

/** Seconds into the file that sounds, and whether it does. */
const sound = (page: Page) =>
	page.locator("audio").evaluate((audio) => ({
		seconds: (audio as HTMLAudioElement).currentTime,
		paused: (audio as HTMLAudioElement).paused,
	}));
const heard = (page: Page, seconds: number) =>
	eventually(
		() => sound(page),
		(now) => now.seconds >= seconds,
		`It did not play for ${seconds} s`,
	);

async function add(page: Page, files: Parameters<typeof drop>[1]) {
	await filePicker(page).setInputFiles(files);
	await page.getByRole("status").waitFor({ state: "detached" });
}

/** To the text that could follow the audio that has just been added. */
async function notNow(page: Page) {
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("button", { name: "Not now" }).click();
	await dialog.waitFor({ state: "detached" });
}

async function press(page: Page, name: string) {
	await showMenu(page);
	await header(page, name).click();
}

async function exit(page: Page) {
	await press(page, "Exit reader");
	await shelf(page).waitFor();
}

async function options(page: Page, title: string, option: string) {
	await page.getByRole("button", { name: `Options for “${title}”` }).click();
	return page.getByRole("menuitem", { name: option });
}

/** The sentence marked in the text. */
const marked = (page: Page) =>
	page.evaluate(() =>
		[...(CSS.highlights.get("read-listen-active") ?? [])].map(String).join(""),
	);
const follows = (page: Page, sentence: string) =>
	eventually(
		() => marked(page),
		(text) => text.startsWith(sentence),
		`The text does not follow to ${sentence}`,
	);

export const listening: Check[] = [
	{
		name: "listening: an audiobook plays without a connection and is kept where it was",
		ownWeb: true,
		async run(kit) {
			const { page, context } = kit;
			await page.goto(kit.web);
			// With its book in the same go, which is opened to be read.
			await filePicker(page).setInputFiles([narrated, ...narration]);
			await waitForBook(page);
			await notNow(page);
			assert(!page.url().includes("listening"), "It plays without being asked");
			await context.setOffline(true);
			await press(page, "Listen");
			await control(page, "Play").click();
			await heard(page, 2.5);

			await control(page, "Expand player").first().click();
			const sheet = page.getByRole("dialog", { name: "Now playing" });
			await sheet
				.getByRole("button", { name: "Chapters", exact: true })
				.click();
			await sheet.getByText("disc 2").first().waitFor();
			await kit.picture("listening player");
			await page.goBack();
			await eventually(
				() =>
					page.locator(".expanded-player-sheet").getAttribute("data-expanded"),
				(expanded) => expanded === "false",
				"Back did not close the player",
			);
			assert(await control(page, "Pause").isVisible(), "Back closed the book");
			// With the keys too, which a button with the focus keeps for itself.
			await page.evaluate(() =>
				(document.activeElement as HTMLElement | null)?.blur(),
			);
			for (const [key, open] of [
				["f", "true"],
				["Escape", "false"],
			] as const) {
				await page.keyboard.press(key);
				await eventually(
					() =>
						page
							.locator(".expanded-player-sheet")
							.getAttribute("data-expanded"),
					(expanded) => expanded === open,
					`The key ${key} does nothing`,
				);
			}
			await context.setOffline(false);

			await exit(page);
			const share = card(page, "朗読").getByLabel("Listened to");
			await share.waitFor();
			assert(!(await page.locator("audio").count()), "It goes on by itself");
			await card(page, "朗読").getByRole("button").first().click();
			await waitForBook(page);
			await press(page, "Listen");
			const back = await heard(page, 2.5);
			assert(back.paused && back.seconds < 20, "It is not where it was");

			// Also when the page goes away without a goodbye.
			await control(page, "Play").click();
			const before = await heard(page, back.seconds + 1.5);
			await page.reload();
			await waitForBook(page);
			await heard(page, before.seconds);
			await kit.picture("listening bar");
			await press(page, "Listen");
			await page
				.locator(".read-listen-player-dock")
				.waitFor({ state: "detached" });
		},
	},
	{
		name: "listening: the text follows the voice and leads it",
		async run(kit) {
			const { page } = kit;
			await page.goto(kit.web);
			await filePicker(page).setInputFiles([
				syncedText,
				narrated,
				...narration,
			]);
			await waitForBook(page);
			await press(page, "Read & Listen");
			await control(page, "Play").click();
			await follows(page, "1章の2番目");
			await kit.picture("listening text");

			await control(page, "Seek audio from sentences").click();
			await hideMenu(page);
			// On its letters: its middle is the gap between its two lines. And so
			// far ahead that the voice does not get there by itself meanwhile.
			await page
				.getByText("1章の14番目")
				.first()
				.click({ position: { x: 20, y: 20 } });
			await follows(page, "1章の14番目");
			const { seconds } = await sound(page);
			assert(seconds >= 26 && seconds < 29, `It went to ${seconds} s`);

			// From the end of the first file to the second one, and its chapter.
			await page.locator("audio").evaluate((audio) => {
				(audio as HTMLAudioElement).currentTime = 58.5;
			});
			await follows(page, "3章の1番目");
			const { percent } = await readProgress(page);
			assert(percent > 45 && percent < 60, `The page is at ${percent}%`);

			// Reading goes on from there, and the voice comes back to it.
			await press(page, "Read & Listen");
			await page
				.locator(".read-listen-player-dock")
				.waitFor({ state: "detached" });
			assert(!(await marked(page)), "A sentence is still marked");
			const after = await readProgress(page);
			assert(Math.abs(after.percent - percent) < 5, "The page was lost");
			await press(page, "Read & Listen");
			await follows(page, "3章の");
		},
	},
	{
		name: "listening: each audio finds its book, and can be taken away",
		ownWeb: true,
		device: { viewport: { width: 390, height: 844 } },
		async run(kit) {
			const { page } = kit;
			const problem = page.getByRole("alert");
			await page.goto(kit.web);
			await add(page, narration);
			await problem.getByText("disc 1.wav").waitFor();

			await add(page, [narrated, small("雪国")]);
			await filePicker(page).setInputFiles(narration);
			const question = page.getByRole("dialog", {
				name: "Which book is this audio for?",
			});
			await question.waitFor();
			await kit.picture("listening which book");
			await question.getByRole("button", { name: "雪国" }).click();
			await notNow(page);
			await card(page, "雪国").getByText("With audiobook").waitFor();
			assert(
				!(await card(page, "朗読").getByText("With audiobook").count()),
				"It went to both",
			);

			// The text says which book and which audio it is for.
			await add(page, [syncedText]);
			await problem.getByText("add its audio too").waitFor();
			await (await options(page, "雪国", "Remove audiobook")).click();
			await page
				.getByRole("dialog", { name: "Remove the audiobook of “雪国”?" })
				.getByRole("button", { name: "Remove" })
				.click();
			await card(page, "雪国")
				.getByText("With audiobook")
				.waitFor({ state: "detached" });
			const kept = await page.evaluate(
				() =>
					new Promise<IDBValidKey[]>((resolve) => {
						const opening = indexedDB.open("reader-library");
						opening.onsuccess = () => {
							const asking = opening.result
								.transaction("files")
								.objectStore("files")
								.getAllKeys();
							asking.onsuccess = () => {
								opening.result.close();
								resolve(asking.result);
							};
						};
					}),
			);
			assert(kept.length === 2, `Files are left behind: ${kept}`);

			// From the menu of a book, and over an open one.
			const choosing = page.waitForEvent("filechooser");
			await (await options(page, "雪国", "Add audiobook")).click();
			await (await choosing).setFiles([bookFile("noise.mp3", novel.buffer)]);
			await problem.getByText("this browser cannot play it").waitFor();
			await problem.getByRole("button", { name: "Close" }).click();
			await card(page, "朗読").getByRole("button").first().click();
			await waitForBook(page);
			await drop(page, [...narration, syncedText]);
			await eventually(
				async () => {
					await showMenu(page);
					return header(page, "Read & Listen").isVisible();
				},
				Boolean,
				"The open book did not get its audio",
			);
		},
	},
	{
		name: "listening: it counts in the statistics and goes in a copy",
		async run(kit) {
			const { page, browser } = kit;
			await page.goto(kit.web);
			await filePicker(page).setInputFiles([
				syncedText,
				narrated,
				...narration,
			]);
			await waitForBook(page);
			await press(page, "Read & Listen");
			await control(page, "Play").click();
			await heard(page, 4);
			await exit(page);

			const downloading = page.waitForEvent("download");
			await page.getByRole("button", { name: "Save a copy" }).click();
			const copy = await readFile(await (await downloading).path());
			const elsewhere = await browser.newContext({
				locale: "en-US",
				serviceWorkers: "block",
			});
			try {
				const other = await elsewhere.newPage();
				await other.goto(kit.web);
				await add(other, [bookFile("library-2026-01-01.zip", copy)]);
				await card(other, "朗読").getByLabel("Listened to").waitFor();
				for (const place of [page, other]) {
					await place.getByRole("link", { name: "Statistics" }).click();
					await place.getByRole("button", { name: "Listening" }).click();
					await eventually(
						() => place.getByRole("main").innerText(),
						(text) => /Active days\s+1/.test(text),
						"Listening does not count",
					);
				}
				await kit.picture("listening statistics");
				await other.goBack();
				await card(other, "朗読").getByRole("button").first().click();
				await waitForBook(other);
				await press(other, "Read & Listen");
				await control(other, "Play").click();
				await follows(other, "1章の3番目");
			} finally {
				await elsewhere.close();
			}
		},
	},
];
