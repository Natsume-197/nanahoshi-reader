import { useDocumentEvent } from "@nanahoshi/ui/hooks/use-document-event";
import { useInterval } from "@nanahoshi/ui/hooks/use-interval";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useOnUnmount } from "@nanahoshi/ui/hooks/use-on-unmount";
import { useWindowEvent } from "@nanahoshi/ui/hooks/use-window-event";
import { createElement, useCallback, useRef } from "react";
import type { PlayerSource } from "./source";

interface UsePlayerSyncOptions {
	source: PlayerSource;
	bookUuid: string;
	/** The loaded book has a trustworthy position that may be persisted. */
	enabled: boolean;
	/** Playback is currently active. Defaults to `enabled` for older callers. */
	active?: boolean;
	getPlaybackState: () => {
		currentTime: number;
		duration: number;
		playbackRate: number;
	};
}

const SYNC_INTERVAL_MS = 45_000;
const COMPLETION_THRESHOLD = 0.95;

export function usePlayerSync({
	source,
	bookUuid,
	enabled,
	active = enabled,
	getPlaybackState,
}: UsePlayerSyncOptions) {
	// Start of playback not yet counted; null while nothing is playing.
	const lastSyncRef = useRef<number | null>(null);
	const syncRef = useRef<(() => Promise<void>) | undefined>(undefined);
	const enabledRef = useRef(enabled);
	enabledRef.current = enabled;
	const activeRef = useRef(active);
	activeRef.current = active;
	const bookUuidRef = useRef(bookUuid);
	bookUuidRef.current = bookUuid;
	const sourceRef = useRef(source);
	sourceRef.current = source;
	const getPlaybackStateRef = useRef(getPlaybackState);
	getPlaybackStateRef.current = getPlaybackState;
	// Looked at when it is asked for: by its turn, the player may be empty.
	const snapshot = useCallback(
		() =>
			enabledRef.current
				? { bookUuid: bookUuidRef.current, ...getPlaybackStateRef.current() }
				: null,
		[],
	);
	const performSync = useCallback(async (at: ReturnType<typeof snapshot>) => {
		if (!at) return;

		try {
			const { currentTime, duration, playbackRate } = at;

			const now = Date.now();
			const elapsedSinceLastSync =
				lastSyncRef.current === null
					? 0
					: Math.floor((now - lastSyncRef.current) / 1000);
			// A pause must not count as listening once playback resumes.
			lastSyncRef.current = activeRef.current
				? now - ((now - (lastSyncRef.current ?? now)) % 1000)
				: null;
			const progress = duration > 0 ? currentTime / duration : 0;
			const newStatus =
				progress >= COMPLETION_THRESHOLD ? "completed" : "listening";

			await sourceRef.current.saveProgress({
				bookUuid: at.bookUuid,
				currentTimeSeconds: currentTime,
				durationSeconds: duration,
				playbackRate,
				listeningTimeSeconds: elapsedSinceLastSync,
				status: newStatus,
			});
		} catch (err) {
			console.error("Failed to sync listening progress:", err);
		}
	}, []);
	const queueRef = useRef<Promise<void>>(Promise.resolve());
	const enqueue = useCallback((operation: () => Promise<void>) => {
		const queued = queueRef.current.then(operation, operation);
		queueRef.current = queued.catch(() => {});
		return queued;
	}, []);
	const syncProgress = useCallback(() => {
		const at = snapshot();
		return enqueue(() => performSync(at));
	}, [enqueue, performSync, snapshot]);

	syncRef.current = syncProgress;

	// visibilitychange fires reliably before page unload in modern browsers
	useDocumentEvent("visibilitychange", () => {
		if (document.visibilityState === "hidden") {
			syncRef.current?.();
		}
	});
	useWindowEvent("beforeunload", () => {
		if (enabledRef.current) syncRef.current?.();
	});
	useWindowEvent("pagehide", () => {
		if (enabledRef.current) syncRef.current?.();
	});

	useInterval(() => {
		if (activeRef.current) {
			syncRef.current?.();
		}
	}, SYNC_INTERVAL_MS);

	const previousSessionRef = useRef({ active: false, bookUuid: "" });
	const binding = createElement(PlayerSyncTransition, {
		key: `${bookUuid}:${active}`,
		transition: () => {
			const previous = previousSessionRef.current;
			const started =
				active && (!previous.active || previous.bookUuid !== bookUuid);
			const stopped = previous.active && !active;
			previousSessionRef.current = { active, bookUuid };

			if (started) {
				lastSyncRef.current = Date.now();
				syncRef.current?.();
			}
			if (stopped) {
				// The media element still holds the final paused playhead.
				const at = snapshot();
				enqueue(async () => {
					// Persist it before saying that it stopped.
					await performSync(at);
					await sourceRef.current.onStopped?.();
				});
			}
		},
	});

	useOnUnmount(async () => {
		if (enabledRef.current) await syncRef.current?.();
		await sourceRef.current.onStopped?.();
	});

	return { syncNow: syncProgress, binding };
}

function PlayerSyncTransition({ transition }: { transition: () => void }) {
	useMountEffect(transition);
	return null;
}
