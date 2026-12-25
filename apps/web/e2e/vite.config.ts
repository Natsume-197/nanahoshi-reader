import { resolve } from "node:path";
import { mergeConfig } from "vite";
import web from "../vite.config";

/** The pages only the checks open, built like the web itself. */
const pages = resolve(import.meta.dirname, "pages");

export default mergeConfig(web, {
	root: pages,
	publicDir: false,
	build: {
		rolldownOptions: {
			input: ["app", "sessions", "read-listen"].map((name) =>
				resolve(pages, `${name}.html`),
			),
		},
	},
});
