import {
	type HonomiyaManifest,
	honomiyaManifestSchema,
} from "../read-listen/manifest";

/** What a file says of when each sentence is heard; nothing if it is not one. */
export async function readSyncedText(
	file: Blob,
): Promise<HonomiyaManifest | undefined> {
	try {
		return honomiyaManifestSchema.parse(JSON.parse(await file.text()));
	} catch (error) {
		console.error(error);
		return undefined;
	}
}

/** Two programs measure the same recording a little differently. */
const TOLERANCE_MS = 2000;

/** Whether it was made with this audio, in this order. */
export function fits(
	{ sources, cues }: HonomiyaManifest,
	tracks: { duration: number }[],
) {
	const durations = new Map(
		sources.audioFiles.map(({ index, durationMs }) => [index, durationMs]),
	);
	return (
		sources.audioFiles.length === tracks.length &&
		tracks.every(({ duration }, index) => {
			const said = durations.get(index);
			if (said !== undefined)
				return Math.abs(said - duration * 1000) <= TOLERANCE_MS;
			const last = cues.findLast((cue) => cue.audioFileIndex === index);
			return !last || last.endMs <= duration * 1000 + TOLERANCE_MS;
		})
	);
}

/** Its audio among other files, when it says how each one is called. */
export function namedBy(
	{ sources }: HonomiyaManifest,
	files: File[],
): File[] | undefined {
	const named = [...sources.audioFiles]
		.sort((a, b) => a.index - b.index)
		.map(({ filename }) => files.find(({ name }) => name === filename));
	return named.every((file) => file !== undefined) ? named : undefined;
}
