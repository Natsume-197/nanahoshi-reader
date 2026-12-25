import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { bindFakeReaderHost } from "../host/fake-reader-host";
import type { ReaderFile } from "../host/reader-host";

process.env.VITE_SERVER_URL ??= "http://localhost:3000";

const cache = await import("./reader-book-cache");
const getFile = mock(async (): Promise<Blob | undefined> => undefined);
const putFile = mock(async () => {});
const openFile = mock(
	async (): Promise<ReaderFile> => ({
		filename: "odyssey.pdf",
		url: "https://reader.test/odyssey.pdf",
	}),
);
const download = mock(async () => new Response("%PDF-1.4 bytes"));

mock.module("./reader-book-cache", () => ({
	...cache,
	getCachedReaderBookFile: getFile,
	putCachedReaderBookFile: putFile,
}));
bindFakeReaderHost({ openFile });
const { loadPdfBytes } = await import("./load-pdf-bytes");

const originalFetch = globalThis.fetch;
afterAll(() => {
	globalThis.fetch = originalFetch;
});
beforeEach(() => {
	for (const fn of [getFile, putFile, openFile, download]) fn.mockClear();
	getFile.mockImplementation(async () => undefined);
	globalThis.fetch = download as unknown as typeof fetch;
});

const text = (buffer: ArrayBuffer) => new TextDecoder().decode(buffer);
const book = { id: "odyssey", source: "server", hash: "hash" };
const options = { book, onDownloadProgress: () => {} };

describe("loadPdfBytes", () => {
	test("reopening a cached PDF never touches the network", async () => {
		getFile.mockImplementation(async () => new Blob(["cached pdf"]));

		expect(text(await loadPdfBytes(options))).toBe("cached pdf");
		expect(openFile).not.toHaveBeenCalled();
		expect(download).not.toHaveBeenCalled();
	});

	test("the first open downloads once with progress and fills the cache", async () => {
		const progress: (number | undefined)[] = [];

		const bytes = await loadPdfBytes({
			book: { ...book, size: "%PDF-1.4 bytes".length },
			onDownloadProgress: (value) => progress.push(value),
		});

		expect(text(bytes)).toBe("%PDF-1.4 bytes");
		expect(download).toHaveBeenCalledTimes(1);
		expect(progress.at(-1)).toBe(1);
		expect(putFile).toHaveBeenCalledTimes(1);
	});

	test("a book without a content hash is read but not cached", async () => {
		await loadPdfBytes({ ...options, book: { ...book, hash: null } });

		expect(getFile).not.toHaveBeenCalled();
		expect(putFile).not.toHaveBeenCalled();
	});

	test("bytes the host already has are neither downloaded nor cached again", async () => {
		openFile.mockResolvedValueOnce({
			filename: "odyssey.pdf",
			blob: new Blob(["local pdf"]),
		});

		expect(text(await loadPdfBytes(options))).toBe("local pdf");
		expect(download).not.toHaveBeenCalled();
		expect(putFile).not.toHaveBeenCalled();
	});

	test("a failed download surfaces the status", async () => {
		download.mockImplementationOnce(
			async () => new Response("nope", { status: 403 }),
		);

		await expect(loadPdfBytes(options)).rejects.toThrow("status 403");
		expect(putFile).not.toHaveBeenCalled();
	});
});
