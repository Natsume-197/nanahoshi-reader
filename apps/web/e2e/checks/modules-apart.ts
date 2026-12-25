import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { assert } from "../kit";

/** Names each module writes in the browser, which no minifier can change. */
const SESSIONS = "nanahoshi-reading-lifecycle:";
const PLAYER = "audio-jump-back";
const READ_LISTEN = "read-listen-active-sentence";
/** What reads the title and the chapters of an audio file. */
const AUDIO_TAGS = "com.apple.iTunes";
/** What makes the text of a book follow its audio. */
const SYNC = "reader-sync-models";

/** Each part of the web is downloaded when it is needed, and not before. */
export async function modulesApart(web: string) {
	const { all, atStart, toRead } = await code(web);
	for (const mark of [SESSIONS, PLAYER, READ_LISTEN, AUDIO_TAGS, SYNC]) {
		assert(all.includes(mark), `Nothing is called ${mark} any more`);
		assert(!atStart.includes(mark), `The shelf waits for ${mark}`);
	}
	const kept = await Bun.file(join(web, "service-worker.js")).text();
	const [atInstall] = kept.match(/const CODE = .*/) ?? [];
	assert(
		atInstall?.includes("/assets/") && !atInstall.includes(".worker-"),
		"The engines are kept on every device, used or not",
	);
	assert(toRead.includes(SESSIONS), "Reading is not counted from the start");
	for (const mark of [PLAYER, READ_LISTEN, AUDIO_TAGS, SYNC])
		assert(!toRead.includes(mark), `A book without audio downloads ${mark}`);
}

async function code(folder: string) {
	const assets = join(folder, "assets");
	const names = (await readdir(assets)).filter((name) => name.endsWith(".js"));
	const files = new Map(
		await Promise.all(
			names.map(
				async (name) =>
					[name, await Bun.file(join(assets, name)).text()] as const,
			),
		),
	);
	/** These, and what each one asks for before it can do anything. */
	const together = (first: string[]) => {
		const found = new Set(first);
		for (const name of found)
			for (const [, other] of (files.get(name) ?? "").matchAll(
				/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g,
			))
				if (other) found.add(other);
		return [...found].map((name) => files.get(name)).join("\n");
	};
	const page = await Bun.file(join(folder, "index.html")).text();
	const start = names.filter((name) => page.includes(name));
	const reading = names.filter((name) => name.startsWith("reading-"));
	assert(start.length && reading.length === 1, "The files have other names");
	return {
		all: [...files.values()].join("\n"),
		atStart: together(start),
		toRead: together([...start, ...reading]),
	};
}
