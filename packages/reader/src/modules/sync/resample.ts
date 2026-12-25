const STEPS = 512;

/**
 * Changes the sample rate without letting the high notes fold over the voice,
 * as reading between two samples would.
 */
export function resampler(from: number, to: number) {
	const cutoff = Math.min(1, to / from) * 0.95;
	const reach = Math.ceil(16 / cutoff);
	const taps = reach * 2;
	const table = new Float32Array((STEPS + 1) * taps);
	for (let step = 0; step <= STEPS; step++)
		for (let tap = 0; tap < taps; tap++) {
			const x = tap - reach + 1 - step / STEPS;
			if (Math.abs(x) >= reach) continue;
			const angle = Math.PI * x * cutoff;
			const wave = Math.abs(angle) < 1e-9 ? 1 : Math.sin(angle) / angle;
			const fade = 0.5 + 0.5 * Math.cos((Math.PI * x) / reach);
			table[step * taps + tap] = cutoff * fade * wave;
		}

	/** `count` samples from a point of the input, which may be between two. */
	return (input: Float32Array, start: number, count: number) => {
		const output = new Float32Array(count);
		// Silence around it, so that the edges need no other rule.
		const padded = new Float32Array(input.length + taps * 2);
		padded.set(input, taps);
		const origin = start + taps - reach + 1;
		for (let index = 0; index < count; index++) {
			const at = origin + (index * from) / to;
			const whole = Math.floor(at);
			if (whole < 0) continue;
			if (whole + taps > padded.length) break;
			const row = Math.round((at - whole) * STEPS) * taps;
			let sum = 0;
			for (let tap = 0; tap < taps; tap++)
				sum += (padded[whole + tap] as number) * (table[row + tap] as number);
			output[index] = sum;
		}
		return output;
	};
}
