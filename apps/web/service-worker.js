/**
 * Keeps the web on the device. The build fills in the lists, see `offline` in
 * vite.config.ts. Books are not its business: the library keeps them.
 */
/** What opens the web and the reader. Kept whole, on the first visit. */
const CODE = __CODE__;
/** Fonts and the engines of PDF, RAR or audio: kept when first needed. */
const HEAVY = __HEAVY__;
const CODE_CACHE = "reader-code-__VERSION__";
const HEAVY_CACHE = "reader-heavy";
/** On a very bad connection, waiting any longer is worse than an old version. */
const PATIENCE_MS = 3000;

self.addEventListener("install", (event) => {
	event.waitUntil(
		caches
			.open(CODE_CACHE)
			.then((cache) =>
				cache.addAll([new Request("/", { cache: "reload" }), ...CODE]),
			),
	);
});

// A new version waits for the pages of the old one to close: they may still ask
// for pieces that are no longer on the server.
self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			for (const name of await caches.keys())
				if (name.startsWith("reader-code-") && name !== CODE_CACHE)
					await caches.delete(name);
			const heavy = await caches.open(HEAVY_CACHE);
			for (const request of await heavy.keys())
				if (!HEAVY.includes(new URL(request.url).pathname))
					await heavy.delete(request);
			await self.clients.claim();
		})(),
	);
});

self.addEventListener("message", (event) => {
	const paths = event.data
		.map((address) => new URL(address))
		.filter(({ origin }) => origin === self.location.origin)
		.map(({ pathname }) => pathname)
		.filter((path) => HEAVY.includes(path));
	event.waitUntil(Promise.all(paths.map((path) => heavy(new Request(path)))));
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	const { origin, pathname } = new URL(request.url);
	if (request.method !== "GET" || origin !== self.location.origin) return;
	if (request.mode === "navigate") {
		if (pathname === "/") event.respondWith(page(request));
	} else if (HEAVY.includes(pathname)) event.respondWith(heavy(request));
	else if (CODE.includes(pathname))
		event.respondWith(
			caches.match(request).then((kept) => kept ?? fetch(request)),
		);
});

/** The latest version if it can be had; if not, the kept one. */
async function page(request) {
	const kept = caches.match("/");
	const latest = fetch(request).then((response) =>
		response.ok ? response : undefined,
	);
	const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS));
	const first = await Promise.race([latest, late]).catch(() => undefined);
	return first ?? (await kept) ?? latest.then((it) => it ?? Response.error());
}

async function heavy(request) {
	const cache = await caches.open(HEAVY_CACHE);
	const kept = await cache.match(request.url);
	if (kept) return kept;
	const response = await fetch(request);
	if (response.status === 200)
		await cache.put(request.url, response.clone()).catch(() => {});
	return response;
}
