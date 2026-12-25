import { renderBindingHook } from "@nanahoshi/test-utils/render-binding-hook";
import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup } from "@testing-library/react";
import { bindFakeReaderHost } from "../host/fake-reader-host";
import type { ReaderProgress, ReaderProgressUpdate } from "../host/reader-host";

const save = mock(
	async (_bookId: string, _progress: ReaderProgressUpdate) => {},
);
const load = mock(
	async (_bookId: string): Promise<ReaderProgress | null> => null,
);
const progress = { save, load };
bindFakeReaderHost({ progress });
const { useReaderSync } = await import("./use-reader-sync");
const counts = () => ({
	exploredCharCount: 10,
	bookCharCount: 100,
	modifiedAt: 100,
});
afterEach(async () => {
	await act(async () => {
		cleanup();
	});
	save.mockClear();
	load.mockClear();
	bindFakeReaderHost({ progress });
});

test("retries a failed position write and deduplicates only successful writes", async () => {
	save.mockRejectedValueOnce(new Error("offline"));
	const hook = renderBindingHook(() =>
		useReaderSync({ bookId: "book", enabled: true, getCharCounts: counts }),
	);
	await act(async () => {
		await hook.result.current.syncNow();
	});
	expect(save.mock.calls[0]?.[1]).toMatchObject({
		exploredCharCount: 10,
		modifiedAt: 100,
	});
	expect(save.mock.calls[1]?.[1]).toMatchObject({
		exploredCharCount: 10,
		modifiedAt: 100,
	});
	await act(async () => {
		await hook.result.current.syncNow();
	});
	expect(save.mock.calls[2]?.[1]).not.toHaveProperty("exploredCharCount");
});

test("refreshes on device return and discards responses after changing books", async () => {
	const onRemoteProgress = mock(() => {});
	const remote = {
		exploredCharCount: 60,
		bookCharCount: 100,
		modifiedAt: 200,
	};
	load.mockResolvedValueOnce(remote);
	const hook = renderBindingHook(
		({ bookId }) =>
			useReaderSync({
				bookId,
				enabled: true,
				getCharCounts: counts,
				onRemoteProgress,
			}),
		{ initialProps: { bookId: "first" } },
	);
	await act(async () => {
		window.dispatchEvent(new window.Event("focus"));
		await hook.result.current.syncNow();
	});
	expect(onRemoteProgress).toHaveBeenCalledWith(remote);
	let resolve!: (value: ReaderProgress) => void;
	load.mockImplementationOnce(
		() =>
			new Promise((done) => {
				resolve = done;
			}),
	);
	await act(async () => {
		window.dispatchEvent(new window.Event("pageshow"));
	});
	hook.rerender({ bookId: "second" });
	await act(async () => {
		resolve(remote);
		await hook.result.current.syncNow();
	});
	expect(onRemoteProgress).toHaveBeenCalledTimes(1);
});

test("closing the page without a progress store still asks for the position", async () => {
	bindFakeReaderHost({});
	// Asking is what stores it on this device.
	const getCharCounts = mock(counts);
	renderBindingHook(() =>
		useReaderSync({ bookId: "book", enabled: true, getCharCounts }),
	);
	await act(async () => {});
	getCharCounts.mockClear();
	await act(async () => {
		window.dispatchEvent(new window.Event("pagehide"));
	});
	expect(getCharCounts).toHaveBeenCalled();
});

test("reads without a progress store and still reports the closed book once", async () => {
	const onClosed = mock(() => {});
	bindFakeReaderHost({ onClosed });
	const hook = renderBindingHook(() =>
		useReaderSync({ bookId: "book", enabled: true, getCharCounts: counts }),
	);
	await act(async () => {
		window.dispatchEvent(new window.Event("focus"));
		await hook.result.current.syncNow();
		hook.unmount();
	});
	expect(save).not.toHaveBeenCalled();
	expect(load).not.toHaveBeenCalled();
	expect(onClosed.mock.calls).toEqual([["book"]] as never);
});
