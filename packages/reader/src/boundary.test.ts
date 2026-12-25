import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";

/** Every import of the package: the file, what it asks for and, if local, where. */
async function* imports() {
	for await (const path of new Bun.Glob("**/*.{ts,tsx}").scan(
		import.meta.dir,
	)) {
		if (path.includes("paraglide/")) continue;
		const source = await readFile(`${import.meta.dir}/${path}`, "utf8");
		for (const [, specifier] of source.matchAll(
			/(?:from|import|import\(|mock\.module\()\s*["']([^"']+)["']/g,
		)) {
			if (!specifier) continue;
			const target = specifier.startsWith(".")
				? relative(
						import.meta.dir,
						resolve(dirname(`${import.meta.dir}/${path}`), specifier),
					)
				: undefined;
			yield { path, specifier, target };
		}
	}
}

// Any app can embed the reader; it depends on workspace packages only.
test("the reader imports nothing from an app", async () => {
	const violations: string[] = [];
	for await (const { path, specifier, target } of imports())
		if (specifier.startsWith("@/") || target?.startsWith(".."))
			violations.push(`${path}: ${specifier}`);
	expect(violations).toEqual([]);
});

// A module nobody lists is never downloaded, and the reader works without it.
test("the reader itself imports no module", async () => {
	const violations: string[] = [];
	let checked = 0;
	for await (const { path, specifier, target } of imports()) {
		// The test that opens a book with them needs them all.
		if (path.startsWith("modules/") || path === "reader.test.tsx") continue;
		checked++;
		if (target?.startsWith("modules/"))
			violations.push(`${path}: ${specifier}`);
	}
	expect(violations).toEqual([]);
	expect(checked).toBeGreaterThan(300);
});

// Statistics are drawn from sessions, the bar of the player has the buttons of
// Read & Listen, the library keeps what both of them play, and synchronizing
// makes the text of one follow the audio of the other.
test("modules only lean on the ones they need", async () => {
	const allowed: Record<string, string[]> = {
		statistics: ["sessions"],
		player: ["read-listen"],
		library: ["player", "read-listen"],
		sync: ["library", "read-listen"],
	};
	const violations: string[] = [];
	for await (const { path, specifier, target } of imports()) {
		const module = path.match(/^modules\/([^/]+)\//)?.[1];
		const other = target?.match(/^modules\/([^/]+)\//)?.[1];
		if (!module || !other || other === module) continue;
		if (!allowed[module]?.includes(other))
			violations.push(`${path}: ${specifier}`);
	}
	expect(violations).toEqual([]);
});
