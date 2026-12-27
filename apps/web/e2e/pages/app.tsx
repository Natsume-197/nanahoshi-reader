/**
 * An app with the reader inside: its files and positions live on a server, and
 * it adds a module the reader knows nothing about.
 */
import "../../src/styles.css";
import "./words.css";
import {
	Reader,
	type ReaderHost,
	type ReaderProgress,
} from "@nanahoshi/reader";
import { words as dictionary } from "@nanahoshi/reader/modules/words";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { card } from "./card";
import { words } from "./words";

/** A red square. */
const LOGO =
	"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'%3E%3Cpath fill='%23d8403d' d='M0 0h1v1H0z'/%3E%3C/svg%3E";
const query = new URLSearchParams(location.search);
const filename = query.get("file") ?? "";
const id = query.get("id") ?? filename;
const progress = `/progress/${id}`;

const host: ReaderHost = {
	openFile: async () => ({ filename, url: `/books/${filename}` }),
	progress: {
		async load(_, { signal }) {
			const response = await fetch(progress, { signal });
			return (await response.json()) as ReaderProgress | null;
		},
		save: (_, update, { keepalive }) =>
			fetch(progress, {
				method: "PUT",
				body: JSON.stringify(update),
				keepalive,
			}),
	},
	locale: () => "en",
};
const modules = [
	...(query.has("words") ? [words] : []),
	...(query.has("dictionary")
		? [dictionary({ panel: query.get("dictionary") as string })]
		: []),
	...(query.has("card")
		? [dictionary({ panel: card, name: "Our words", icon: LOGO })]
		: []),
];

function App() {
	const [open, setOpen] = useState(true);
	return open ? (
		<Reader
			host={host}
			book={{ id, filename, title: "The app's own title", hash: "1" }}
			modules={modules}
			onExit={() => setOpen(false)}
		/>
	) : (
		<h1>The app's library</h1>
	);
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
