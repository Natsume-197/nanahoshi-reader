import { expect, test } from "bun:test";
import { resampler } from "./resample";

const RATE = 44_100;
const tone = (frequency: number) =>
	Float32Array.from({ length: RATE }, (_, index) =>
		Math.sin((2 * Math.PI * frequency * index) / RATE),
	);
const loudest = (samples: Float32Array) =>
	samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);

test("the voice stays as it is, and where it is", () => {
	const start = 1000;
	const heard = resampler(RATE, 16_000)(tone(440), start, 8000);
	expect(heard.length).toBe(8000);
	const furthest = heard.reduce((most, sample, index) => {
		const seconds = start / RATE + index / 16_000;
		const exact = Math.sin(2 * Math.PI * 440 * seconds);
		return Math.max(most, Math.abs(sample - exact));
	}, 0);
	expect(furthest).toBeLessThan(0.01);
});

test("what does not fit in the new rate does not come back as another note", () => {
	const heard = resampler(RATE, 16_000)(tone(12_000), 1000, 8000);
	expect(loudest(heard)).toBeLessThan(0.01);
});

test("past the end there is silence", () => {
	const heard = resampler(RATE, 16_000)(tone(440), RATE - 100, 500);
	expect(heard.length).toBe(500);
	expect(loudest(heard.subarray(100))).toBe(0);
});
