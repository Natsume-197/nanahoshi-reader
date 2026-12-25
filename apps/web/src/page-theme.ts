const dark = window.matchMedia("(prefers-color-scheme: dark)");
const PAGE_COLORS = { light: "#fbf8f5", dark: "#1a1a1d" };
let bookColor: string | null = null;

/** The start page is light or dark like the device; a book brings its own theme. */
export function followDeviceTheme() {
	const apply = () => {
		document.documentElement.classList.toggle("dark", dark.matches);
		paintChrome();
	};
	apply();
	dark.addEventListener("change", apply);
}

/** What the browser paints around the page; null for the start page's own. */
export function setChromeColor(color: string | null) {
	bookColor = color;
	paintChrome();
}

function paintChrome() {
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute(
			"content",
			bookColor ?? PAGE_COLORS[dark.matches ? "dark" : "light"],
		);
}
