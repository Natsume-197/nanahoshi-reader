import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { language } from "./messages";
import { followDeviceTheme } from "./page-theme";

document.documentElement.lang = language;
followDeviceTheme();
createRoot(document.getElementById("root") as HTMLElement).render(<App />);
