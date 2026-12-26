import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultCtcModelForLanguage } from "honomiya/engine";
import { addressOf, CARRIED, type License, licenses } from "./vite";

const web = mkdtempSync(join(tmpdir(), "reader-licenses-"));
afterAll(() => rmSync(web, { recursive: true, force: true }));

async function install(name: string, about: object, words?: string) {
	const folder = join(web, "node_modules", name);
	mkdirSync(folder, { recursive: true });
	await Bun.write(
		join(folder, "package.json"),
		JSON.stringify({ name, version: "1.0.0", license: "MIT", ...about }),
	);
	if (words) await Bun.write(join(folder, "LICENSE.md"), words);
}

/** What a build of these files says, with a worker made of others. */
function build(files: string[], inWorker: string[] = [], also?: string[]) {
	const own = {
		name: "Web",
		license: "MIT",
		url: "https://web",
		files: [join(web, "OWN")],
	};
	const plugin = licenses({ own, also });
	const [worker] = plugin.config().worker.plugins();
	let said = "";
	plugin.configResolved({ root: web });
	worker?.generateBundle(undefined, { "worker.js": { moduleIds: inWorker } });
	plugin.generateBundle.call(
		{ emitFile: ({ source }) => (said = source) },
		undefined,
		{
			"web.js": {
				moduleIds: ["\0virtual", "src/app.ts", ...files.filter(isCode)],
			},
			"font.woff2": {
				originalFileNames: files.filter((file) => !isCode(file)),
			},
		},
	);
	const all: License[] = JSON.parse(said);
	const carried = new Set(CARRIED.map(({ name }) => name));
	return {
		carried: all.flatMap(({ pieces }) =>
			pieces.map(({ name }) => name).filter((name) => carried.has(name)),
		),
		all: all.filter(({ pieces }) => !carried.has(pieces[0]?.name ?? "")),
	};
}
const isCode = (file: string) => /\.js(\?|$)/.test(file);

test("everything in the build is named, also what is only in a worker", async () => {
	await Bun.write(join(web, "OWN"), "Our words");
	await install("one", { repository: "someone/one" }, "Words of a friend");
	await install("two", { homepage: "https://two" }, "Words of a friend");
	await install("a-font", { license: "OFL-1.1" }, "Words of a font");
	await install("styles", {}, "Words of styles");
	await install("unused", {}, "Never seen");
	await install("silent", {});
	// Says how to read the files, not whose they are.
	await Bun.write(join(web, "node_modules/two/esm/package.json"), "{}");

	const { all } = build(
		[
			"node_modules/one/index.js?worker",
			"node_modules/a-font/a.woff2",
			"node_modules/silent/index.js",
		],
		[join(web, "node_modules/two/esm/index.js")],
		["styles"],
	);
	expect(all).toEqual([
		{
			pieces: [{ name: "Web", url: "https://web" }],
			license: "MIT",
			text: "Our words",
		},
		{
			pieces: [
				{
					name: "a-font",
					version: "1.0.0",
					url: "https://www.npmjs.com/package/a-font",
				},
			],
			license: "OFL-1.1",
			text: "Words of a font",
		},
		{
			pieces: [
				{
					name: "one",
					version: "1.0.0",
					url: "https://github.com/someone/one",
				},
				{ name: "two", version: "1.0.0", url: "https://two" },
			],
			license: "MIT",
			text: "Words of a friend",
		},
		{
			pieces: [expect.objectContaining({ name: "silent" })],
			license: "MIT",
			text: "",
		},
		{
			pieces: [expect.objectContaining({ name: "styles" })],
			license: "MIT",
			text: "Words of styles",
		},
	]);
});

test("the models are credited only where a text can be synchronized", async () => {
	await install("honomiya", {}, "Words of Honomiya");
	const models = CARRIED.filter(({ by }) => by === "honomiya");
	const names = models.map(({ name }) => name);
	expect(build([]).carried).not.toContainAnyValues(names);
	expect(build(["node_modules/honomiya/engine.js"]).carried).toEqual(
		expect.arrayContaining(names),
	);
	const texts = join(import.meta.dir, "texts");
	for (const { files } of CARRIED)
		for (const file of files) expect(existsSync(join(texts, file))).toBe(true);
	// A new one, or another in its place, needs its own credit.
	expect(
		["es", "en", "ja"].map((it) => defaultCtcModelForLanguage(it)?.revision),
	).toEqual([
		"quartznet15x5-es.v1",
		"quartznet15x5-en.v1",
		"quartznet15x5-ja.v1",
	]);
});

test("the code of a package is found however it is written", () => {
	for (const written of [
		"some/one",
		"github:some/one",
		"git+https://github.com/some/one.git",
		"git://github.com/some/one.git",
		"git+ssh://git@github.com/some/one.git",
	])
		expect(addressOf(written)).toBe("https://github.com/some/one");
	expect(addressOf(undefined)).toBeUndefined();
});
