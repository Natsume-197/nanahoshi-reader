import { comic, novel, paper } from "../books";
import {
	assert,
	bookFile,
	type Check,
	eventually,
	openFile,
	readProgress,
	waitForBook,
} from "../kit";

export const startPage: Check[] = [
	{
		name: "start: each kind of file opens in its own way",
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
		name: "start: a reload keeps the book and Back returns to the start",
		async run(kit) {
			const { page } = kit;
			await openFile(kit, novel);
			assert((await page.title()) === "夜の駅", "The tab does not name it");
			const address = page.url();

			await page.reload();
			await waitForBook(page);
			assert(page.url() === address, "The address changed on its own");

			await page.goBack();
			await page.getByRole("heading", { name: "Open a book" }).waitFor();
			await page.goForward();
			await waitForBook(page);

			// The reader's own way out leads to the same place, with no trail.
			await page.getByRole("button", { name: "Show reader menu" }).click();
			await page.getByRole("button", { name: "Exit reader" }).click();
			await page.getByRole("button", { name: /Continue reading/ }).click();
			await waitForBook(page);
		},
	},
	{
		name: "start: an address of a book that is not here shows the start",
		async run({ page, web }) {
			await page.goto(`${web}/?book=somebody-elses`);
			await page.getByRole("heading", { name: "Open a book" }).waitFor();
			assert(new URL(page.url()).search === "", "The address still names it");
		},
	},
	{
		name: "start: a book dropped on the window opens, even over another",
		async run(kit) {
			const { page } = kit;
			const drop = async (name: string, bytes: Buffer) => {
				const data = await page.evaluateHandle(
					({ name, bytes }) => {
						const transfer = new DataTransfer();
						transfer.items.add(new File([Uint8Array.from(bytes)], name));
						return transfer;
					},
					{ name, bytes: [...bytes] },
				);
				await page.dispatchEvent("body", "dragover", { dataTransfer: data });
				await page.dispatchEvent("body", "drop", { dataTransfer: data });
			};
			await page.goto(kit.web);
			await drop(novel.name, novel.buffer);
			await waitForBook(page, "text-paginated");
			await drop(comic.name, comic.buffer);
			await waitForBook(page, "visual");
			await page.goBack();
			await page.getByRole("heading", { name: "Open a book" }).waitFor();
		},
	},
	{
		name: "start: a file that cannot be read says so and leaves a way back",
		async run(kit) {
			const { page, web } = kit;
			await page.goto(web);
			const choose = (name: string) =>
				page
					.locator('input[type="file"]')
					.setInputFiles(bookFile(name, new TextEncoder().encode("nothing")));
			const alert = page.getByRole("alert");

			await choose("notes.txt");
			await alert.getByText(/“notes.txt” cannot be opened/).waitFor();

			for (const name of ["broken.epub", "broken.pdf", "broken.cbz"]) {
				await choose(name);
				await page
					.getByText("This file is damaged, or it is not really a book.")
					.waitFor({ timeout: 20_000 });
				await page.getByRole("button", { name: "Exit reader" }).click();
				await page.getByRole("heading", { name: "Open a book" }).waitFor();
			}
		},
	},
	{
		name: "start: two windows keep each its own book",
		async run(kit) {
			await openFile(kit, novel);
			const second = await kit.context.newPage();
			await openFile({ ...kit, page: second }, comic, "visual");
			await kit.page.bringToFront();
			await eventually(
				() => readProgress(kit.page),
				({ total }) => total > 1000,
				"The first window lost its book",
			);
		},
	},
	{
		name: "start: it speaks the browser's language",
		device: { locale: "es-MX" },
		async run(kit) {
			await kit.page.goto(kit.web);
			await kit.page.getByRole("heading", { name: "Abre un libro" }).waitFor();
			await openFile(kit, novel);
			await kit.page.getByTitle("Salir del lector").waitFor({
				state: "attached",
			});
		},
	},
];
