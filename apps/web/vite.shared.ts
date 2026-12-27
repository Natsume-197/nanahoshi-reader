import { resolve } from "node:path";
import { licenses } from "@nanahoshi/reader/licenses";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { SOURCE } from "./src/source.ts";

// Every browser that can run the reader reads woff2: the woff copies are dead weight.
function dropWoffFallbacks(): Plugin {
	return {
		name: "drop-woff-fallbacks",
		enforce: "pre",
		transform(code, id) {
			if (!id.includes("@fontsource") || !id.endsWith(".css")) return;
			return code.replace(
				/,\s*url\([^)]+\.woff\)\s*format\(['"]woff['"]\)/g,
				"",
			);
		},
	};
}

// The engine always receives the reader's own pdfium.wasm, so pdfium's
// new URL() fallback would only add a second copy of 5 MB to the build.
function dropPdfiumDefaultWasm(): Plugin {
	return {
		name: "drop-pdfium-default-wasm",
		enforce: "pre",
		transform(code, id) {
			if (!id.includes("@embedpdf/pdfium") || !id.endsWith(".js")) return;
			return code.replace(
				"new URL('pdfium.wasm', import.meta.url).href",
				"'pdfium.wasm'",
			);
		},
	};
}

/** The same for the web and for the piece that goes in the page of others. */
export default defineConfig({
	plugins: [
		dropWoffFallbacks(),
		dropPdfiumDefaultWasm(),
		tailwindcss(),
		viteReact(),
		licenses({
			own: {
				name: "Nanahoshi Reader",
				license: "AGPL-3.0-only",
				url: SOURCE,
				files: ["LICENSE", "LICENSE-EXCEPTION.md"].map((name) =>
					resolve(import.meta.dirname, "../..", name),
				),
			},
			also: ["tailwindcss", "tw-animate-css", "shadcn"],
		}),
	],
	resolve: {
		dedupe: ["react", "react-dom", "use-sync-external-store"],
	},
	// Zod looks at whether it may write code of its own, and a page whose policy
	// forbids it takes that for an attack. Nor does it share this with the page's.
	define: {
		"globalThis.__zod_globalConfig": JSON.stringify({ jitless: true }),
	},
	build: { target: "es2022" },
});
