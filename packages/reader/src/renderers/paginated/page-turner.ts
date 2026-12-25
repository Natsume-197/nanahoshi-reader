import type { Section, SectionWithProgress } from "../../document/types";

export interface PagedBook {
	/** Holds the section being read, and is what moves inside `scroller`. */
	content: HTMLElement;
	scroller: HTMLElement;
	/** Vertical text has its pages one under another. */
	vertical: boolean;
	pageGap: number;
	/** Width of a page, or its height in vertical text. */
	getPageSize(): number;
	sections: readonly Element[];
	/** The sections the table of contents knows. */
	contents: readonly Section[];
	getSectionIndex(): number;
	openSection(index: number, onOpened: () => void): void;
	/** Where the page starts, in the whole section. */
	getPosition(): number;
	setPosition(position: number): void;
	onPageChange(isUser: boolean): void;
	onProgress(progress: Map<string, SectionWithProgress>): void;
}

/** Turns the pages of a section, and goes to the next one after the last. */
export class PageTurner {
	constructor(private readonly book: PagedBook) {
		this.publishProgress(() => 0);
	}

	turn(direction: 1 | -1) {
		const position = this.book.getPosition();
		const target = position + this.stride * direction;
		if (direction > 0 && Math.ceil(target) >= this.sectionSize)
			this.openSection(1);
		else if (direction < 0 && !position) this.openSection(-1);
		else this.goTo(Math.max(0, target), true);
	}

	goTo(position: number, isUser: boolean) {
		const { book } = this;
		this.release();
		const size = this.sectionSize;
		// A short last page: the browser would stop scrolling before it, so the
		// text is moved instead.
		const isShort =
			!book.vertical && position > 0 && position + book.getPageSize() > size;
		if (isShort) book.content.style.transform = `translateX(${-position}px)`;
		book.scroller.scrollTo({
			[book.vertical ? "top" : "left"]: isShort ? 0 : position,
		});
		book.setPosition(position);
		this.publishSection((position / size) * 100 || 0);
		book.onPageChange(isUser);
	}

	/** Leaves the text where it is without the help of `goTo`. */
	release() {
		this.book.content.style.removeProperty("transform");
	}

	private get stride() {
		return this.book.getPageSize() + this.book.pageGap;
	}

	private get sectionSize() {
		const { scroller, vertical } = this.book;
		return vertical ? scroller.scrollHeight : scroller.scrollWidth;
	}

	private get lastPage() {
		const size = this.sectionSize;
		let position = 0;
		while (Math.ceil(position + this.stride) < size) position += this.stride;
		return position;
	}

	private openSection(step: 1 | -1) {
		const index = this.book.getSectionIndex() + step;
		if (!this.book.sections[index]) return;
		this.book.openSection(index, () =>
			this.goTo(step > 0 ? 0 : this.lastPage, true),
		);
	}

	/** The sections before this one are read, and the ones after it are not. */
	private publishSection(percent: number) {
		const { contents, sections, getSectionIndex } = this.book;
		const reference = sections[getSectionIndex()]?.id;
		const current = contents.findIndex((it) => it.reference === reference);
		if (current < 0) return;
		this.publishProgress((index) =>
			index === current ? percent : index < current ? 100 : 0,
		);
	}

	private publishProgress(progressOf: (index: number) => number) {
		const progress = this.book.contents.map(
			(section, index): [string, SectionWithProgress] => [
				section.reference,
				{ ...section, progress: progressOf(index) },
			],
		);
		this.book.onProgress(new Map(progress));
	}
}
