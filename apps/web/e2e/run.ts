/**
 * Opens the reader in a real browser and uses it as a person would.
 *
 *   bun run test:browser            every check
 *   bun run test:browser pdf comic  the ones whose name has one of those words
 *
 * READER_E2E_BROWSER  the browser to use, if it is not the usual Chrome
 * READER_E2E_JOBS     how many checks at once (4)
 * READER_E2E_PICTURES a folder to leave pictures in
 * READER_E2E_PACKAGE  if there is one, the reader is the packages in dist
 * READER_E2E_INSIDE   if there is one, the web is the one inside somebody else's
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Browser, chromium } from "playwright-core";
import { build } from "vite";
import { annotated, comic, novel, paper } from "./books";
import { allCredited, allCreditedInside } from "./checks/all-credited";
import { badBooks } from "./checks/bad-books";
import { insideAPage } from "./checks/inside-a-page";
import { insideAnApp } from "./checks/inside-an-app";
import { library } from "./checks/library";
import { listening } from "./checks/listening";
import { modulesApart, modulesApartInside } from "./checks/modules-apart";
import { readListen } from "./checks/read-listen";
import { reading } from "./checks/reading";
import { sessions } from "./checks/sessions";
import { statistics } from "./checks/statistics";
import { syncing } from "./checks/syncing";
import { webFromPackage } from "./from-package";
import type { Check } from "./kit";

const wanted = process.argv.slice(2);
const isInside = Boolean(process.env.READER_E2E_INSIDE);
const isPacked = Boolean(process.env.READER_E2E_PACKAGE);
const checks = [
	// The longest first, so none is left running alone at the end.
	...readListen,
	...sessions,
	...reading,
	...insideAnApp,
	...insideAPage,
	...badBooks,
	...library,
	...listening,
	...statistics,
	...syncing.map((check) => ({ ...check, ownWeb: true })),
]
	.filter(
		({ ownWeb, sameVersions }) =>
			!(isInside && ownWeb) && !(isPacked && sameVersions),
	)
	.filter(
		({ name }) => !wanted.length || wanted.some((word) => name.includes(word)),
	);
const jobs =
	Number(process.env.READER_E2E_JOBS) || Math.min(4, availableParallelism());
const pictures = process.env.READER_E2E_PICTURES;
if (pictures) mkdirSync(pictures, { recursive: true });
const executablePath =
	process.env.READER_E2E_BROWSER ??
	["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome"].find(existsSync);

const folder = mkdtempSync(join(tmpdir(), "reader-e2e-"));
const site = (source: string, config: string, name: string) =>
	build({
		configFile: join(source, config),
		root: name === "pages" ? undefined : source,
		logLevel: "error",
		build: { outDir: join(folder, name), emptyOutDir: true },
	});

const books = new Map(
	[novel, annotated, comic, paper].map((book) => [book.name, book.buffer]),
);
const positions = new Map<string, object>();

/** The checks' own server: the built files and an app's books and positions. */
function serve(name: string) {
	return Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		async fetch(request) {
			const path = decodeURIComponent(new URL(request.url).pathname);
			const [, area, id = ""] = path.split("/");
			if (area === "books") {
				const book = books.get(id);
				return book
					? new Response(book as unknown as BodyInit)
					: new Response("", { status: 404 });
			}
			if (area === "progress") {
				if (request.method === "PUT") {
					const update = (await request.json()) as object;
					positions.set(id, { ...positions.get(id), ...update });
				}
				return Response.json(positions.get(id) ?? null);
			}
			const file = Bun.file(
				join(folder, name, path === "/" ? "index.html" : path),
			);
			return (await file.exists())
				? new Response(file)
				: new Response("", { status: 404 });
		},
	});
}

const failures: string[] = [];
const report = (name: string, startedAt: number, error?: unknown) => {
	const seconds = ((performance.now() - startedAt) / 1000).toFixed(1);
	console.log(`${error ? "✗" : "✓"} ${name} (${seconds} s)`);
	if (!error) return;
	failures.push(name);
	console.error(error instanceof Error ? error.message : error);
};

const servers: ReturnType<typeof serve>[] = [];
const browsers: Browser[] = [];
try {
	const source = isPacked
		? await webFromPackage(folder)
		: resolve(import.meta.dirname, "..");
	const copy = (from: string, name: string) =>
		cpSync(from, join(folder, name), { recursive: true });
	copy(join(import.meta.dirname, "somebody"), "somebody");
	await Promise.all([
		site(source, "vite.config.ts", "web"),
		site(source, "e2e/vite.config.ts", "pages"),
		// The package brings it built.
		isPacked
			? copy(
					join(source, "../../node_modules/nanahoshi-reader-app/app"),
					"somebody/reader",
				)
			: site(source, "vite.app.config.ts", "somebody/reader"),
	]);
	for (const [name, check, built] of [
		["build: a module that is off is not downloaded", modulesApart, "web"],
		["build: whoever made a part of it is credited", allCredited, "web"],
		[
			"build: nor is it inside a page of somebody else's",
			modulesApartInside,
			"somebody/reader",
		],
		[
			"build: whoever made a part of that is credited too",
			allCreditedInside,
			"somebody/reader",
		],
	] as const) {
		if (wanted.length && !wanted.some((word) => name.includes(word))) continue;
		const startedAt = performance.now();
		const error = await check(join(folder, built)).then(
			() => undefined,
			(reason) => reason,
		);
		report(name, startedAt, error);
	}
	servers.push(serve("web"), serve("pages"), serve("somebody"));
	const [own, pages, somebody] = servers.map(
		({ port }) => `http://127.0.0.1:${port}`,
	);
	const web = isInside ? somebody : own;

	const run = async (check: Check, browser: Browser) => {
		if (!web || !pages || !somebody) return;
		const startedAt = performance.now();
		const context = await browser.newContext({
			locale: "en-US",
			// Only the checks about it need the web kept on the device.
			serviceWorkers: "block",
			viewport: { width: 1280, height: 900 },
			...check.device,
		});
		const crashes: string[] = [];
		context.on("weberror", (error) => crashes.push(error.error().message));
		// Nor may the web need what its own policy forbids. Chrome only writes
		// some of it in the console.
		await context.addInitScript(() =>
			document.addEventListener("securitypolicyviolation", (event) =>
				console.error(
					`Content Security Policy: ${event.violatedDirective} ${event.blockedURI}`,
				),
			),
		);
		context.on("console", (message) => {
			const text = message.text();
			if (!check.forbidden && text.includes("Content Security Policy"))
				crashes.push(text);
		});
		const page = await context.newPage();
		page.setDefaultTimeout(10_000);
		const picture = async (name: string) => {
			if (!pictures || page.isClosed()) return;
			const file = name.replace(/[^\p{L}\p{N}-]+/gu, "-");
			await page.screenshot({ path: join(pictures, `${file}.png`) });
		};
		let error: unknown;
		try {
			await check.run({
				browser,
				context,
				page,
				web,
				pages,
				somebody,
				picture,
			});
			if (crashes.length)
				error = new Error(`The page broke: ${crashes.join(" | ")}`);
		} catch (reason) {
			error = reason;
			await picture(`failed ${check.name}`).catch(() => {});
		}
		await context.close();
		report(check.name, startedAt, error);
	};
	const queue = [...checks];
	await Promise.all(
		Array.from({ length: jobs }, async () => {
			// One each: the windows of a single browser wait for each other to draw.
			const browser = await chromium.launch({
				executablePath,
				// PDFs arrive in parts and the disk cache of a fresh profile can fail.
				args: ["--disk-cache-size=0", "--media-cache-size=0"],
			});
			browsers.push(browser);
			for (let check = queue.shift(); check; check = queue.shift())
				await run(check, browser);
		}),
	);
} finally {
	await Promise.all(browsers.map((browser) => browser.close()));
	for (const server of servers) server.stop(true);
	rmSync(folder, { recursive: true, force: true });
}
console.log(
	failures.length
		? `\n${failures.length} failed:\n  ${failures.join("\n  ")}`
		: `\nAll ${checks.length} browser checks passed`,
);
process.exit(failures.length ? 1 : 0);
