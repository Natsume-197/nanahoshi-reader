/** Leaves a bit of the page in sight, so the line being read is not lost. */
const PAGE_STEP = 0.95;
/** Of what is left, the part that each frame moves. */
const WHEEL_STEP = 1 / 4;

/** One page more or less. Vertical text goes to the left. */
export function scrollPage(
	scroller: HTMLElement,
	vertical: boolean,
	margin: number,
	direction: 1 | -1,
) {
	const screen = vertical ? scroller.clientWidth : scroller.clientHeight;
	const distance = (screen - margin * 2) * PAGE_STEP * direction;
	scroller.scrollBy({
		...(vertical ? { left: -distance } : { top: distance }),
		behavior: "smooth",
	});
}

/** Lets the wheel of a mouse go through vertical text, which goes sideways. */
export function wheelThroughLines(
	scroller: HTMLElement,
	requestFrame: typeof requestAnimationFrame,
) {
	let isMoving = false;
	let pending = 0;
	let expected = 0;

	const move = () => {
		const step = Math.trunc(pending * WHEEL_STEP);
		// It stops at its place, or when something else moves the page.
		isMoving = !!step && Math.abs(scroller.scrollLeft - expected) < 1;
		if (!isMoving) return;
		pending -= step;
		scroller.scrollBy(step, 0);
		expected += step;
		requestFrame(move);
	};

	return (event: WheelEvent, fontSize: number, pageWidth: number) => {
		const isSomethingElse =
			event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
		if (!event.deltaY || event.deltaX || isSomethingElse) return;
		event.preventDefault();
		if (!isMoving) {
			pending = 0;
			expected = scroller.scrollLeft;
			isMoving = true;
			requestFrame(move);
		}
		pending -= event.deltaY * wheelUnit(event.deltaMode, fontSize, pageWidth);
	};
}

/** Pixels of what the wheel counts: pixels, lines or pages. */
function wheelUnit(mode: number, fontSize: number, pageWidth: number): number {
	if (mode === 0) return 1;
	return mode === 1 ? fontSize * 1.75 : pageWidth;
}
