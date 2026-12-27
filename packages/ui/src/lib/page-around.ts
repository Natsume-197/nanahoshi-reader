/** What is different when the reader is only a part of somebody else's page. */
interface PageAround {
	/** At the end of the body, for what floats over the page. */
	floating: HTMLElement;
	/** The layer of our styles: there, those of the page count for nothing. */
	layer: string;
}

let around: PageAround | undefined;

export function setPageAround(page: PageAround | undefined) {
	around = page;
}

/** Where menus, dialogs… are drawn. */
export const portalRoot = (page: Document = document) =>
	around?.floating.ownerDocument === page ? around.floating : page.body;

/** Styles that are written while reading, such as those of a book. */
export const ownStyles = (css: string) =>
	around ? `@layer ${around.layer}{${css}}` : css;
