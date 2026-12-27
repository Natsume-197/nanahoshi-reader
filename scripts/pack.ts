/**
 * Leaves what is published, with the version it is told:
 *
 *   bun run pack 1.2.0
 *
 * - dist/npm: `nanahoshi-reader`, the packages of this repository as one, for an
 *   app made with the same tools.
 * - dist/npm-app: `nanahoshi-reader-app`, the whole web already built, for any
 *   page. It needs nothing else.
 *
 * In the first one the files keep their places, so the paths in the styles go on being true. Each
 * one is reached from what an app can import; the rest is left out.
 */
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { $ } from "bun";

const NAME = "nanahoshi-reader";
/** Only for who opens books outside a browser, and heavy. */
const OPTIONAL = ["@napi-rs/canvas", "node-stream-zip"];
/** What the app has too, and must not be there twice. */
const PEERS: Record<string, string> = {
	react: "^19.3.0",
	"react-dom": "^19.3.0",
};

const root = resolve(import.meta.dirname, "..");
const out = join(root, "dist/npm");
const outApp = join(root, "dist/npm-app");
/** The name of a release, "v1.2.0", is as good. */
const version = (process.argv[2] ?? "0.0.0").replace(/^v/, "");
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version))
	throw new Error(`${version} is not a version, such as 1.2.0`);

interface Manifest {
	version?: string;
	exports: Record<string, string | { types: string; default: string }>;
	dependencies?: Record<string, string>;
}
const manifest = (folder: string): Manifest =>
	JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
const parts = {
	reader: manifest(join(root, "packages/reader")),
	parser: manifest(join(root, "packages/parser")),
	sessions: manifest(join(root, "packages/sessions")),
	ui: manifest(join(root, "packages/ui")),
};
/** It is not on npm, so it goes inside, as it is. */
const honomiyaFolder = realpathSync(
	join(root, "packages/reader/node_modules/honomiya"),
);
const honomiya = manifest(honomiyaFolder);

for (const folder of [out, outApp])
	rmSync(folder, { recursive: true, force: true });
await $`bun run generate`.cwd(root).quiet();
await Promise.all([
	$`bunx tsc -p tsconfig.pack.json`.cwd(root),
	$`bunx vite build --config vite.app.config.ts --outDir ${join(outApp, "app")} --logLevel error`.cwd(
		join(root, "apps/web"),
	),
]);
for (const file of new Bun.Glob("*/src/**/*.css").scanSync(
	join(root, "packages"),
))
	cpSync(join(root, "packages", file), join(out, file));
cpSync(
	join(root, "packages/reader/licenses/texts"),
	join(out, "reader/licenses/texts"),
	{ recursive: true },
);
cpSync(honomiyaFolder, join(out, "honomiya"), {
	recursive: true,
	filter: (path) => path !== join(honomiyaFolder, "node_modules"),
});

/** What can be imported, and the file where each thing is. */
const entries: Record<string, string> = {
	...entriesOf("reader", ""),
	...entriesOf("parser", "/parser"),
	...entriesOf("sessions", "/sessions"),
	"./theme.css": "ui/src/styles/theme.css",
};

function entriesOf(part: keyof typeof parts, prefix: string) {
	return Object.fromEntries(
		Object.entries(parts[part].exports)
			// The other package.
			.filter(([name]) => name !== "./app")
			.map(([name, file]) => [
				`.${prefix}${name.slice(1)}`,
				join(part, builtName(String(file))),
			]),
	);
}
function builtName(file: string) {
	return file.replace(/\.tsx?$/, ".js");
}

/** The types of the built web, with no other package behind them. */
mkdirSync(join(outApp, "types"));
for (const [from, to] of [
	["reader/app/index.d.ts", "index.d.ts"],
	["reader/src/modules/words/messages.d.ts", "messages.d.ts"],
] as const)
	writeFileSync(
		join(outApp, "types", to),
		readFileSync(join(out, from), "utf8").replaceAll(
			"../src/modules/words/messages",
			"./messages.js",
		),
	);

/** Of the packages of others, the ones that are really imported. */
const imported = new Set<string>();
const reached = new Set<string>();
const waiting = Object.values(entries).flatMap((file) =>
	file.endsWith(".js") ? [file, typesOf(file)] : [file],
);
for (const file of waiting) {
	if (reached.has(file)) continue;
	reached.add(file);
	const path = join(out, file);
	if (!existsSync(path)) throw new Error(`${file} was not made`);
	if (/\.css$/.test(file)) continue;
	const isTypes = file.endsWith(".d.ts");
	const code = readFileSync(path, "utf8").replace(
		/(\b(?:from|import)\s*\(?\s*|\bnew URL\(\s*)(["'])([^"'\n]+)\2/g,
		(whole, before: string, quote: string, name: string) => {
			const target = targetOf(name, file, isTypes);
			if (!target) return whole;
			waiting.push(target);
			const path = relative(dirname(file), target).replace(/\.d\.ts$/, ".js");
			return `${before}${quote}${path.startsWith(".") ? path : `./${path}`}${quote}`;
		},
	);
	writeFileSync(path, code);
}

function typesOf(file: string) {
	return file.replace(/\.js$/, ".d.ts");
}

/** The file of ours that a name means, from another one; none if it is of others. */
function targetOf(name: string, from: string, isTypes: boolean) {
	const file = name.startsWith(".")
		? join(dirname(from), name)
		: insideOf(name, isTypes);
	if (!file) {
		// Comments and addresses can look like an import.
		if (/^(node:)?@?[\w.-]+(\/[^:]*)?$/.test(name)) imported.add(name);
		return undefined;
	}
	const plain = file.replace(/\.(d\.ts|tsx?|js)$/, "");
	const found = [
		...(isTypes
			? [`${plain}.d.ts`, `${plain}/index.d.ts`]
			: [`${plain}.js`, `${plain}/index.js`]),
		file,
	].find((path) => /\.\w+$/.test(path) && existsSync(join(out, path)));
	if (!found) throw new Error(`${from} asks for ${name}, which is not there`);
	return found;
}

/** Where a package of this repository keeps what is imported from it. */
function insideOf(name: string, isTypes: boolean) {
	if (name === "honomiya/engine")
		return isTypes ? "honomiya/types/engine.d.ts" : "honomiya/engine.js";
	const [, part, rest = ""] = name.match(/^@nanahoshi\/([^/]+)(\/.*)?$/) ?? [];
	if (!part) return undefined;
	const { exports } = parts[part as keyof typeof parts] ?? {};
	for (const [key, file] of Object.entries(exports ?? {})) {
		const [start = "", end] = key.slice(1).split("*");
		if (end === undefined ? rest === start : rest.startsWith(start))
			return join(part, String(file).replace("*", rest.slice(start.length)));
	}
	throw new Error(`Nothing is called ${name}`);
}

for (const file of new Bun.Glob("**/*").scanSync(out)) {
	const isCode = /\.(js|d\.ts)$/.test(file);
	if (isCode && !reached.has(file)) rmSync(join(out, file));
}
removeEmpty(out);

function removeEmpty(folder: string) {
	for (const entry of readdirSync(folder, { withFileTypes: true }))
		if (entry.isDirectory()) removeEmpty(join(folder, entry.name));
	if (!readdirSync(folder).length) rmSync(folder, { recursive: true });
}

const known: Record<string, string> = Object.assign(
	{},
	...[honomiya, parts.ui, parts.sessions, parts.parser, parts.reader].map(
		({ dependencies }) => dependencies,
	),
);
const { catalog } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
	.workspaces as { catalog: Record<string, string> };
const needed = [
	...new Set(
		[...imported].map((name) =>
			name
				.split("/")
				.slice(0, name.startsWith("@") ? 2 : 1)
				.join("/"),
		),
	),
]
	.filter((name) => !name.startsWith("node:") && !builtinModules.includes(name))
	.sort();
const rangeOf = (name: string) => {
	const range = known[name] === "catalog:" ? catalog[name] : known[name];
	if (!range) throw new Error(`No package.json asks for ${name}`);
	return range;
};
const ranges = (names: string[]) =>
	Object.fromEntries(names.map((name) => [name, rangeOf(name)]));

function writePackage(folder: string, name: string, own: object) {
	const whole = {
		name,
		version,
		description: "",
		license: "AGPL-3.0-only",
		repository: {
			type: "git",
			url: "git+https://github.com/Natsume-197/nanahoshi-reader.git",
		},
		keywords: ["reader", "ebook", "epub", "pdf", "cbz", "audiobook"],
		type: "module",
		...own,
	};
	const text = JSON.stringify(whole, null, "\t");
	writeFileSync(join(folder, "package.json"), `${text}\n`);
	for (const file of ["README.md", "LICENSE", "LICENSE-EXCEPTION.md"])
		cpSync(join(root, file), join(folder, file));
}
writePackage(out, NAME, {
	description:
		"A book reader for the web: EPUB, MOBI, FB2, PDF, comics and audiobooks",
	keywords: ["reader", "ebook", "epub", "pdf", "cbz", "audiobook", "react"],
	// An app that only takes a button must not carry the whole reader.
	sideEffects: ["**/*.css", "**/*.worker.js"],
	exports: Object.fromEntries(
		Object.entries(entries).map(([name, file]) => [
			name,
			file.endsWith(".js")
				? { types: `./${typesOf(file)}`, default: `./${file}` }
				: `./${file}`,
		]),
	),
	dependencies: ranges(
		needed.filter((name) => !(name in PEERS) && !OPTIONAL.includes(name)),
	),
	peerDependencies: { ...PEERS, ...ranges(OPTIONAL) },
	peerDependenciesMeta: Object.fromEntries(
		OPTIONAL.map((name) => [name, { optional: true }]),
	),
});
writePackage(outApp, `${NAME}-app`, {
	description:
		"The whole of Nanahoshi Reader, already built, for any page: a shelf, books and audiobooks",
	exports: {
		".": { types: "./types/index.d.ts", default: "./app/app.js" },
		"./package.json": "./package.json",
	},
});
console.log(`${NAME} ${version}: ${reached.size} files, in dist/npm`);
console.log(`${NAME}-app ${version}: in dist/npm-app`);
