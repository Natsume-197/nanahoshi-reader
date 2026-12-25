import "./styles.css";
import { bindReaderLocale } from "@nanahoshi/reader/modules/library";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { language } from "./messages";
import { keepForOffline } from "./offline";
import { followDeviceTheme } from "./page-theme";

document.documentElement.lang = language;
bindReaderLocale(() => language);
followDeviceTheme();
// The shelf comes back to the book just closed, wherever it has moved to.
window.history.scrollRestoration = "manual";
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
if (import.meta.env.PROD) void keepForOffline();
