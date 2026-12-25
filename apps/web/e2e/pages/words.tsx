/**
 * A dictionary written outside the reader, with only what the reader offers to
 * anybody: it colours the words somebody knows and answers a tap on one.
 */
import type { ReaderModule } from "@nanahoshi/reader";
import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useState } from "react";

const KNOWN = ["雨", "傘", "駅"];
const segmenter = new Intl.Segmenter("ja", { granularity: "word" });

export const words: ReaderModule = {
	id: "words",
	useBook({ runtime }) {
		const [word, setWord] = useState<string>();
		return {
			onTap(event) {
				const range = wordAt(event.clientX, event.clientY);
				if (!range) return false;
				CSS.highlights.set("tapped-word", new Highlight(range));
				setWord(range.toString());
				return true;
			},
			layer: ({ domRevision }) => (
				<>
					<KnownWords key={domRevision} surface={runtime.surfaceRef.current} />
					{word && (
						<output
							aria-label="Word"
							className="fixed right-4 bottom-12 z-20 rounded-xl bg-popover px-4 py-3 text-popover-foreground shadow-lg"
						>
							{word}
						</output>
					)}
				</>
			),
		};
	},
};

/** Marks the text there is, and again each time the reader changes it. */
function KnownWords({ surface }: { surface: HTMLElement | null }) {
	useMountEffect(() => {
		if (!surface) return;
		const mark = () => {
			const ranges = textNodes(surface).flatMap((node) =>
				[...segmenter.segment(node.data)]
					.filter(({ segment }) => KNOWN.includes(segment))
					.map(({ index, segment }) => rangeOf(node, index, segment.length)),
			);
			CSS.highlights.set("known-words", new Highlight(...ranges));
		};
		mark();
		const observer = new MutationObserver(mark);
		observer.observe(surface, { childList: true, subtree: true });
		return () => {
			observer.disconnect();
			CSS.highlights.delete("known-words");
		};
	});
	return null;
}

function textNodes(root: Node) {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const nodes: Text[] = [];
	while (walker.nextNode()) nodes.push(walker.currentNode as Text);
	return nodes;
}

function wordAt(x: number, y: number) {
	const caret = document.caretPositionFromPoint(x, y);
	if (!(caret?.offsetNode instanceof Text)) return;
	const node = caret.offsetNode;
	for (const { index, segment, isWordLike } of segmenter.segment(node.data)) {
		if (!isWordLike || index > caret.offset) continue;
		if (index + segment.length < caret.offset) continue;
		const range = rangeOf(node, index, segment.length);
		// The nearest letter may be far from the finger, at the end of a line.
		const touched = [...range.getClientRects()].some(
			(box) =>
				x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
		);
		if (touched) return range;
	}
}

function rangeOf(node: Text, start: number, length: number) {
	const range = document.createRange();
	range.setStart(node, start);
	range.setEnd(node, start + length);
	return range;
}
