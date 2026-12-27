import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mergeConfig, type Plugin } from "vite";
import shared from "./vite.shared.ts";

// A book that got past the cleaning finds the page closed. Written in the page
// itself, so that it goes with it to whatever server has it.
function pagePolicy(): Plugin {
	let dictionary = "";
	return {
		name: "page-policy",
		apply: "build",
		configResolved({ env }) {
			const page: string = env.VITE_DICTIONARY ?? "";
			const [origin = "'self'"] =
				page.replace("{language}", "*").match(/^https?:\/\/[^/]+/) ?? [];
			if (page) dictionary = ` ${origin}`;
		},
		// The pages of the checks have none: there the cleaning is alone.
		transformIndexHtml: (_, { path }) =>
			path === "/index.html"
				? [
						{
							tag: "meta",
							injectTo: "head-prepend",
							attrs: {
								"http-equiv": "Content-Security-Policy",
								content: [
									"default-src 'self'",
									"script-src 'self' 'wasm-unsafe-eval'",
									"worker-src 'self' blob:",
									// The style of each word is in the text of the book.
									"style-src 'self' 'unsafe-inline'",
									"img-src 'self' blob: data:",
									"media-src 'self' blob:",
									// A PDF is printed from a frame.
									`frame-src blob:${dictionary}`,
									"object-src 'none'",
									"base-uri 'none'",
									"form-action 'none'",
								].join("; "),
							},
						},
					]
				: [],
	};
}

// Tells the service worker what the build is made of, to keep it on the device.
function offline(): Plugin {
	return {
		name: "offline",
		apply: "build",
		enforce: "post",
		generateBundle(_, bundle) {
			const template = readFileSync(
				new URL("./service-worker.js", import.meta.url),
				"utf8",
			);
			const paths = Object.keys(bundle).map((name) => `/${name}`);
			// A worker brings all it needs with it, and most people never use it.
			const heavy = paths.filter((path) =>
				/\.(wasm|woff2)$|\.worker-[^/]+\.js$/.test(path),
			);
			const code = paths.filter(
				(path) => /\.(js|css)$/.test(path) && !heavy.includes(path),
			);
			// File names change with what they hold, all but that of the page.
			const version = createHash("sha256").update(template + code.join());
			for (const file of Object.values(bundle))
				if (file.type === "asset" && file.fileName.endsWith(".html"))
					version.update(file.source);
			this.emitFile({
				type: "asset",
				fileName: "service-worker.js",
				source: template
					.replace("__CODE__", JSON.stringify(code))
					.replace("__HEAVY__", JSON.stringify(heavy))
					.replace("__VERSION__", version.digest("hex").slice(0, 12)),
			});
		},
	};
}

export default mergeConfig(shared, {
	plugins: [pagePolicy(), offline()],
	// Reachable from a phone on the same network, to try it on a real one.
	server: { port: 3200, strictPort: true, host: true },
	preview: { port: 3200, strictPort: true, host: true },
});
