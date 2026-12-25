import { useDocumentEvent } from "@nanahoshi/ui/hooks/use-document-event";
import { useInterval } from "@nanahoshi/ui/hooks/use-interval";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useOnUnmount } from "@nanahoshi/ui/hooks/use-on-unmount";
import { useWindowEvent } from "@nanahoshi/ui/hooks/use-window-event";
import { createElement, useCallback, useRef } from "react";
import { type ReaderProgress, readerHost } from "../host/reader-host";

interface UseReaderSyncOptions {
	onRemoteProgress?: (progress: ReaderProgress) => void;
	bookId: string;
	/** The book is on screen. */
	enabled: boolean;
	/** exploredCharCount undefined = the reader has not reported a position yet;
	 * the count is then omitted so existing saved progress is never wiped. */
	getCharCounts: () => {
		exploredCharCount: number | undefined;
		bookCharCount: number;
		modifiedAt: number | undefined;
	};
}

const SYNC_INTERVAL_MS = 45_000;
const COMPLETION_THRESHOLD = 0.9;

export function useReaderSync({
	bookId,
	enabled,
	getCharCounts,
	onRemoteProgress,
}: UseReaderSyncOptions) {
	const syncRef = useRef<(() => Promise<void>) | undefined>(undefined);
	const lastPositionSnapshotRef = useRef<string | undefined>(undefined);
	const queueRef = useRef<Promise<void>>(Promise.resolve());
	const enqueue = useCallback((operation: () => Promise<void>) => {
		const queued = queueRef.current.then(operation, operation);
		queueRef.current = queued.catch(() => {});
		return queued;
	}, []);

	const performSync = useCallback(async () => {
		if (!enabled) return;
		// Asking for the position also keeps it on this device, which is all
		// there is to do when the host has nowhere else to put it.
		const { exploredCharCount, bookCharCount, modifiedAt } = getCharCounts();
		const store = readerHost().progress;
		if (!store) return;

		const positionSnapshot =
			exploredCharCount !== undefined && modifiedAt !== undefined
				? `${exploredCharCount}:${modifiedAt}`
				: undefined;
		const positionWrite =
			positionSnapshot !== undefined &&
			positionSnapshot !== lastPositionSnapshotRef.current
				? { exploredCharCount, modifiedAt }
				: {};

		const progress =
			exploredCharCount !== undefined && bookCharCount > 0
				? exploredCharCount / bookCharCount
				: 0;
		const newStatus =
			progress >= COMPLETION_THRESHOLD ? "completed" : "reading";
		try {
			// keepalive so syncs fired while the page is hiding/freezing (app
			// switch, tab close) start immediately and survive on mobile. The store
			// rejects an older position if responses arrive out of order.
			await store.save(
				bookId,
				{ ...positionWrite, bookCharCount, status: newStatus },
				{ keepalive: true },
			);
			if (positionSnapshot) lastPositionSnapshotRef.current = positionSnapshot;
		} catch (err) {
			console.error("Failed to sync reading progress:", err);
		}
	}, [bookId, enabled, getCharCounts]);
	const syncProgress = useCallback(
		() => enqueue(performSync),
		[enqueue, performSync],
	);

	syncRef.current = syncProgress;

	const refreshSessionRef = useRef<object | null>(null);
	const refreshIdentity = useRef({ bookId, enabled });
	if (
		refreshIdentity.current.bookId !== bookId ||
		refreshIdentity.current.enabled !== enabled
	) {
		refreshIdentity.current = { bookId, enabled };
	}
	refreshSessionRef.current = refreshIdentity.current;
	useOnUnmount(() => {
		refreshSessionRef.current = null;
	});

	const remoteHandlerRef = useRef(onRemoteProgress);
	remoteHandlerRef.current = onRemoteProgress;
	const refreshProgress = () => {
		const store = readerHost().progress;
		if (!enabled || !onRemoteProgress || !store) return;
		const session = refreshSessionRef.current;
		void enqueue(async () => {
			try {
				const progress = await store.load(bookId, {});
				if (progress && session && session === refreshSessionRef.current)
					remoteHandlerRef.current?.(progress);
			} catch (err) {
				console.error("Failed to refresh reading progress:", err);
			}
		});
	};
	useWindowEvent("focus", refreshProgress);
	useWindowEvent("pageshow", refreshProgress);
	useWindowEvent("online", () => {
		refreshProgress();
		void syncRef.current?.();
	});

	// Sync progress when the tab is hidden (also covers mobile app switches)
	useDocumentEvent("visibilitychange", () => {
		if (document.visibilityState === "hidden") {
			syncRef.current?.();
		} else {
			refreshProgress();
		}
	});

	// Periodic sync
	useInterval(() => {
		if (enabled && document.visibilityState !== "hidden") {
			syncRef.current?.();
		}
	}, SYNC_INTERVAL_MS);

	// The book the host still has to be told about when it closes.
	const openBookRef = useRef<string | undefined>(undefined);
	const reportClosed = () => {
		const closed = openBookRef.current;
		openBookRef.current = undefined;
		if (closed !== undefined) readerHost().onClosed?.(closed);
	};
	const previousSessionRef = useRef({ enabled: false, bookId: "" });
	const binding = createElement(ReaderSyncTransition, {
		key: `${bookId}:${enabled}`,
		transition: () => {
			const previous = previousSessionRef.current;
			const started =
				enabled && (!previous.enabled || previous.bookId !== bookId);
			const stopped = previous.enabled && !enabled;
			previousSessionRef.current = { enabled, bookId };
			if (started) {
				openBookRef.current = bookId;
				lastPositionSnapshotRef.current = undefined;
				syncRef.current?.();
			}
			if (stopped) void enqueue(async () => reportClosed());
		},
	});

	// Sync on page close. beforeunload rarely fires on mobile, so pagehide
	// (which also covers bfcache freezes) is the one that matters there.
	useWindowEvent("beforeunload", () => {
		if (enabled) {
			syncRef.current?.();
		}
	});
	useWindowEvent("pagehide", () => {
		if (enabled) {
			syncRef.current?.();
		}
	});

	// The last save goes first: a host that clears its "reading now" mark when
	// the book closes would otherwise see that save bring the mark back.
	useOnUnmount(() => {
		const finalSync = enabled ? syncRef.current?.() : undefined;
		void Promise.resolve(finalSync).finally(reportClosed);
	});

	return { syncNow: syncProgress, binding };
}

function ReaderSyncTransition({ transition }: { transition: () => void }) {
	useMountEffect(transition);
	return null;
}
