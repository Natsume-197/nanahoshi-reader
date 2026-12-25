import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { assert } from "../kit";

/** Names each module writes in the browser, which no minifier can change. */
const SESSIONS = "nanahoshi-reading-lifecycle:";
const READ_LISTEN = "read-listen-active-sentence";

/** The web does not use Read & Listen, so none of its code may travel with it. */
export async function modulesApart(web: string, pages: string) {
	const [ofWeb, ofPages] = await Promise.all([code(web), code(pages)]);
	assert(ofPages.has(READ_LISTEN), "Read & Listen has another name");
	assert(
		!ofWeb.has(READ_LISTEN),
		"Read & Listen is downloaded while it is off",
	);

	assert(ofWeb.has(SESSIONS), "The sessions have another name");
	assert(
		!ofWeb.atStart.includes(SESSIONS),
		"The shelf waits for the sessions, which only the reader needs",
	);
}

async function code(folder: string) {
	const assets = join(folder, "assets");
	const names = (await readdir(assets)).filter((name) => name.endsWith(".js"));
	const files = await Promise.all(
		names.map(async (name) => ({
			name,
			text: await Bun.file(join(assets, name)).text(),
		})),
	);
	const pages = (await readdir(folder)).filter((name) => /\.html$/.test(name));
	const html = await Promise.all(
		pages.map((name) => Bun.file(join(folder, name)).text()),
	);
	return {
		has: (mark: string) => files.some(({ text }) => text.includes(mark)),
		/** What a page asks for before showing anything. */
		atStart: files
			.filter(({ name }) => html.some((page) => page.includes(name)))
			.map(({ text }) => text)
			.join("\n"),
	};
}
