import { type IAudioMetadata, parseBlob, selectCover } from "music-metadata";
import { audioType, trackName } from "./audio-files";
import { thumbnail } from "./cover-thumbnail";
import type { LibraryAudio } from "./place";

/** This browser does not know how to play it. */
export class UnplayableError extends Error {
	constructor(readonly filename: string) {
		super(`This browser cannot play ${filename}`);
	}
}

/** What the player shows of some files, already in their order. */
export async function readAudio(
	files: File[],
	addedAt: number,
): Promise<{ audio: LibraryAudio; blobs: Record<string, Blob> }> {
	const blobs: Record<string, Blob> = {};
	const tracks: Track[] = [];
	for (const [index, file] of files.entries()) {
		// With the right type: Safari does not play one it is not told of.
		const blob = file.slice(0, file.size, audioType(file.name));
		const duration = await playableDuration(blob);
		if (!duration) throw new UnplayableError(file.name);
		const tags = await parseBlob(blob, {
			includeChapters: true,
			skipPostHeaders: true,
			// One picture is enough, and each one is copied into memory.
			skipCovers: index > 0,
		}).catch((error) => {
			// It plays: what it says of itself is the least important.
			console.error(error);
			return undefined;
		});
		blobs[trackName(index)] = blob;
		tracks.push({ filename: file.name, size: file.size, duration, tags });
	}
	const cover = selectCover(tracks[0]?.tags?.common.picture);
	return {
		audio: {
			...describe(tracks),
			cover:
				(cover &&
					(await thumbnail({ data: cover.data, mediaType: cover.format }).catch(
						() => undefined,
					))) ||
				undefined,
			files: tracks.map(({ filename, size, duration }, index) => ({
				name: trackName(index),
				filename,
				size,
				duration,
			})),
			addedAt,
		},
		blobs,
	};
}

export interface Track {
	filename: string;
	size: number;
	duration: number;
	tags?: Pick<IAudioMetadata, "common" | "format">;
}

/** The title, the people and the chapters, as audiobooks usually say them. */
export function describe(
	tracks: Track[],
): Pick<LibraryAudio, "title" | "authors" | "narrators" | "chapters"> {
	const [first] = tracks;
	const tags = first?.tags?.common;
	const artists = tags?.artists?.length ? tags.artists : names(tags?.artist);
	const authors = names(tags?.albumArtist);
	return {
		title:
			tags?.album?.trim() || (tracks.length === 1 && tags?.title?.trim()) || "",
		authors: authors.length ? authors : artists,
		// There is no tag of its own for them: this is where they are left.
		narrators: tags?.composers ?? [],
		chapters: chaptersOf(tracks),
	};
}

function chaptersOf(tracks: Track[]): LibraryAudio["chapters"] {
	let offset = 0;
	return tracks.flatMap(({ filename, duration, tags }) => {
		const start = offset;
		offset += duration;
		const marks = (tags?.format.chapters ?? [])
			.map(({ title, start, timeScale }) => ({
				title: title.trim() || null,
				at: start / (timeScale ?? 1),
			}))
			.filter(({ at }) => at >= 0 && at < duration)
			.sort((a, b) => a.at - b.at);
		if (marks.length > 1)
			return marks.map(({ title, at }, index) => ({
				title,
				// What comes before the first mark belongs to it.
				startTime: start + (index ? at : 0),
				endTime: start + (marks[index + 1]?.at ?? duration),
			}));
		// Without marks, each file is a chapter; one alone has none.
		if (tracks.length === 1) return [];
		return {
			title: tags?.common.title?.trim() || bare(filename),
			startTime: start,
			endTime: start + duration,
		};
	});
}

const names = (text: string | undefined) => (text?.trim() ? [text.trim()] : []);
const bare = (filename: string) => filename.replace(/\.[^.]+$/, "") || filename;

/** Told by the browser, which is who will play it; nothing if it cannot. */
function playableDuration(blob: Blob) {
	const url = URL.createObjectURL(blob);
	const audio = new Audio();
	return new Promise<number | undefined>((resolve) => {
		audio.preload = "metadata";
		audio.onerror = () => resolve(undefined);
		audio.onloadedmetadata = () => {
			if (Number.isFinite(audio.duration)) return resolve(audio.duration);
			// Some files do not say it until they are taken to their end.
			audio.ondurationchange = () =>
				Number.isFinite(audio.duration) && resolve(audio.duration);
			audio.currentTime = Number.MAX_SAFE_INTEGER;
		};
		audio.src = url;
	}).finally(() => {
		audio.onerror = null;
		audio.removeAttribute("src");
		audio.load();
		URL.revokeObjectURL(url);
	});
}
