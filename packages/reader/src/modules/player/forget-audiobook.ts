/** Forgets what the player remembers of an audiobook on this device. */
export function forgetAudiobook(uuid: string) {
	try {
		window.localStorage.removeItem(bookmarksKey(uuid));
		window.localStorage.removeItem(speedKey(uuid));
	} catch {
		// Private storage may be closed: then there is nothing to forget either.
	}
}

export const bookmarksKey = (uuid: string) => `audio-bookmarks:${uuid}`;
export const speedKey = (uuid: string) => `audio-speed:${uuid}`;
