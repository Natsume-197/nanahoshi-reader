import { Fragment, type ReactNode, useRef, useState } from "react";
import type {
	OpenBook,
	PageText,
	ReaderModule,
	ReaderModuleParts,
} from "../reader-module";

/** The modules as one: the reader never asks how many there are, nor which. */
export function useReaderModules(modules: ReaderModule[], open: OpenBook) {
	const parts = modules.map((module) => ({
		id: module.id,
		// biome-ignore lint/correctness/useHookAtTopLevel: the ids are the reader's key, so the list never changes while it is mounted
		...module.useBook(open),
	}));
	const latest = useRef(parts);
	latest.current = parts;
	// Renderers and effects keep these for as long as the book is open.
	const [events] = useState(() => ({
		moved: (fraction: number) => {
			for (const part of latest.current) part.onPosition?.(fraction);
		},
		jump: () => {
			for (const part of latest.current) part.onJump?.();
		},
		tap: (event: MouseEvent) =>
			latest.current.some((part) => part.onTap?.(event)),
		complete: async () => {
			for (const part of latest.current) await part.onComplete?.();
		},
		exit: () => {
			for (const part of latest.current) part.onExit?.();
		},
	}));
	const each = (render: (part: ReaderModuleParts) => ReactNode) =>
		parts.map((part) => <Fragment key={part.id}>{render(part)}</Fragment>);
	return {
		...events,
		headerControls: each((part) => part.headerControl),
		layoutSettings: each((part) => part.settings?.layout),
		ownSettings: parts.flatMap(({ id, settings }) =>
			settings?.own ? [{ id, ...settings.own }] : [],
		),
		layers: (text: PageText) => each((part) => part.layer?.(text)),
		bottomBar: parts.find((part) => part.bottomBar)?.bottomBar,
	};
}
