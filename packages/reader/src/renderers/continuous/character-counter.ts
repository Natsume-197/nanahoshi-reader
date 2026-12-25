import {
	countTextCharactersBeforeOffset,
	getCharacterCount,
	isNodeImage,
	sourceOffsetForCharacterCount,
} from "../../document/processing/character-count";
import { readableNodes } from "../../document/processing/readable-nodes";
import { searchSorted } from "../../document/processing/search-sorted";

/**
 * Tells how many characters are read by what is on the screen, and where on the
 * page each one is. With a "vertical" axis the text goes on to the sides, and
 * with a "horizontal" one it goes on down.
 */
export class CharacterCounter {
	/** Characters of the whole text. */
	readonly charCount: number;
	private readonly nodes: Node[];
	private readonly starts = new Map<Node, number>();
	/** Characters read when each node ends. */
	private readonly ends: number[] = [];
	/** Where to scroll to finish each node, while the page does not change. */
	private measures?: { ends: number[]; countAt: Map<number, number> };
	private readonly sectionNodes: {
		element: Element;
		start: number;
		end: number;
	}[] = [];

	private readingLine?: { from: number; to: number; character: number };

	constructor(
		private readonly content: HTMLElement,
		private readonly axis: "horizontal" | "vertical",
		private readonly direction: "ltr" | "rtl",
		private readonly scrollEl: HTMLElement,
		private readonly document: Document,
		private readonly useHorizontalLineGeometry = false,
	) {
		this.nodes = readableNodes(content);
		let count = 0;
		for (const node of this.nodes) {
			this.starts.set(node, count);
			count += getCharacterCount(node);
			this.ends.push(count);
		}
		this.charCount = count;
		// Section boxes remain measurable when content-visibility skips their
		// descendants. Find the chapter first so live lookups never wake unrelated
		// chapters (whose changing heights would invalidate the search itself).
		if (useHorizontalLineGeometry && !this.verticalMode) {
			for (const [index, node] of this.nodes.entries()) {
				let section: Node | null = node;
				while (section && section.parentNode !== content)
					section = section.parentNode;
				if (
					!(section instanceof Element) ||
					!section.id.startsWith("nanahoshi-")
				) {
					this.sectionNodes.length = 0;
					break;
				}
				const last = this.sectionNodes.at(-1);
				if (last?.element === section) last.end = index + 1;
				else
					this.sectionNodes.push({
						element: section,
						start: index,
						end: index + 1,
					});
			}
		}
	}

	private get verticalMode() {
		return this.axis === "vertical";
	}

	/** Position that grows as the text advances, whatever way it goes. */
	private forwards(position: number) {
		return this.direction === "rtl" ? -position : position;
	}

	/** Where the line being read starts, on the screen. */
	private get readingEdge() {
		const screen = this.getViewportRect();
		const style = getComputedStyle(this.content);
		const [side, padding] = this.verticalMode
			? [screen.right, style.paddingRight]
			: [screen.top, style.paddingTop];
		return this.forwards(side) + (Number.parseFloat(padding) || 0);
	}

	/** Where a node ends on the screen, or nothing if it is not drawn. */
	private endOf(node: Node): number | undefined {
		const rect = this.rectOfNode(node);
		const size = this.verticalMode ? rect.width : rect.height;
		if (size <= 0) return undefined;
		return this.forwards(this.verticalMode ? rect.left : rect.bottom);
	}

	private rectOfNode(node: Node) {
		const range = this.document.createRange();
		range.selectNode(node);
		return range.getBoundingClientRect();
	}

	/** Use live lookups after reflow instead of eagerly measuring hidden sections. */
	forgetMeasures() {
		this.readingLine = undefined;
		this.measures = undefined;
	}

	/** Measures it all at once, with the page scrolled to `scroll`. */
	measure(scroll = 0) {
		const steps = this.measureNodes(() => scroll);
		while (!steps.next().done);
	}

	/**
	 * Rebuilds the measures in small tasks. Live setting changes can touch
	 * tens of thousands of text nodes; yielding prevents the final debounced
	 * relayout from becoming one proportional main-thread stall.
	 */
	async measureInSteps(
		scroll = this.scrollPos,
		isCancelled: () => boolean = () => false,
	) {
		this.measures = undefined;
		// The page can be scrolled between one step and the next.
		const moved = scroll - this.scrollPos;
		const steps = this.measureNodes(() => this.scrollPos + moved);
		while (!isCancelled()) {
			if (steps.next().done) return true;
			await yieldToMainThread();
		}
		return false;
	}

	private *measureNodes(getScroll: () => number): Generator<void> {
		this.readingLine = undefined;
		const edge = this.readingEdge;
		const ends: number[] = [];
		const countAt = new Map<number, number>();
		let last = 0;
		for (const [index, node] of this.nodes.entries()) {
			if (index % 100 === 99) yield;
			const end = this.endOf(node);
			// What is not drawn ends where the text before it does.
			if (end !== undefined) last = end - edge + getScroll();
			ends.push(last);
			countAt.set(last, this.ends[index]);
		}
		this.measures = { ends, countAt };
	}

	/** Manual saves prefer a readable line over a sliver of the previous one. */
	countReadForBookmark() {
		const viewport = this.getViewportRect();
		const style = getComputedStyle(this.content);
		const edge = this.verticalMode
			? this.direction === "rtl"
				? viewport.right - (Number.parseFloat(style.paddingRight) || 0)
				: viewport.left + (Number.parseFloat(style.paddingLeft) || 0)
			: viewport.top + (Number.parseFloat(style.paddingTop) || 0);
		const range = this.document.createRange();
		const readable = (rect: DOMRect) =>
			this.verticalMode
				? this.direction === "rtl"
					? rect.left + rect.width / 2 <= edge
					: rect.left + rect.width / 2 >= edge
				: rect.top + rect.height / 2 >= edge;
		const bounds = this.searchBounds(this.scrollPos);
		for (let index = bounds.start; index < this.nodes.length; index += 1) {
			const node = this.nodes[index];
			if (node.nodeType !== Node.TEXT_NODE) {
				const rect = this.rectOfNode(node);
				if ((rect.width || rect.height) && readable(rect))
					return this.starts.get(node) ?? 0;
				continue;
			}
			const text = node as Text;
			// Reject completed nodes with one glyph measurement, then locate the
			// first character on a line whose midpoint is inside the reading area.
			range.setStart(text, text.length - 1);
			range.setEnd(text, text.length);
			const last = range.getBoundingClientRect();
			if (!(last.width || last.height) || !readable(last)) continue;
			let low = 0;
			let high = text.length - 1;
			while (low < high) {
				const mid = (low + high) >>> 1;
				range.setStart(text, mid);
				range.setEnd(text, mid + 1);
				if (readable(range.getBoundingClientRect())) high = mid;
				else low = mid + 1;
			}
			return (
				(this.starts.get(text) ?? 0) +
				countTextCharactersBeforeOffset(text.data, low)
			);
		}
		return this.countRead();
	}

	/**
	 * The first character drawn at the reading edge. Unlike the measures, which
	 * are of whole nodes, it can be inside a text that takes several screens.
	 * It may force a layout, so whoever asks on every scroll has to space it out.
	 */
	countRead() {
		if (this.useHorizontalLineGeometry && !this.verticalMode) {
			const scroll = this.scrollPos;
			if (
				this.readingLine &&
				scroll >= this.readingLine.from &&
				scroll < this.readingLine.to
			) {
				return this.readingLine.character;
			}
			const character = this.readHorizontalReadingLine(scroll);
			if (character !== undefined) return character;
		}
		// Transparent reader controls still intercept caret hit-testing. Exclude
		// them synchronously, including the loading mask used during restoration.
		const overlays = [
			...this.document.querySelectorAll<HTMLElement>(
				"[data-reader-position-overlay]",
			),
		].map((element) => ({
			element,
			value: element.style.getPropertyValue("pointer-events"),
			priority: element.style.getPropertyPriority("pointer-events"),
		}));
		try {
			for (const { element } of overlays)
				element.style.setProperty("pointer-events", "none", "important");
			return this.countReadAtPoints();
		} finally {
			for (const { element, value, priority } of overlays) {
				if (value) element.style.setProperty("pointer-events", value, priority);
				else element.style.removeProperty("pointer-events");
			}
		}
	}

	/** Geometry is unaffected by the invisible menu or loading overlay. */
	private readHorizontalReadingLine(scroll: number): number | undefined {
		const range = this.document.createRange();
		if (typeof range.getClientRects !== "function") return undefined;
		const completed = this.countAtScroll(scroll);
		let low = 0;
		let high = this.ends.length;
		while (low < high) {
			const mid = (low + high) >>> 1;
			if (this.ends[mid] <= completed) low = mid + 1;
			else high = mid;
		}
		const node = this.nodes[low];
		if (!node || node.nodeType !== Node.TEXT_NODE) return undefined;
		const text = node as Text;
		const edge = this.readingEdge;
		range.selectNodeContents(text);
		const line = [...range.getClientRects()].find(
			(rect) => rect.width > 0 && rect.bottom > edge,
		);
		if (!line) return undefined;

		// A prefix's bottom moves monotonically through the lines of a text
		// node. Find the first source character still visible at the reading edge.
		low = 0;
		high = text.length;
		while (low < high) {
			const mid = (low + high) >>> 1;
			range.setEnd(text, mid + 1);
			if (range.getBoundingClientRect().bottom <= edge) low = mid + 1;
			else high = mid;
		}
		const character =
			(this.starts.get(text) ?? 0) +
			countTextCharactersBeforeOffset(text.data, low);
		this.readingLine = {
			from: scroll,
			to: scroll + line.bottom - edge,
			character,
		};
		return character;
	}

	private countReadAtPoints() {
		const view = this.document.defaultView;
		if (!view) return this.countAtScroll(this.scrollPos);
		const viewport = this.getViewportRect();
		const contentRect = this.content.getBoundingClientRect();
		const style = getComputedStyle(this.content);
		const paddingTop = Number.parseFloat(style.paddingTop) || 0;
		const paddingRight = Number.parseFloat(style.paddingRight) || 0;
		const paddingLeft = Number.parseFloat(style.paddingLeft) || 0;
		const lineHeight = Math.max(8, Number.parseFloat(style.lineHeight) || 24);
		const values: number[] = [];

		if (this.verticalMode) {
			const edge =
				this.direction === "rtl"
					? viewport.right - paddingRight
					: viewport.left + paddingLeft;
			const top = Math.max(viewport.top, contentRect.top);
			const bottom = Math.min(viewport.bottom, contentRect.bottom);
			const ys = sampleBetween(top, bottom);
			for (const inset of [2, lineHeight / 2, lineHeight]) {
				const x = this.direction === "rtl" ? edge - inset : edge + inset;
				for (const y of ys) {
					const value = this.characterAtPoint(x, y);
					if (value !== undefined) values.push(value);
				}
			}
		} else {
			const edge = viewport.top + paddingTop;
			const left = Math.max(viewport.left, contentRect.left);
			const right = Math.min(viewport.right, contentRect.right);
			const xs = sampleBetween(left, right);
			for (const inset of [2, lineHeight / 2, lineHeight]) {
				for (const x of xs) {
					const value = this.characterAtPoint(x, edge + inset);
					if (value !== undefined) values.push(value);
				}
			}
		}

		if (values.length) return Math.min(...values);
		// A full-page illustration can be the first visible content while its
		// pixels start after a top/side margin. In that case caret hit-testing at
		// the reading edge sees no text at all, so select the first visible image
		// before falling back to the measures of whole nodes.
		return (
			this.firstVisibleImageCharacter() ?? this.countAtScroll(this.scrollPos)
		);
	}

	private searchBounds(scrollPos: number) {
		if (!this.sectionNodes.length) return { start: 0, end: this.nodes.length };
		const edge = this.readingEdge + scrollPos - this.scrollPos;
		let low = 0;
		let high = this.sectionNodes.length;
		while (low < high) {
			const mid = (low + high) >>> 1;
			if (this.sectionNodes[mid].element.getBoundingClientRect().bottom <= edge)
				low = mid + 1;
			else high = mid;
		}
		return (
			this.sectionNodes[low] ?? {
				start: this.nodes.length,
				end: this.nodes.length,
			}
		);
	}

	/** Characters read with the page scrolled there. */
	countAtScroll(scrollPos: number): number {
		if (this.measures) {
			const { ends, countAt } = this.measures;
			return countAt.get(ends[searchSorted(ends, scrollPos)]) ?? 0;
		}
		// Before the background index is ready, validate a saved pixel offset
		// with logarithmic live measurements. Upper-bound search includes all
		// inline nodes sharing the same trailing edge, just like the full map.
		const readPosition = this.liveEnds();
		const bounds = this.searchBounds(scrollPos);
		let low = bounds.start;
		let high = bounds.end;
		while (low < high) {
			const mid = (low + high) >>> 1;
			if (readPosition(mid) <= scrollPos) low = mid + 1;
			else high = mid;
		}
		return this.ends[low - 1] ?? 0;
	}

	/** The same as the measures, only for the nodes that are asked for. */
	private liveEnds() {
		const offset = this.scrollPos - this.readingEdge;
		const known = new Map<number, number>();
		return (index: number): number => {
			let drawn = index;
			while (drawn >= 0 && !known.has(drawn)) {
				const end = this.endOf(this.nodes[drawn]);
				if (end === undefined) drawn -= 1;
				else known.set(drawn, end + offset);
			}
			const position = known.get(drawn) ?? 0;
			for (let i = Math.max(0, drawn); i <= index; i += 1)
				known.set(i, position);
			return position;
		};
	}

	/**
	 * Where to scroll so that a character is at the reading edge. If it is not
	 * drawn, its node goes there, by where it starts: by where the one before
	 * ends, the space between paragraphs would leave a line cut in half.
	 */
	scrollOf(charCount: number): number {
		const exact = this.scrollOfDrawn(charCount);
		if (exact !== undefined) return exact;
		const index = searchSorted(this.ends, charCount);
		const node = this.nodes[index + 1] ?? this.nodes[index];
		if (!node) return 0;
		const rect = this.rectOfNode(node);
		const start = this.forwards(this.verticalMode ? rect.right : rect.top);
		return this.forwards(start - this.readingEdge + this.scrollPos);
	}

	private scrollOfDrawn(charCount: number): number | undefined {
		const rect = this.rectOfCharacter(charCount);
		if (!rect) return undefined;
		const viewport = this.getViewportRect();
		const style = getComputedStyle(this.content);
		if (this.verticalMode) {
			const padding =
				Number.parseFloat(
					this.direction === "rtl" ? style.paddingRight : style.paddingLeft,
				) || 0;
			const desired =
				this.direction === "rtl"
					? viewport.right - padding
					: viewport.left + padding;
			const rendered = this.direction === "rtl" ? rect.right : rect.left;
			return this.rawScrollPos + rendered - desired;
		}
		const paddingTop = Number.parseFloat(style.paddingTop) || 0;
		return this.rawScrollPos + rect.top - (viewport.top + paddingTop);
	}

	/** Where a character is drawn, or the last one before it that is. */
	rectOf(charCount: number): DOMRect | undefined {
		let count = charCount;
		let rect = this.rectOfCharacter(count);
		while (!rect && count > 0) {
			const node = this.nodes[this.nodeIndexOf(count)];
			count = Math.min(count, this.starts.get(node) ?? 0) - 1;
			rect = this.rectOfCharacter(count);
		}
		return rect;
	}

	private characterAtPoint(x: number, y: number): number | undefined {
		const caretDocument = this.document as Document & {
			caretPositionFromPoint?: (
				x: number,
				y: number,
			) => { offsetNode: Node; offset: number } | null;
			caretRangeFromPoint?: (x: number, y: number) => Range | null;
		};
		const position = caretDocument.caretPositionFromPoint?.(x, y);
		const node =
			position?.offsetNode.nodeType === Node.TEXT_NODE
				? (position.offsetNode as Text)
				: undefined;
		const offset = node ? position?.offset : undefined;
		const range = node ? null : caretDocument.caretRangeFromPoint?.(x, y);
		const rangeNode =
			range?.startContainer.nodeType === Node.TEXT_NODE
				? (range.startContainer as Text)
				: undefined;
		const finalNode = node ?? rangeNode;
		const finalOffset = offset ?? range?.startOffset;
		if (!finalNode || finalOffset === undefined) {
			return this.imageCharacterAtPoint(x, y);
		}
		const start = this.starts.get(finalNode);
		if (start === undefined) return undefined;
		if (!this.isCaretVisible(finalNode, finalOffset)) return undefined;
		return start + countTextCharactersBeforeOffset(finalNode.data, finalOffset);
	}

	// Over the blank end of a short page the caret snaps to the nearest text,
	// which can sit in another column off-screen; that is not what is read.
	private isCaretVisible(node: Text, offset: number) {
		const range = this.document.createRange();
		if (typeof range.getBoundingClientRect !== "function") return true;
		const from = Math.min(offset, Math.max(0, node.length - 1));
		range.setStart(node, from);
		range.setEnd(node, Math.min(node.length, from + 1));
		const rect = range.getBoundingClientRect();
		if (!rect.width && !rect.height) return true;
		const viewport = this.getViewportRect();
		return (
			rect.right > viewport.left &&
			rect.left < viewport.right &&
			rect.bottom > viewport.top &&
			rect.top < viewport.bottom
		);
	}

	/**
	 * Caret APIs intentionally return no text node over an illustration. Images
	 * are nevertheless reader-position characters, so use hit-testing to give
	 * each rendered image its own stable coordinate.
	 */
	private imageCharacterAtPoint(x: number, y: number): number | undefined {
		const documentWithHitTest = this.document as Document & {
			elementsFromPoint?: (x: number, y: number) => Element[];
			elementFromPoint?: (x: number, y: number) => Element | null;
		};
		const candidates = documentWithHitTest.elementsFromPoint?.(x, y) ?? [
			documentWithHitTest.elementFromPoint?.(x, y),
		];
		for (const candidate of candidates) {
			if (!candidate || !isNodeImage(candidate)) continue;
			const start = this.starts.get(candidate);
			if (start !== undefined) return start;
		}
		return undefined;
	}

	private firstVisibleImageCharacter(): number | undefined {
		const viewport = this.getViewportRect();
		let first: { character: number; readingCoordinate: number } | undefined;
		for (const node of this.nodes) {
			if (!isNodeImage(node) || !(node instanceof Element)) continue;
			const character = this.starts.get(node);
			if (character === undefined) continue;
			const rect = node.getBoundingClientRect();
			const intersectsViewport =
				rect.right > viewport.left &&
				rect.left < viewport.right &&
				rect.bottom > viewport.top &&
				rect.top < viewport.bottom;
			if (!intersectsViewport) continue;
			const readingCoordinate = this.verticalMode
				? this.direction === "rtl"
					? -rect.right
					: rect.left
				: rect.top;
			if (!first || readingCoordinate < first.readingCoordinate) {
				first = { character, readingCoordinate };
			}
		}
		return first?.character;
	}

	/** The node a character is in, or the last one at the end of the text. */
	private nodeIndexOf(charCount: number): number {
		const index = searchSorted(this.ends, charCount);
		const isEnded = (this.ends[index] ?? 0) <= charCount;
		return Math.min(
			this.nodes.length - 1,
			Math.max(0, index + (isEnded ? 1 : 0)),
		);
	}

	private rectOfCharacter(charCount: number): DOMRect | undefined {
		const node = this.nodes[this.nodeIndexOf(charCount)];
		if (!node) return undefined;
		if (isNodeImage(node) && node instanceof Element) {
			const rect = node.getBoundingClientRect();
			return rect.width || rect.height ? rect : undefined;
		}
		if (node.nodeType !== Node.TEXT_NODE) return undefined;
		const text = node as Text;
		const start = this.starts.get(text) ?? 0;
		const localCount = Math.max(0, charCount - start);
		const sourceOffset = sourceOffsetForCharacterCount(text.data, localCount);
		const range = this.document.createRange();
		const rangeStart = Math.min(
			sourceOffset,
			Math.max(0, text.data.length - 1),
		);
		const codePoint = text.data.codePointAt(rangeStart);
		const length = codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
		range.setStart(text, rangeStart);
		range.setEnd(text, Math.min(text.data.length, rangeStart + length));
		const rect = range.getBoundingClientRect();
		return rect.width || rect.height ? rect : undefined;
	}

	private getViewportRect() {
		if (
			this.scrollEl === this.document.documentElement ||
			this.scrollEl === this.document.body
		) {
			const width =
				this.document.documentElement.clientWidth ||
				this.document.defaultView?.innerWidth ||
				0;
			const height =
				this.document.documentElement.clientHeight ||
				this.document.defaultView?.innerHeight ||
				0;
			return { top: 0, left: 0, right: width, bottom: height };
		}
		return this.scrollEl.getBoundingClientRect();
	}

	private get rawScrollPos() {
		return this.verticalMode
			? this.scrollEl.scrollLeft
			: this.scrollEl.scrollTop;
	}

	private get scrollPos() {
		return this.forwards(this.rawScrollPos);
	}
}

function sampleBetween(start: number, end: number) {
	if (end <= start) return [(start + end) / 2];
	const size = end - start;
	// Include the leading edge: interior samples can miss a short first line
	// entirely and resolve to the following sentence instead.
	return [
		start + Math.min(1, size / 2),
		...[0.15, 0.35, 0.5, 0.65, 0.85].map((fraction) => start + size * fraction),
		end - Math.min(1, size / 2),
	];
}

async function yieldToMainThread() {
	const scheduler = (
		globalThis as typeof globalThis & {
			scheduler?: { yield?: () => Promise<void> };
		}
	).scheduler;
	if (scheduler?.yield) await scheduler.yield();
	else await new Promise<void>((resolve) => setTimeout(resolve, 0));
}
