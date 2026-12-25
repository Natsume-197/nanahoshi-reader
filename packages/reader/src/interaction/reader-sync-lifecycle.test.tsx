import "@nanahoshi/test-utils/setup-dom";
import { afterEach, describe, expect, mock, test } from "bun:test";
import { renderBindingHook } from "@nanahoshi/test-utils/render-binding-hook";
import { act, cleanup } from "@testing-library/react";
import { bindFakeReaderHost } from "../host/fake-reader-host";

const order: string[] = [];
const save = mock(async () => {
	order.push("saved");
});
const onClosed = mock(() => {
	order.push("closed");
});

bindFakeReaderHost({
	progress: { save, load: async () => null },
	onClosed,
});
mock.module("@nanahoshi/ui/hooks/use-document-event", () => ({
	useDocumentEvent: () => {},
}));
mock.module("@nanahoshi/ui/hooks/use-window-event", () => ({
	useWindowEvent: () => {},
}));
mock.module("@nanahoshi/ui/hooks/use-interval", () => ({
	useInterval: () => {},
}));
const { useReaderSync } = await import("./use-reader-sync");

const counts = () => ({
	exploredCharCount: 12,
	bookCharCount: 120,
	modifiedAt: 1,
});
const render = (enabled: boolean) =>
	renderBindingHook(
		(props) =>
			useReaderSync({ ...props, bookId: "book-1", getCharCounts: counts }),
		{ initialProps: { enabled } },
	);

afterEach(() => {
	cleanup();
	save.mockClear();
	onClosed.mockClear();
	order.length = 0;
});

describe("what the host hears about an open book", () => {
	test("the first save goes out when the document becomes ready after mount", async () => {
		const { rerender } = render(false);

		await act(async () => {
			rerender({ enabled: true });
			await Promise.resolve();
		});

		expect(save).toHaveBeenCalledWith(
			"book-1",
			expect.objectContaining({ status: "reading" }),
			{ keepalive: true },
		);
	});

	test("the book is closed when the reader stops being ready", async () => {
		const { rerender } = render(true);

		await act(async () => {
			await Promise.resolve();
			rerender({ enabled: false });
			await Promise.resolve();
		});

		expect(onClosed).toHaveBeenCalledWith("book-1");
	});

	test("leaving closes the book after its last save", async () => {
		const { unmount } = render(true);
		await act(async () => {
			await Promise.resolve();
		});
		order.length = 0;

		await act(async () => {
			unmount();
			await Promise.resolve();
		});

		expect(order).toEqual(["saved", "closed"]);
	});

	test("a book that never opened is never closed", async () => {
		const { unmount } = render(false);
		await act(async () => {
			unmount();
			await Promise.resolve();
		});

		expect(onClosed).not.toHaveBeenCalled();
	});
});
