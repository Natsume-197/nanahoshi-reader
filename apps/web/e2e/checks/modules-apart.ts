import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { assert } from "../kit";

/** Names each module writes in the browser, which no minifier can change. */
const SESSIONS = "nanahoshi-reading-lifecycle:";
const PLAYER = "audio-jump-back";
const READ_LISTEN = "read-listen-active-sentence";
/** What reads the title and the chapters of an audio file. */
const AUDIO_TAGS = "com.apple.iTunes";
/** What makes the text of a book follow its audio. */
const SYNC = "reader-sync-models";
const OF_AUDIO = [PLAYER, READ_LISTEN, AUDIO_TAGS];

/** Each part of the web is downloaded when it is needed, and not before. */
export async function modulesApart(web: string) {
	assertApart(await code(web), [...OF_AUDIO, SYNC]);
	const kept = await Bun.file(join(web, "service-worker.js")).text();
	const [atInstall] = kept.match(/const CODE = .*/) ?? [];
	assert(
		atInstall?.includes("/assets/") && !atInstall.includes(".worker-"),
		"The engines are kept on every device, used or not",
	);
}

/** Nor when it is in the page of somebody else, without what listens. */
export async function modulesApartInside(app: string) {
	const built = await code(app);
	assertApart(built, OF_AUDIO);
	const files = await readdir(app, { recursive: true });
	assert(
		!built.all.includes(SYNC) && !files.some((name) => /ort-|onnx/.test(name)),
		"It carries an engine that nobody can start",
	);
	assert(!existsSync(join(app, "index.html")), "It is a page by itself");
	const styles = files.filter((name) => name.endsWith(".css"));
	assert(styles.join() === "app.css", `Its styles are in ${styles}`);
}

type Code = Awaited<ReturnType<typeof code>>;

function assertApart({ all, atStart, toRead }: Code, ofAudio: string[]) {
	for (const mark of [SESSIONS, ...ofAudio]) {
		assert(all.includes(mark), `Nothing is called ${mark} any more`);
		assert(!atStart.includes(mark), `The shelf waits for ${mark}`);
	}
	assert(toRead.includes(SESSIONS), "Reading is not counted from the start");
	for (const mark of ofAudio)
		assert(!toRead.includes(mark), `A book without audio downloads ${mark}`);
}

async function code(folder: string) {
	const paths = await readdir(folder, { recursive: true });
	const files = new Map(
		await Promise.all(
			paths
				.filter((path) => path.endsWith(".js"))
				.map(
					async (path) =>
						[
							basename(path),
							await Bun.file(join(folder, path)).text(),
						] as const,
				),
		),
	);
	const names = [...files.keys()];
	/** These, and what each one asks for before it can do anything. */
	const together = (first: string[]) => {
		const found = new Set(first);
		for (const name of found)
			for (const [, other] of (files.get(name) ?? "").matchAll(
				/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g,
			))
				if (other) found.add(basename(other));
		return [...found].map((name) => files.get(name)).join("\n");
	};
	const page = Bun.file(join(folder, "index.html"));
	const first = (await page.exists()) ? await page.text() : "app.js";
	const start = names.filter((name) => first.includes(name));
	const reading = names.filter((name) => name.startsWith("reading-"));
	assert(start.length && reading.length === 1, "The files have other names");
	return {
		all: [...files.values()].join("\n"),
		atStart: together(start),
		toRead: together([...start, ...reading]),
	};
}
