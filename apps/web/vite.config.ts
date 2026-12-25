import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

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

export default defineConfig({
	plugins: [
		dropWoffFallbacks(),
		dropPdfiumDefaultWasm(),
		tailwindcss(),
		viteReact(),
	],
	resolve: {
		dedupe: ["react", "react-dom", "use-sync-external-store"],
	},
	build: { target: "es2022" },
	// Reachable from a phone on the same network, to try it on a real one.
	server: { port: 3200, strictPort: true, host: true },
	preview: { port: 3200, strictPort: true, host: true },
});
