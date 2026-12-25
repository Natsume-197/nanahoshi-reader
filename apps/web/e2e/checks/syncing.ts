import type { Route } from "playwright-core";
import { narrated, narration, syncedText } from "../books";
import {
	assert,
	type Check,
	eventually,
	filePicker,
	hideMenu,
	type Kit,
	showMenu,
	waitForBook,
} from "../kit";
import {
	foreign,
	lines,
	model,
	other,
	spoken,
	vocabulary,
	voice,
} from "../speech";

type Page = Kit["page"];

/** The text of a book is made to follow its audiobook, in the browser itself. */

const dialog = (page: Page) => page.getByRole("dialog");
const press = (page: Page, name: string) =>
	dialog(page).getByRole("button", { name, exact: true }).click();
const says = (page: Page, text: string) =>
	dialog(page).getByText(text).first().waitFor({ timeout: 30_000 });
const card = (page: Page, title: string) =>
	page.getByRole("listitem").filter({ hasText: title });

/** Serves the model of the checks, when it is let. */
async function serveModel(page: Page) {
	let ready = () => {};
	const allowed = new Promise<void>((resolve) => {
		ready = resolve;
	});
	let asked = 0;
	const answer = async (route: Route) => {
		const words = route.request().url().includes("vocab");
		if (!words) {
			asked++;
			await allowed;
		}
		await route
			.fulfill({ body: words ? vocabulary : model })
			// The page that asked for it was closed.
			.catch(() => {});
	};
	await page.route("**/models/**", answer);
	return { ready, asked: () => asked };
}

async function add(page: Page, files: Parameters<Page["setInputFiles"]>[1]) {
	await filePicker(page).setInputFiles(files);
}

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
const header = (page: Page, name: string) =>
	page.locator("[data-reader-header]").getByRole("button", { name });

export const syncing: Check[] = [
	{
		name: "sync: an audiobook that arrives is offered it, and the text follows",
		async run({ page, web, picture }) {
			const { ready } = await serveModel(page);
			await page.goto(web);
			await add(page, [spoken, ...voice]);
			await waitForBook(page);
			await says(page, "Make the text follow the voice");
			await picture("sync offer");
			await press(page, "Sync");
			await says(page, "Getting ready…");
			await press(page, "Close");
			// The book goes on being read, up to its second chapter.
			const [first, , sentence] = lines[1] as [string, string, string];
			await eventually(
				async () => {
					await page.keyboard.press("ArrowRight");
					return page.getByText(first).first().isVisible();
				},
				Boolean,
				"There is no second chapter",
			);
			await showMenu(page);
			await header(page, "Sync text and audio").click();
			ready();
			await says(page, "The text now follows the voice");
			await press(page, "Read & Listen");
			const dock = page.locator(".read-listen-player-dock");
			await dock.waitFor();
			// The voice comes to the page, and not the page to the voice.
			const voiceAt = () =>
				page
					.locator("audio")
					.evaluate((audio) => (audio as HTMLAudioElement).currentTime);
			// From the last sentence before the title, which nobody reads aloud.
			await eventually(
				voiceAt,
				(seconds) => seconds > 30,
				"The voice did not go to the second chapter",
			);

			await dock
				.getByRole("button", { name: "Seek audio from sentences" })
				.click();
			await hideMenu(page);
			await page.getByText(sentence).first().click();
			await follows(page, sentence);
			const seconds = await voiceAt();
			// Two sentences before it, of 184 frames of 20 ms, and its own pause.
			// The model of these checks is not late, but its times are corrected.
			const expected = (2 * 184 + 40) * 0.02 - 1.228;
			assert(
				Math.abs(seconds - expected) < 0.5,
				`It is heard at ${seconds} s and not at ${expected} s`,
			);
			await picture("sync following");
		},
	},
	{
		name: "sync: it goes on after closing the page, and can be stopped",
		async run({ page, web }) {
			const { ready, asked } = await serveModel(page);
			await page.goto(web);
			await add(page, [spoken, ...voice]);
			await says(page, "Make the text follow the voice");
			await press(page, "Not now");
			// Later, from the bar of the reader.
			await showMenu(page);
			await header(page, "Sync text and audio").click();
			await press(page, "Sync");
			await says(page, "Getting ready…");
			await eventually(
				async () => asked(),
				(times) => times === 1,
				"No model",
			);

			await page.goto(web);
			await card(page, "ことば").getByText("Getting ready…").waitFor();
			const menu = async (option: string) => {
				await page
					.getByRole("button", { name: "Options for “ことば”" })
					.click();
				await page.getByRole("menuitem", { name: option }).click();
			};
			await menu("Sync text and audio");
			await press(page, "Stop");
			await says(page, "Make the text follow the voice");
			await press(page, "Sync");
			await says(page, "Getting ready…");
			await press(page, "Close");
			await page.reload();
			ready();
			await card(page, "ことば")
				.getByText("Ready to read and listen")
				.waitFor({ timeout: 30_000 });
			// Now it is one more book with its text: nothing is asked again.
			await card(page, "ことば").getByRole("button").first().click();
			await waitForBook(page);
			await showMenu(page);
			await header(page, "Read & Listen").waitFor();
			assert(!(await dialog(page).count()), "It asks again");
		},
	},
	{
		name: "sync: whoever was only listening goes on from there",
		async run({ page, web }) {
			const { ready } = await serveModel(page);
			await page.goto(web);
			await add(page, [spoken, ...voice]);
			await waitForBook(page);
			await press(page, "Sync");
			await press(page, "Close");
			await showMenu(page);
			await header(page, "Listen").click();
			const audio = page.locator("audio");
			await eventually(
				() =>
					audio.evaluate((element) => {
						const audio = element as HTMLAudioElement;
						if (audio.currentTime < 10) audio.currentTime = 20;
						return audio.currentTime;
					}),
				(seconds) => seconds >= 20,
				"The audio does not move",
			);
			await page
				.locator(".read-listen-player-dock")
				.getByRole("button", { name: "Play", exact: true })
				.click();
			await page.waitForTimeout(1500);
			await showMenu(page);
			await header(page, "Listen").click();
			ready();
			const follow = header(page, "Read & Listen");
			await eventually(
				async () => {
					await showMenu(page);
					return follow.isVisible();
				},
				Boolean,
				"It was not synchronized",
			);
			await follow.click();
			await follows(page, lines[0]?.[5] as string);
		},
	},
	{
		name: "sync: the file that Honomiya made does too",
		async run({ page, web, picture }) {
			await page.goto(web);
			await add(page, [narrated, ...narration]);
			await says(page, "Make the text follow the voice");
			const file = dialog(page).getByLabel("I already have the Honomiya file");
			await picture("sync file");

			await file.setInputFiles({ ...syncedText, buffer: Buffer.from("{}") });
			await says(page, "is not the file that Honomiya makes");
			const ofAnother = JSON.parse(syncedText.buffer.toString());
			ofAnother.sources.ebook.sha256 = "0".repeat(64);
			await file.setInputFiles({
				...syncedText,
				buffer: Buffer.from(JSON.stringify(ofAnother)),
			});
			await says(page, "is for another book");
			await picture("sync file of another");
			await press(page, "Not now");

			// From the open book, which goes on where it is until it is asked.
			await waitForBook(page);
			await showMenu(page);
			await header(page, "Sync text and audio").click();
			assert(
				!(await dialog(page).getByRole("alert").count()),
				"It still complains about the last file",
			);
			await file.setInputFiles(syncedText);
			await says(page, "The text now follows the voice");
			await press(page, "Read & Listen");
			await page
				.locator(".read-listen-player-dock")
				.getByRole("button", { name: "Play", exact: true })
				.click();
			await follows(page, "1章の2番目");

			// It is kept, as if it had been synchronized here.
			await page.reload();
			await waitForBook(page);
			await showMenu(page);
			await header(page, "Read & Listen").waitFor();
		},
	},
	{
		name: "sync: it says when it cannot be done",
		async run({ page, web }) {
			const { ready } = await serveModel(page);
			ready();
			await page.goto(web);
			await add(page, [other, ...voice]);
			await says(page, "Make the text follow the voice");
			await press(page, "Sync");
			await says(page, "does not seem to be this book");
			await press(page, "Close");

			// No use in offering it for this one, but whoever looks for it is told.
			await page.goto(web);
			await add(page, [foreign, ...voice]);
			await waitForBook(page);
			await showMenu(page);
			await header(page, "Sync text and audio").click();
			await says(page, "only books in Japanese, Spanish and English");
		},
	},
];
