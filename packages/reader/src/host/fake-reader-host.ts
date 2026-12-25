import { mock } from "bun:test";
import { bindReaderHost, type ReaderHost } from "./reader-host";

/** Binds a host that holds only what a test supplies. */
export function bindFakeReaderHost(overrides: Partial<ReaderHost> = {}) {
	const host: ReaderHost = {
		openFile: async () => {
			throw new Error("This test gave the reader no file");
		},
		locale: () => "en",
		setChromeColor: mock(() => {}),
		notifyError: mock(() => {}),
		...overrides,
	};
	bindReaderHost(host);
	return host;
}
