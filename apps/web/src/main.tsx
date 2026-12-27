import "./styles.css";
import { bindReaderLocale } from "@nanahoshi/reader/modules/library";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { InstallNotice } from "./install-notice";
import { language } from "./messages";
import { keepForOffline } from "./offline";
import { followDeviceTheme, setChromeColor } from "./page-theme";
import { sync } from "./sync";

/** The page of a dictionary, for whoever publishes the web with one. */
const DICTIONARY: string | undefined = import.meta.env.VITE_DICTIONARY;

document.documentElement.lang = language;
bindReaderLocale(() => language);
followDeviceTheme();
// The shelf comes back to the book just closed, wherever it has moved to.
window.history.scrollRestoration = "manual";
createRoot(document.getElementById("root") as HTMLElement).render(
	<App
		dictionary={
			DICTIONARY
				? { panel: DICTIONARY.replace("{language}", language) }
				: undefined
		}
		sync={sync}
		notice={<InstallNotice />}
		licenses="/licenses.json"
		onTitle={(title) => {
			document.title = title;
		}}
		setChromeColor={setChromeColor}
	/>,
);
if (import.meta.env.PROD) void keepForOffline();
