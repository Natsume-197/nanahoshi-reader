import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { $ } from "bun";

const repository = resolve(import.meta.dirname, "../../..");
const web = join(repository, "apps/web");

/**
 * How the web would write its imports if it lived somewhere else. Some pages of
 * the checks look inside the reader: the package keeps its files where they were.
 */
const rewritten = (code: string) =>
	code
		.replaceAll("@nanahoshi/reader/app", "nanahoshi-reader-app")
		.replaceAll("@nanahoshi/reader", "nanahoshi-reader")
		.replaceAll("@nanahoshi/parser", "nanahoshi-reader/parser")
		.replaceAll("@nanahoshi/sessions", "nanahoshi-reader/sessions")
		.replaceAll("@nanahoshi/ui/styles", "nanahoshi-reader")
		.replaceAll(
			"../../../../packages/",
			"../../../../node_modules/nanahoshi-reader/",
		);

/**
 * The web again, out of this repository and with the reader installed as anybody
 * would: what `bun run pack` left, and the rest from npm.
 */
export async function webFromPackage(folder: string): Promise<string> {
	const made = join(repository, "dist/npm");
	if (!existsSync(join(made, "package.json")))
		throw new Error("Nothing to try: `bun run pack` goes first");
	const elsewhere = join(folder, "elsewhere");
	const copy = join(elsewhere, "apps/web");
	mkdirSync(copy, { recursive: true });
	for (const name of ["LICENSE", "LICENSE-EXCEPTION.md"])
		cpSync(join(repository, name), join(elsewhere, name));
	for (const name of [
		"src",
		"public",
		"index.html",
		"tsconfig.json",
		"service-worker.js",
		"vite.config.ts",
		"vite.shared.ts",
		"e2e/pages",
		"e2e/vite.config.ts",
	])
		cpSync(join(web, name), join(copy, name), {
			recursive: true,
			filter: (path) => path !== join(web, "public/models"),
		});
	for (const name of readdirSync(copy, { recursive: true, encoding: "utf8" })) {
		if (!/\.(tsx?|css)$/.test(name)) continue;
		const path = join(copy, name);
		writeFileSync(path, rewritten(readFileSync(path, "utf8")));
	}

	const packages: Record<string, string> = {};
	for (const [name, from] of [
		["nanahoshi-reader", made],
		["nanahoshi-reader-app", `${made}-app`],
	] as const) {
		const packed = await $`npm pack --silent --pack-destination ${folder}`
			.cwd(from)
			.text();
		packages[name] = `file:${join(folder, packed.trim())}`;
	}
	const manifest = JSON.parse(
		readFileSync(join(web, "package.json"), "utf8"),
	) as Record<"dependencies" | "devDependencies", Record<string, string>>;
	const { catalog } = JSON.parse(
		readFileSync(join(repository, "package.json"), "utf8"),
	).workspaces as { catalog: Record<string, string> };
	const published = (all: Record<string, string>) =>
		Object.fromEntries(
			Object.entries(all)
				.filter(([, range]) => !range.startsWith("workspace:"))
				.map(([name, range]) => [
					name,
					range === "catalog:" ? catalog[name] : range,
				]),
		);
	writeFileSync(
		join(elsewhere, "package.json"),
		JSON.stringify({
			private: true,
			type: "module",
			dependencies: {
				...published(manifest.dependencies),
				...packages,
			},
			devDependencies: published(manifest.devDependencies),
		}),
	);
	await $`npm install --no-audit --no-fund --ignore-scripts --loglevel=error`
		.cwd(elsewhere)
		.quiet();
	// A server takes these, and nobody makes them easier for Node to read.
	const onServer = ["sessions/overview", "sessions/statistics", "parser"].map(
		(name) => `await import("nanahoshi-reader/${name}");`,
	);
	await $`node --input-type=module -e ${onServer.join(" ")}`.cwd(elsewhere);
	// The few buttons and hooks of the web itself: they are not published.
	for (const name of ["package.json", "src"])
		cpSync(
			join(repository, "packages/ui", name),
			join(elsewhere, "packages/ui", name),
			{ recursive: true },
		);
	mkdirSync(join(elsewhere, "node_modules/@nanahoshi"));
	symlinkSync(
		join(elsewhere, "packages/ui"),
		join(elsewhere, "node_modules/@nanahoshi/ui"),
	);
	// Its types have to be enough for the web, which uses nearly all of it.
	writeFileSync(
		join(copy, "types.json"),
		JSON.stringify({ extends: "./tsconfig.json", include: ["src"] }),
	);
	await $`npx tsc -p types.json`.cwd(copy);
	return copy;
}
