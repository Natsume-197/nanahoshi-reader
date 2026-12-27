import type { License } from "@nanahoshi/reader/licenses";
import { ArrowSquareOut, CaretRight } from "@phosphor-icons/react";
import { Suspense, use, useState } from "react";
import type { Go } from "./address";
import { InnerPage } from "./inner-page";
import { text } from "./messages";
import { SOURCE } from "./source";

/** Whose work this is, under what conditions, and where its code is. */
export default function Licenses({ go, list }: { go: Go; list: string }) {
	const [all] = useState(() => load(list));
	return (
		<InnerPage go={go}>
			<div className="max-w-3xl">
				<h1 className="font-bold text-3xl tracking-tight">{text.licenses}</h1>
				<p className="mt-4 text-pretty leading-relaxed">{text.freeSoftware}</p>
				<p className="mt-2 text-muted-foreground text-sm">
					Copyright © 2026 Natsume-197 and contributors
				</p>
				<a
					href={SOURCE}
					target="_blank"
					rel="noreferrer"
					className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 font-medium text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
				>
					{text.sourceCode}
					<ArrowSquareOut aria-hidden="true" className="size-4" />
				</a>
				<p className="mt-10 mb-3 text-pretty text-muted-foreground text-sm">
					{text.carries}
				</p>
				<Suspense>
					<List all={all} />
				</Suspense>
			</div>
		</InnerPage>
	);
}

/** The build makes it: see `licenses` in vite.config.ts. */
async function load(list: string): Promise<License[] | undefined> {
	try {
		return await (await fetch(list)).json();
	} catch (error) {
		console.error(error);
		return undefined;
	}
}

function List({ all }: { all: Promise<License[] | undefined> }) {
	const licenses = use(all);
	if (!licenses) return <p role="alert">{text.licensesMissing}</p>;
	return (
		<ul className="divide-y divide-border rounded-2xl border border-border bg-card">
			{licenses.map((license) => (
				<Entry key={license.pieces[0]?.name} {...license} />
			))}
		</ul>
	);
}

function Entry({ pieces, license, text: words }: License) {
	// Some are as long as a book: they are not drawn until somebody wants them.
	const [open, setOpen] = useState(false);
	return (
		<li>
			<details onToggle={(event) => setOpen(event.currentTarget.open)}>
				<summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
					<CaretRight
						aria-hidden="true"
						className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`}
					/>
					<span className="min-w-0 flex-1 break-words font-medium">
						{pieces[0]?.name}
						{pieces.length > 1 && (
							<span className="font-normal text-muted-foreground">
								{` +${pieces.length - 1}`}
							</span>
						)}
					</span>
					<span className="max-w-[45%] text-end text-muted-foreground text-xs">
						{license}
					</span>
				</summary>
				{open && (
					<div className="px-4 pb-4 text-xs">
						<ul className="flex flex-wrap gap-x-4 gap-y-1">
							{pieces.map(({ name, version, url }) => (
								<li key={`${name} ${version}`}>
									<a
										href={url}
										target="_blank"
										rel="noreferrer"
										className="underline underline-offset-2 hover:text-foreground"
									>
										{version ? `${name} ${version}` : name}
									</a>
								</li>
							))}
						</ul>
						<pre
							// biome-ignore lint/a11y/noNoninteractiveTabindex: it has to scroll with the keyboard
							tabIndex={0}
							className="mt-3 max-h-[60dvh] overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-muted-foreground leading-relaxed"
						>
							{words}
						</pre>
					</div>
				)}
			</details>
		</li>
	);
}
