import "./styles.css";
import type { mount as Mount, ReaderView } from "@nanahoshi/reader/app";
import { bindReaderLocale } from "@nanahoshi/reader/modules/library";
import { setPageAround } from "@nanahoshi/ui/lib/page-around";
import { createRoot } from "react-dom/client";
import { bindNavigation } from "./address";
import { App } from "./app";
import { language, speak } from "./messages";

bindReaderLocale(() => language);

/** The rest of the build is around this file, wherever it is served from. */
const beside = (name: string) => new URL(name, import.meta.url).href;

/** It stays in the page: what it says is only for the boxes. */
let styles: Promise<void> | undefined;
function loadStyles() {
	styles ??= new Promise((resolve) => {
		const link = document.createElement("link");
		link.rel = "stylesheet";
		link.href = beside("app.css");
		link.onload = () => resolve();
		link.onerror = () => {
			// The next one tries again.
			styles = undefined;
			link.remove();
			resolve();
		};
		document.head.append(link);
	});
	return styles;
}

/** What the page around sees of the reader. See styles-in-a-box.ts. */
function boxIn(parent: HTMLElement) {
	const box = document.createElement("div");
	box.dataset.nanahoshi = "";
	return parent.appendChild(box);
}

export const mount: typeof Mount = (element, given = {}) => {
	let options = given;
	const box = boxIn(element);
	// Menus and dialogs are over everything, so they cannot be inside `element`.
	const floating = boxIn(document.body);
	const root = createRoot(box);
	const device = window.matchMedia("(prefers-color-scheme: dark)");

	const view: ReaderView = { title: "", reading: false, color: null };
	let isTelling = false;
	const tell = (change: Partial<ReaderView>) => {
		Object.assign(view, change);
		if (isTelling) return;
		isTelling = true;
		// What changes at the same time is told once.
		queueMicrotask(() => {
			isTelling = false;
			options.onView?.({ ...view });
		});
	};

	let isReady = false;
	const draw = () => {
		if (!isReady) return;
		speak(options.language ?? navigator.language);
		bindNavigation(options.navigate);
		setPageAround({ floating, layer: "nanahoshi" });
		for (const each of [box, floating]) {
			each.lang = language;
			each.dataset.nanahoshi =
				(options.dark ?? device.matches) ? "dark" : "light";
		}
		root.render(
			<App
				key={language}
				dictionary={options.dictionary}
				licenses={beside("licenses.json")}
				onTitle={(title) => tell({ title })}
				onReading={(reading) => {
					// A book takes the window; the rest, only the element it was given.
					box.toggleAttribute("data-fills", !reading);
					tell({ reading });
				}}
				setChromeColor={(color) => tell({ color })}
			/>,
		);
	};
	device.addEventListener("change", draw);
	void loadStyles().then(() => {
		isReady = true;
		draw();
	});

	return {
		update(changed) {
			options = { ...options, ...changed };
			draw();
		},
		unmount() {
			options = {};
			device.removeEventListener("change", draw);
			root.unmount();
			setPageAround(undefined);
			box.remove();
			floating.remove();
		},
	};
};
