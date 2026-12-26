import "@nanahoshi/test-utils/setup-dom";
import { afterEach, describe, expect, mock, test } from "bun:test";
import { renderBindingHook } from "@nanahoshi/test-utils/render-binding-hook";
import { act, cleanup } from "@testing-library/react";
import type { PlayerSource } from "./source";
import { usePlayerSync } from "./use-player-sync";

const saveProgress = mock((_: unknown): Promise<void> => Promise.resolve());
const onStopped = mock((): Promise<void> => Promise.resolve());
const source = { saveProgress, onStopped } as unknown as PlayerSource;

afterEach(() => {
	cleanup();
	saveProgress.mockReset();
	onStopped.mockReset();
});

describe("saving what is heard", () => {
	test("says at once that something plays", async () => {
		const { rerender } = renderBindingHook(
			({ enabled, bookUuid }) =>
				usePlayerSync({
					source,
					enabled,
					bookUuid,
					getPlaybackState: () => ({
						currentTime: 12,
						duration: 120,
						playbackRate: 1,
					}),
				}),
			{ initialProps: { enabled: false, bookUuid: "audio-1" } },
		);

		await act(async () => {
			rerender({ enabled: true, bookUuid: "audio-1" });
			await Promise.resolve();
		});

		expect(saveProgress).toHaveBeenCalledWith(
			expect.objectContaining({ bookUuid: "audio-1", status: "listening" }),
		);
	});

	test("says at once that nothing plays any more", async () => {
		const { rerender } = renderBindingHook(
			({ enabled }) =>
				usePlayerSync({
					source,
					enabled,
					bookUuid: "audio-1",
					getPlaybackState: () => ({
						currentTime: 12,
						duration: 120,
						playbackRate: 1,
					}),
				}),
			{ initialProps: { enabled: true } },
		);

		await act(async () => {
			await Promise.resolve();
			onStopped.mockClear();
			rerender({ enabled: false });
			await Promise.resolve();
		});

		expect(onStopped).toHaveBeenCalled();
	});

	test("saves where it was before saying that it stopped", async () => {
		const transitions: string[] = [];
		saveProgress.mockImplementation(async () => {
			transitions.push("save");
		});
		onStopped.mockImplementation(async () => {
			transitions.push("clear");
		});

		const { rerender } = renderBindingHook(
			({ active, currentTime }) =>
				usePlayerSync({
					source,
					enabled: true,
					active,
					bookUuid: "audio-1",
					getPlaybackState: () => ({
						currentTime,
						duration: 600,
						playbackRate: 1,
					}),
				}),
			{ initialProps: { active: true, currentTime: 12 } },
		);

		await act(async () => {
			await Promise.resolve();
			transitions.length = 0;
			rerender({ active: false, currentTime: 137 });
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(saveProgress).toHaveBeenLastCalledWith(
			expect.objectContaining({ currentTimeSeconds: 137 }),
		);
		expect(transitions).toEqual(["save", "clear"]);
	});

	test("keeps the order when pausing and resuming faster than it saves", async () => {
		const transitions: string[] = [];
		let releaseFirstSync: (() => void) | undefined;
		saveProgress
			.mockImplementationOnce(
				() =>
					new Promise<void>((resolve) => {
						transitions.push("save:start");
						releaseFirstSync = resolve;
					}),
			)
			.mockImplementationOnce(() => {
				transitions.push("save:pause");
				return Promise.resolve();
			})
			.mockImplementationOnce(() => {
				transitions.push("save:resume");
				return Promise.resolve();
			});
		onStopped.mockImplementationOnce(() => {
			transitions.push("clear");
			return Promise.resolve();
		});

		const { rerender } = renderBindingHook(
			({ active }) =>
				usePlayerSync({
					source,
					enabled: true,
					active,
					bookUuid: "audio-1",
					getPlaybackState: () => ({
						currentTime: 12,
						duration: 120,
						playbackRate: 1,
					}),
				}),
			{ initialProps: { active: true } },
		);

		await act(async () => {
			await Promise.resolve();
		});
		act(() => rerender({ active: false }));
		act(() => rerender({ active: true }));
		expect(transitions).toEqual(["save:start"]);

		await act(async () => {
			releaseFirstSync?.();
			await Promise.resolve();
			await Promise.resolve();
			await Promise.resolve();
		});

		expect(transitions).toEqual([
			"save:start",
			"save:pause",
			"clear",
			"save:resume",
		]);
	});
});
