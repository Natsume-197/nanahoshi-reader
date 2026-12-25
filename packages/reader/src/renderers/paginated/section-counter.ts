import { getCharacterCount } from "../../document/processing/character-count";
import { readableNodes } from "../../document/processing/readable-nodes";
import { CharacterCounter } from "../continuous/character-counter";

interface SectionCounterOptions {
	/** Where the section being read is drawn, inside `scroller`. */
	content: HTMLElement;
	scroller: HTMLElement;
	vertical: boolean;
	sections: readonly Element[];
	/** Characters of each section, when they are already known. */
	counts?: readonly number[];
	/** From where a page starts to where the next one does. */
	getStride(): number;
	/** Where the page starts, in the whole section. */
	getPosition(): number;
}

/** Characters of a book that is drawn one section at a time. */
export class SectionCounter {
	readonly charCount: number;
	/** Characters read at the end of each section. */
	private readonly ends: number[] = [];
	private current?: { index: number; counter: CharacterCounter };

	constructor(private readonly options: SectionCounterOptions) {
		let count = 0;
		for (const [index, section] of options.sections.entries()) {
			count += options.counts?.[index] ?? countCharacters(section);
			this.ends.push(count);
		}
		this.charCount = count;
	}

	/** To call when another section is already drawn. */
	openSection(index: number) {
		const { content, scroller, vertical } = this.options;
		// The pages of vertical text go down, and the others go to the right.
		const axis = vertical ? "horizontal" : "vertical";
		this.current = {
			index,
			counter: new CharacterCounter(content, axis, "ltr", scroller, document),
		};
	}

	/** To call when the section is drawn in another way. */
	measure() {
		this.current?.counter.measure(this.options.getPosition());
	}

	/** Characters before the page, or -1 with no section open. */
	countRead(): number {
		if (!this.current) return -1;
		const { index, counter } = this.current;
		return this.startOf(index) + counter.countRead();
	}

	startOf(index: number): number {
		return this.ends[index - 1] ?? 0;
	}

	sectionOf(charCount: number): number {
		const index = this.ends.findIndex((end) => end > charCount);
		// A finished book is at the end of its last section.
		return index < 0 ? this.ends.length - 1 : index;
	}

	/** Start of the page with that character, or -1 if it is not in the section. */
	pageOf(charCount: number): number {
		if (!this.current) return -1;
		const { index, counter } = this.current;
		const inSection = charCount - this.startOf(index);
		if (!inSection) return 0;
		const isLater = charCount >= this.ends[index] && charCount < this.charCount;
		if (inSection < 0 || isLater) return -1;
		const rect = counter.rectOf(inSection);
		if (!rect) return 0;
		const { scroller, vertical, getPosition, getStride } = this.options;
		const page = scroller.getBoundingClientRect();
		const middle = vertical
			? (rect.top + rect.bottom) / 2 - page.top
			: (rect.left + rect.right) / 2 - page.left;
		const stride = getStride();
		return stride * Math.max(0, Math.floor((getPosition() + middle) / stride));
	}
}

function countCharacters(section: Element): number {
	return readableNodes(section).reduce(
		(count, node) => count + getCharacterCount(node),
		0,
	);
}
