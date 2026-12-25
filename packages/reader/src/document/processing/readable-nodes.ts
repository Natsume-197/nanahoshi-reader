import { isNodeImage } from "./character-count";

/**
 * What is read of a piece of a book, in order: its texts and its images.
 * Furigana is not (it repeats the word it is on), nor what the book hides.
 */
export function readableNodes(root: Node): Node[] {
	const found: Node[] = [];
	const visit = (parent: Node) => {
		if (isLeftOut(parent)) return;
		for (let node = parent.firstChild; node; node = node.nextSibling) {
			if (node.nodeType === Node.TEXT_NODE) {
				if (/\S/.test(node.nodeValue ?? "")) found.push(node);
			} else if (!isNodeImage(node)) visit(node);
			else if (!isLeftOut(node)) found.push(node);
		}
	};
	visit(root);
	return found;
}

function isLeftOut(node: Node): boolean {
	if (node.nodeName === "RT") return true;
	return (
		node instanceof HTMLElement &&
		(node.hasAttribute("hidden") || node.hasAttribute("aria-hidden"))
	);
}
