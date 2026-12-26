import "@nanahoshi/test-utils/setup-dom";
import { expect, test } from "bun:test";
import { forgetReaderData } from "./device";
import {
	getReaderStorageOwner,
	prepareReaderStorage,
	READER_STORAGE_KEYS,
} from "./presentation/reader-storage";

test("signing out forgets the settings, and leaves what is not the reader's", async () => {
	prepareReaderStorage("alice");
	for (const key of Object.values(READER_STORAGE_KEYS))
		localStorage.setItem(key, "{}");
	localStorage.setItem("nanahoshi:reading-outbox:alice:1", "not sent yet");
	localStorage.setItem("the-app", "its own");

	await forgetReaderData();

	expect(getReaderStorageOwner()).toBeNull();
	expect(Object.keys(localStorage).sort()).toEqual([
		"nanahoshi:reading-outbox:alice:1",
		"the-app",
	]);
});
