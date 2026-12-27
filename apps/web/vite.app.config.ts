import { mergeConfig } from "vite";
import { stylesInABox } from "./styles-in-a-box.ts";
import shared from "./vite.shared.ts";

/**
 * The web as one closed piece, for a page of somebody else's: `mount`, in
 * src/mount.tsx. It works from whatever folder it is served.
 */
export default mergeConfig(shared, {
	base: "./",
	publicDir: false,
	plugins: [stylesInABox()],
	build: {
		outDir: "dist-app",
		cssCodeSplit: false,
		modulePreload: false,
		rolldownOptions: {
			input: "src/mount.tsx",
			preserveEntrySignatures: "strict",
			output: {
				entryFileNames: "app.js",
				chunkFileNames: "assets/[name]-[hash].js",
				assetFileNames: ({ names }: { names: string[] }) =>
					names.some((name) => name.endsWith(".css"))
						? "app.css"
						: "assets/[name]-[hash][extname]",
			},
		},
	},
});
