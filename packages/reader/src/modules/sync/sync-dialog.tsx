import { Button } from "@nanahoshi/ui/components/button";
import { Modal } from "@nanahoshi/ui/components/modal";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	type CSSProperties,
	type ReactNode,
	useId,
	useSyncExternalStore,
} from "react";
import { m } from "../../i18n/paraglide/messages";
import { FileInput } from "../library/file-picker";
import { SharedQueryClient } from "../shared-query-client";
import { percent, roughSize, roughTime } from "./rough-time";
import type { SyncForecast, SyncProblem, SyncSource } from "./source";

export interface SyncDialogProps {
	source: SyncSource;
	/** Of which book; without one, it is closed. */
	bookId: string | undefined;
	onClose: () => void;
	/** Opens the book with its text following the audio. */
	onReadListen: (bookId: string) => void;
	style?: CSSProperties;
}

export const useSyncState = (source: SyncSource, bookId: string) =>
	useSyncExternalStore(source.watch, () => source.state(bookId));

/** Explains it, starts it, tells how it goes and stops it. */
export function SyncDialog(props: SyncDialogProps) {
	return (
		<SharedQueryClient>
			<Dialog {...props} />
		</SharedQueryClient>
	);
}

function Dialog({
	source,
	bookId = "",
	onClose,
	onReadListen,
	style,
}: SyncDialogProps) {
	const state = useSyncState(source, bookId);
	const { data: forecast, isPending } = useQuery({
		queryKey: ["reader-sync", bookId],
		queryFn: async () => (await source.forecast?.(bookId)) ?? {},
		enabled: Boolean(bookId),
		networkMode: "always",
		// It is only a guess: without it, it can be started all the same.
		retry: false,
		// What was downloaded, or the audio of the book, may be others now.
		gcTime: 0,
	});
	const adding = useMutation({
		mutationFn: async (file: File) => source.addFile?.(bookId, file),
		networkMode: "always",
	});
	const close = () => {
		adding.reset();
		onClose();
	};
	const start = (label: string) => (
		<Button
			size="lg"
			disabled={isPending}
			onClick={() => {
				adding.reset();
				source.start(bookId);
			}}
		>
			{label}
		</Button>
	);

	let title = m["sync.title"]();
	let body: ReactNode;
	let footer: ReactNode;
	if (state?.status === "done") {
		title = m["sync.ready"]();
		footer = (
			<Button size="lg" onClick={() => onReadListen(bookId)}>
				{m["read_listen.title"]()}
			</Button>
		);
	} else if (state?.status === "failed") {
		title = m["sync.failed"]();
		body = <p>{problems[state.problem]()}</p>;
		footer = start(m["sync.retry"]());
	} else if (state) {
		const running = state.status === "running" ? state : undefined;
		const label = !running
			? m["sync.waiting"]()
			: running.step === "download"
				? m["sync.preparing"]()
				: m["sync.running"]();
		body = (
			<>
				<div className="flex flex-col gap-2">
					<div className="flex items-baseline justify-between gap-4 tabular-nums">
						<span>{label}</span>
						{running?.step === "listen" && (
							<span className="font-medium">{percent(running.share)}</span>
						)}
					</div>
					<div
						role="progressbar"
						aria-label={label}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.floor((running?.share ?? 0) * 100)}
						className="h-2 overflow-hidden rounded-full bg-foreground/10"
					>
						<div
							className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
							style={{ width: `${(running?.share ?? 0) * 100}%` }}
						/>
					</div>
					{running?.secondsLeft !== undefined && (
						<span className="text-muted-foreground text-xs tabular-nums">
							{m["sync.left"]({ time: roughTime(running.secondsLeft) })}
						</span>
					)}
				</div>
				{forecast?.onThisDevice && (
					<p className="text-muted-foreground">{m["sync.meanwhile"]()}</p>
				)}
			</>
		);
		footer = (
			<Button variant="outline" size="lg" onClick={() => source.cancel(bookId)}>
				{m["sync.stop"]()}
			</Button>
		);
	} else if (forecast?.problem) {
		body = <p>{problems[forecast.problem]()}</p>;
	} else {
		body = (
			<>
				<p>{m["sync.hint"]()}</p>
				{forecast && <Cost {...forecast} />}
			</>
		);
		footer = (
			<>
				<Button variant="ghost" size="lg" onClick={close}>
					{m["sync.later"]()}
				</Button>
				{start(m["sync.start"]())}
			</>
		);
	}
	const canAddFile =
		source.addFile &&
		(!state || state.status === "failed") &&
		// Made of pages, it has nothing for a file to point at.
		(state?.problem ?? forecast?.problem) !== "text";
	return (
		<Modal
			open={Boolean(bookId)}
			onOpenChange={(open) => !open && close()}
			title={title}
			footer={footer}
			style={style}
			className="font-reader-sans"
		>
			{body && (
				<div className="flex flex-col gap-3 text-pretty leading-relaxed">
					{body}
					{canAddFile && (
						<AddFile onFile={adding.mutate} problem={adding.data} />
					)}
				</div>
			)}
		</Modal>
	);
}

/** For whoever has already synchronized it with Honomiya, in a terminal. */
function AddFile({
	onFile,
	problem,
}: {
	onFile: (file: File) => void;
	problem: string | undefined;
}) {
	const id = useId();
	return (
		<>
			<label
				htmlFor={id}
				className="w-fit cursor-pointer rounded-md font-medium underline underline-offset-4 has-focus-visible:ring-3 has-focus-visible:ring-ring/30"
			>
				{m["sync.file"]()}
				<FileInput
					id={id}
					className="sr-only"
					multiple={false}
					onFiles={([file]) => file && onFile(file)}
				/>
			</label>
			{problem && (
				<p role="alert" className="text-destructive">
					{problem}
				</p>
			)}
		</>
	);
}

/** What it takes, for whoever is about to start. */
function Cost({ seconds, slow, download, onThisDevice }: SyncForecast) {
	const time = seconds !== undefined && roughTime(seconds);
	const lines = [
		time && (slow ? m["sync.slow"]({ time }) : m["sync.time"]({ time })),
		download && m["sync.download"]({ size: roughSize(download) }),
		onThisDevice && m["sync.meanwhile"](),
	].filter((line) => typeof line === "string");
	if (!lines.length) return null;
	return (
		<ul className="flex list-disc flex-col gap-1.5 ps-4 text-muted-foreground">
			{lines.map((line) => (
				<li key={line}>{line}</li>
			))}
		</ul>
	);
}

const problems: Record<SyncProblem, () => string> = {
	connection: m["sync.problem_connection"],
	language: m["sync.problem_language"],
	text: m["sync.problem_text"],
	audio: m["sync.problem_audio"],
	match: m["sync.problem_match"],
	space: m["sync.problem_space"],
	unknown: m["sync.problem_unknown"],
};
