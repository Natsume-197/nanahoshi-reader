import { Button } from "@nanahoshi/ui/components/button";
import { DeviceMobile, X } from "@phosphor-icons/react";
import { useState, useSyncExternalStore } from "react";
import { text } from "./messages";

/** Chrome, Edge and the rest of their family; TypeScript does not know it. */
interface InstallOffer extends Event {
	prompt(): Promise<unknown>;
}

let offer: InstallOffer | undefined;
const listeners = new Set<() => void>();
const setOffer = (next: InstallOffer | undefined) => {
	offer = next;
	for (const listener of listeners) listener();
};
// Heard from the start: it comes only once, maybe with a book open.
window.addEventListener("beforeinstallprompt", (event) => {
	event.preventDefault();
	setOffer(event as InstallOffer);
});
window.addEventListener("appinstalled", () => setOffer(undefined));

const REFUSED = "reader-web-install-refused";

/** iPhones and iPads offer nothing: it has to be explained. */
const isAppleBrowser = () =>
	"standalone" in navigator && navigator.standalone === false;

/** Says that it can be installed, until somebody does it or does not want to. */
export function InstallNotice() {
	const offered = useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => offer,
	);
	const [refused, setRefused] = useState(() => {
		try {
			return localStorage.getItem(REFUSED) !== null;
		} catch {
			return true;
		}
	});
	const apple = isAppleBrowser();
	if (refused || (!offered && !apple)) return null;
	return (
		<aside className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
			<DeviceMobile
				aria-hidden="true"
				className="mt-0.5 size-5 shrink-0 text-muted-foreground"
			/>
			<div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
				<div className="min-w-0 flex-1 basis-56">
					<p className="font-medium">{text.installTitle}</p>
					<p className="text-pretty text-muted-foreground">
						{apple ? text.installApple : text.installHint}
					</p>
				</div>
				{offered && (
					<Button className="h-10 px-4" onClick={() => void offered.prompt()}>
						{text.install}
					</Button>
				)}
			</div>
			<button
				type="button"
				aria-label={text.notNow}
				onClick={() => {
					setRefused(true);
					try {
						localStorage.setItem(REFUSED, "1");
					} catch {
						// It will be asked again; nothing else is lost.
					}
				}}
				className="-m-1.5 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
		</aside>
	);
}
