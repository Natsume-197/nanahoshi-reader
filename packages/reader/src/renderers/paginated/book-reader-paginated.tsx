import { useMountEffect } from "@nanahoshi/ui/hooks/use-mount-effect";
import { useWindowEvent } from "@nanahoshi/ui/hooks/use-window-event";
import { ownStyles } from "@nanahoshi/ui/lib/page-around";
import { type CSSProperties, useMemo, useRef, useState } from "react";
import type { LazyHtmlBook } from "../../document/lazy-html-book";
import { mergeImageOnlySectionRuns } from "../../document/merge-image-sections";
import { refitImageWidths } from "../../document/processing/image-dimensions";
import {
	type ReaderPosition,
	type ReaderTextAnchor,
	SECTION_REFERENCE_PREFIX,
} from "../../document/types";
import type { BaseReaderProps } from "../../reader-contract";
import {
	createReaderLayoutScheduler,
	type ReaderLayoutScheduler,
	useReaderSurfaceResize,
} from "../../session/reader-layout";
import { createTextReaderSession } from "../../session/text-reader-session";
import { ReaderLoadingOverlay } from "../../ui/chrome/reader-loading-overlay";
import { toggleChromeOnTap } from "../shared/reader-content-click";
import { applyReaderDocumentChrome } from "../shared/reader-document-chrome";
import { isReaderOverlayEvent } from "../shared/reader-overlay-event";
import { buildReaderClasses, buildReaderStyle } from "../shared/reader-style";
import { routeReaderTap } from "../shared/reader-tap";
import {
	readerColumnHeightCss,
	viewportHeight,
	viewportWidth,
	wholePixels,
} from "../shared/viewport";
import { PageTurner } from "./page-turner";
import { SectionCounter } from "./section-counter";
import { swipePageFlipDirection } from "./swipe-page-flip";
import { resolveReaderTextAnchorOffset } from "./text-anchor";

const PAGE_GAP = 40;

interface BookReaderPaginatedProps extends BaseReaderProps {
	avoidPageBreak: boolean;
	pageColumns: number;
	lazyBook?: LazyHtmlBook;
}

interface PaginatedInternals {
	sectionEls: Element[];
	counter?: SectionCounter;
	pages?: PageTurner;
	sectionIndex: number;
	virtualScrollPos: number;
	previousIntendedCount: number;
	recalcTimer?: ReturnType<typeof setTimeout>;
	resizeTimer?: ReturnType<typeof setTimeout>;
	layoutScheduler?: ReaderLayoutScheduler;
	lastWheelAt: number;
	/** Swipe origin for touch page-flips (mobile has no wheel/keyboard). */
	touchStartX: number;
	touchStartY: number;
	/** Small detached cache for the previous and next pre-parsed sections. */
	preparedSections: Map<number, Promise<PreparedSection>>;
	activeObjectUrls: string[];
	cancelStaging?: () => void;
	/** Invalidates async renders and late resource callbacks from older sections. */
	renderGeneration: number;
}

interface PreparedSection {
	container: HTMLElement;
	resourcesReady: Promise<void>;
	objectUrls: string[];
}

function revokeObjectUrls(urls: readonly string[]) {
	for (const url of urls) URL.revokeObjectURL(url);
}

function disposePreparedSection(prepared: PreparedSection) {
	prepared.container.replaceChildren();
	revokeObjectUrls(prepared.objectUrls);
}

function getHorizontalPadding() {
	if (typeof window === "undefined") return 0;
	return viewportWidth() >= 768 ? 32 : 16;
}

export function computeViewport(
	verticalMode: boolean,
	firstDimensionMargin: number,
	secondDimensionMaxValue: number,
	viewport?: { width: number; height: number },
	horizontalPadding?: number,
) {
	if (typeof window === "undefined" && !viewport)
		return { width: 0, height: 0 };
	const measuredViewport = viewport ?? {
		width: viewportWidth(),
		height: viewportHeight(),
	};
	const shellPadding = horizontalPadding ?? getHorizontalPadding();

	// In vertical mode firstDimensionMargin is already physical left/right
	// padding on the border-box book surface (buildReaderStyle). Subtracting it
	// here as well applies the same setting twice and desynchronizes the CSS
	// column width from the actual content box.
	let width = measuredViewport.width - shellPadding * 2;
	// No vertical padding: the text fills the whole screen height (the header
	// strip and footer are transparent overlays, not reserved bands).
	let height =
		measuredViewport.height -
		(!verticalMode && firstDimensionMargin ? firstDimensionMargin * 2 : 0);

	if (!verticalMode && secondDimensionMaxValue) {
		width = Math.min(secondDimensionMaxValue, width);
	}
	if (verticalMode && secondDimensionMaxValue) {
		height = Math.min(secondDimensionMaxValue, height);
	}
	return { width, height };
}

/** The route ends above the reserve (player or bottom safe area); so must the page. */
export function getPaginatedPageHeight(viewportHeightPx: number) {
	return wholePixels(
		`max(0px, calc(${viewportHeightPx}px - var(--reader-player-reserve-current)))`,
	);
}

export function paginatedReaderFrameStyle(
	horizontalPadding: number,
	verticalMode: boolean,
	viewportHeightPx: number,
): CSSProperties {
	return {
		paddingLeft: `${horizontalPadding}px`,
		paddingRight: `${horizontalPadding}px`,
		...(verticalMode
			? {
					height: getPaginatedPageHeight(viewportHeightPx),
					display: "flex",
					alignItems: "center",
				}
			: {}),
	};
}

/** The physical X offset that centres a rendered illustration in the viewport. */
export function viewportCenteredTranslateX(
	viewportWidthPx: number,
	leftPx: number,
	widthPx: number,
) {
	return viewportWidthPx / 2 - (leftPx + widthPx / 2);
}

function waitForImageDecode(image: HTMLImageElement): Promise<void> {
	if (typeof image.decode === "function") {
		return image.decode();
	}
	if (image.complete) return Promise.resolve();
	return new Promise((resolve) => {
		image.addEventListener("load", () => resolve(), { once: true });
		image.addEventListener("error", () => resolve(), { once: true });
	});
}

/**
 * A fixed-layout EPUB usually stores artwork as `<svg><image href="…">`.
 * `HTMLImageElement.decode()` cannot be called on the SVG node, so decode the
 * nested resource through a short-lived HTML image before the section becomes
 * visible. Waiting here also makes `scrollWidth` safe for backward pagination.
 */
async function waitForSectionImageResources(
	container: HTMLElement,
	document: Document,
): Promise<void> {
	const imageDecodes = Array.from(container.querySelectorAll("img")).map(
		(img) => {
			img.loading = "eager";
			return waitForImageDecode(img);
		},
	);
	const svgResourceHrefs = new Set(
		Array.from(container.querySelectorAll("svg image"))
			.map(
				(image) =>
					image.getAttribute("href") ??
					image.getAttributeNS("http://www.w3.org/1999/xlink", "href"),
			)
			.filter(
				(href): href is string => Boolean(href) && !href?.startsWith("#"),
			),
	);
	for (const href of svgResourceHrefs) {
		const image = document.createElement("img");
		image.loading = "eager";
		image.src = href;
		imageDecodes.push(waitForImageDecode(image));
	}
	const allResourcesReady = Promise.allSettled(imageDecodes);
	// Text chapters can contain artwork dozens of pages ahead. Their dimensions
	// are already reserved at format time, so decoding every image must not hold
	// the chapter transition. Image-only sections are the exception: displaying
	// them before decode is exactly the blank-page race this boundary prevents.
	const isImageOnly =
		imageDecodes.length > 0 &&
		(container.textContent?.replace(/\s/gu, "").length ?? 0) === 0;
	if (isImageOnly) {
		await allResourcesReady;
	} else {
		void allResourcesReady;
	}
}

export function BookReaderPaginated({
	htmlContent,
	language,
	verticalMode,
	theme,
	fontFamilyGroupOne,
	fontFamilyGroupTwo,
	fontWeight,
	fontSize,
	lineHeight,
	textIndentation,
	textMarginMode,
	textMarginValue,
	verticalTextOrientation,
	enableFontKerning,
	enableFontVPAL,
	prioritizeReaderStyles,
	enableTextJustification,
	enableTextWrapPretty,
	secondDimensionMaxValue,
	firstDimensionMargin,
	hideFurigana,
	furiganaStyle,
	disableWheelNavigation,
	navigationBlocked,
	avoidPageBreak,
	pageColumns,
	lazyBook,
	sections,
	initialPosition,
	onPositionChange,
	onSectionProgressChange,
	onToggleChrome,
	onTextTap,
	apiRef,
}: BookReaderPaginatedProps) {
	const scrollElRef = useRef<HTMLDivElement | null>(null);
	const contentElRef = useRef<HTMLDivElement | null>(null);
	const internalsRef = useRef<PaginatedInternals>({
		sectionEls: [],
		sectionIndex: 0,
		virtualScrollPos: 0,
		previousIntendedCount: initialPosition?.exploredCharCount ?? 0,
		lastWheelAt: 0,
		touchStartX: Number.NaN,
		touchStartY: Number.NaN,
		preparedSections: new Map(),
		activeObjectUrls: [],
		renderGeneration: 0,
	});
	const [allowDisplay, setAllowDisplay] = useState(false);
	const [resizeTick, setResizeTick] = useState(0);
	// Viewport depends on live settings (margins/max size) and window size.
	// biome-ignore lint/correctness/useExhaustiveDependencies: resizeTick re-reads the window size
	const viewport = useMemo(
		() =>
			computeViewport(
				verticalMode,
				firstDimensionMargin,
				secondDimensionMaxValue,
			),
		[verticalMode, firstDimensionMargin, secondDimensionMaxValue, resizeTick],
	);
	const viewportRef = useRef(viewport);
	viewportRef.current = viewport;
	const horizontalPadding = getHorizontalPadding();
	const textSession = createTextReaderSession({
		sections,
		getCharacterCount: () => internalsRef.current.counter?.charCount ?? 0,
	});

	const onPositionChangeRef = useRef(onPositionChange);
	onPositionChangeRef.current = onPositionChange;
	const onSectionProgressChangeRef = useRef(onSectionProgressChange);
	onSectionProgressChangeRef.current = onSectionProgressChange;
	const disableWheelNavigationRef = useRef(disableWheelNavigation);
	disableWheelNavigationRef.current = disableWheelNavigation;
	const navigationBlockedRef = useRef(navigationBlocked);
	navigationBlockedRef.current = navigationBlocked;
	// Live settings read by long-lived DOM handlers (no remount on change).
	const toggleChromeRef = useRef(onToggleChrome);
	toggleChromeRef.current = onToggleChrome;
	const textTapRef = useRef(onTextTap);
	textTapRef.current = onTextTap;
	const livePropsRef = useRef({
		hideFurigana,
		furiganaStyle,
	});
	livePropsRef.current = { hideFurigana, furiganaStyle };

	const positionForExplored = (exploredCharCount: number): ReaderPosition => {
		return textSession.positionFor(exploredCharCount);
	};

	const reportExplored = (intendedCount?: number) => {
		const s = internalsRef.current;
		if (!s.counter) return;
		const explored = intendedCount ?? s.counter.countRead();
		onPositionChangeRef.current(positionForExplored(Math.max(0, explored)));
	};

	const clearPreparedSections = () => {
		const s = internalsRef.current;
		s.cancelStaging?.();
		s.cancelStaging = undefined;
		for (const pending of s.preparedSections.values()) {
			void pending.then(disposePreparedSection);
		}
		s.preparedSections.clear();
		revokeObjectUrls(s.activeObjectUrls);
		s.activeObjectUrls = [];
	};

	// Reserved widths must track the max-height cap in reader.css, or the cap
	// engages and distorts images whose `width` attribute is already set.
	const refitImages = () => {
		const s = internalsRef.current;
		const height =
			scrollElRef.current?.clientHeight || viewportRef.current.height;
		if (!height) return;
		for (const sectionEl of s.sectionEls) {
			refitImageWidths(sectionEl as HTMLElement, height);
		}
		const contentEl = contentElRef.current;
		if (contentEl) refitImageWidths(contentEl, height);
		s.cancelStaging?.();
		s.cancelStaging = undefined;
	};

	// Tategaki's multicolumn geometry positions an image-only EPUB section at
	// its reading edge. Its exact physical X position varies with the viewport,
	// reader padding, and publication CSS, so centre it from the measured box.
	// Transforming the inner wrapper keeps that correction out of pagination.
	const centerStandaloneIllustrations = () => {
		if (!verticalMode) return;
		const contentEl = contentElRef.current;
		if (!contentEl) return;

		for (const wrapper of Array.from(
			contentEl.querySelectorAll<HTMLElement>(
				".nanahoshi-book-body-wrapper.nanahoshi-no-text .nanahoshi-img-parent",
			),
		)) {
			wrapper.style.removeProperty("transform");
			const rect = wrapper.getBoundingClientRect();
			wrapper.style.transform = `translateX(${viewportCenteredTranslateX(
				viewportWidth(),
				rect.left,
				rect.width,
			)}px)`;
		}
	};

	// Re-measures the current section and re-anchors to the last user-intended
	// reading position.
	const relayoutNow = () => {
		const s = internalsRef.current;
		if (!s.counter || !s.pages) return;
		refitImages();
		centerStandaloneIllustrations();
		s.pages.goTo(0, false);
		s.counter.measure();
		const exploredCharCount = Math.max(0, s.previousIntendedCount);
		const pos = s.counter.pageOf(exploredCharCount);
		if (pos >= 0) {
			s.pages.goTo(pos, false);
		}
		reportExplored(exploredCharCount);
	};

	// Coalesce pending settings changes and measure after React commits the
	// new layout props, without a fixed delay on each click.
	const scheduleRelayout = (position?: ReaderPosition) => {
		const s = internalsRef.current;
		if (position) s.previousIntendedCount = position.exploredCharCount;
		s.layoutScheduler?.request();
	};

	// Pre-parse + decode images off-DOM so section crossings paint instantly.
	const prepareSection = (
		index: number,
	): Promise<PreparedSection | undefined> => {
		const s = internalsRef.current;
		const section = s.sectionEls[index];
		if (!section) return Promise.resolve(undefined);
		const existing = s.preparedSections.get(index);
		if (existing) return existing;
		const pending = (async (): Promise<PreparedSection> => {
			const container = document.createElement("div");
			let objectUrls: string[] = [];
			if (lazyBook) {
				const formatted = await lazyBook.loadSection(
					index,
					scrollElRef.current?.clientHeight || viewportRef.current.height,
				);
				container.innerHTML = formatted.elementHtml;
				if (formatted.styleSheet) {
					const style = document.createElement("style");
					style.textContent = ownStyles(formatted.styleSheet);
					container.prepend(style);
				}
				objectUrls = formatted.objectUrls;
			} else {
				container.innerHTML = section.innerHTML;
			}
			return {
				container,
				resourcesReady: waitForSectionImageResources(container, document),
				objectUrls,
			};
		})();
		s.preparedSections.set(index, pending);
		return pending;
	};

	const scheduleAdjacentStaging = (index: number) => {
		const s = internalsRef.current;
		const targets = [index - 1, index + 1].filter((target) =>
			Boolean(s.sectionEls[target]),
		);
		s.cancelStaging?.();
		for (const [preparedIndex, pending] of s.preparedSections) {
			if (targets.includes(preparedIndex)) continue;
			s.preparedSections.delete(preparedIndex);
			void pending.then(disposePreparedSection);
		}
		if (!targets.length) return;

		const stageTargets = () => {
			for (const target of targets) prepareSection(target);
		};

		if (typeof requestIdleCallback === "function") {
			const handle = requestIdleCallback(stageTargets, {
				timeout: 2000,
			});
			s.cancelStaging = () => cancelIdleCallback(handle);
		} else {
			const handle = setTimeout(stageTargets, 300);
			s.cancelStaging = () => clearTimeout(handle);
		}
	};

	const renderSection = (index: number, onRendered?: () => void) => {
		const s = internalsRef.current;
		const contentEl = contentElRef.current;
		const section = s.sectionEls[index];
		if (!contentEl || !section) return;

		const generation = ++s.renderGeneration;
		void prepareSection(index).then((prepared) => {
			if (!prepared) return;
			return prepared.resourcesReady.then(() => {
				if (generation !== s.renderGeneration) return;
				s.preparedSections.delete(index);
				revokeObjectUrls(s.activeObjectUrls);
				s.activeObjectUrls = prepared.objectUrls;

				s.sectionIndex = index;
				s.pages?.release();
				s.virtualScrollPos = 0;
				scrollElRef.current?.scrollTo({ top: 0, left: 0 });
				// Moving the prepared nodes preserves decoded <img> instances; SVG
				// resources were decoded through HTML image proxies above.
				contentEl.replaceChildren(...Array.from(prepared.container.childNodes));
				contentEl.id = section.id?.startsWith(SECTION_REFERENCE_PREFIX)
					? section.id
					: "";
				s.counter?.openSection(index);
				contentEl.dataset.readerCharacterStart = String(
					s.counter?.startOf(index) ?? 0,
				);
				centerStandaloneIllustrations();

				// Geometry reads below synchronously lay out the decoded section. Keep
				// replacement, measurement, and the destination-page scroll in one task:
				// yielding to animation frames here briefly paints page zero while a
				// backwards transition is trying to land on the section's last page.
				s.counter?.measure();
				// The caller owns the destination. Reporting here would sample the
				// freshly mounted section at page zero before a backwards/restore
				// transition places its real page, making the footer briefly jump.
				onRendered?.();
				setAllowDisplay(true);
				scheduleAdjacentStaging(index);
			});
		});
	};

	const findSectionIndex = (reference: string) =>
		internalsRef.current.sectionEls.findIndex(
			(section) =>
				section.id === reference ||
				section.querySelector(`[id="${reference}"]`),
		);

	const navigateToSection = (reference: string) => {
		const s = internalsRef.current;
		const targetIndex = findSectionIndex(reference);
		if (targetIndex === -1) return;

		renderSection(targetIndex, () => {
			s.pages?.goTo(0, true);
		});
	};

	const resolveTextAnchor = (anchor: ReaderTextAnchor) => {
		const s = internalsRef.current;
		const sectionIndex = findSectionIndex(anchor.sectionReference);
		const section = s.sectionEls[sectionIndex];
		if (sectionIndex < 0 || !section || !s.counter) return undefined;
		// Lazy section descriptors contain no text. Resolve against the mounted
		// section once its asynchronous load has completed.
		const mounted = contentElRef.current;
		const source =
			s.sectionIndex === sectionIndex &&
			mounted?.hasChildNodes() &&
			mounted.id === section.id
				? mounted
				: section;
		const sectionOffset = resolveReaderTextAnchorOffset(source, anchor);
		return sectionOffset === undefined
			? undefined
			: s.counter.startOf(sectionIndex) + sectionOffset;
	};

	const navigateToTextAnchor = (anchor: ReaderTextAnchor) => {
		const s = internalsRef.current;
		const sectionIndex = findSectionIndex(anchor.sectionReference);
		if (sectionIndex < 0) return;

		const scrollToAnchor = () => {
			const targetCharacter = resolveTextAnchor(anchor);
			if (targetCharacter === undefined) return;
			const position = s.counter?.pageOf(targetCharacter);
			if (position === undefined || position < 0) return;
			s.previousIntendedCount = targetCharacter;
			s.pages?.goTo(position, false);
			reportExplored(targetCharacter);
		};
		if (
			s.sectionIndex === sectionIndex &&
			contentElRef.current?.hasChildNodes() &&
			contentElRef.current.id === s.sectionEls[sectionIndex]?.id
		) {
			// A newer cue in the mounted chapter cancels an older pending jump.
			s.renderGeneration += 1;
			scrollToAnchor();
		} else {
			renderSection(sectionIndex, scrollToAnchor);
		}
	};

	useMountEffect(() => {
		const scrollEl = scrollElRef.current;
		const contentEl = contentElRef.current;
		if (!scrollEl || !contentEl) return;

		const s = internalsRef.current;
		let cancelled = false;
		const initialRenderGeneration = s.renderGeneration;
		const layoutScheduler = createReaderLayoutScheduler({
			run: (transaction) => {
				document.fonts.ready.then(() => {
					if (cancelled || !transaction.isCurrent()) return;
					relayoutNow();
				});
			},
		});
		s.layoutScheduler = layoutScheduler;

		const cleanupChrome = applyReaderDocumentChrome({
			mode: "paginated",
			verticalMode,
			backgroundColor: theme.backgroundColor,
		});

		if (lazyBook) {
			// Placeholders keep the page manager's small interface intact; their
			// real DOM is requested only when a section is rendered.
			s.sectionEls = sections.map((section) => {
				const placeholder = document.createElement("div");
				placeholder.id = section.reference;
				return placeholder;
			});
		} else {
			const tempContainer = document.createElement("div");
			tempContainer.innerHTML = htmlContent;
			// Vertical mode is always single-column, so runs stay one per page there.
			s.sectionEls = verticalMode
				? Array.from(tempContainer.children)
				: mergeImageOnlySectionRuns(
						Array.from(tempContainer.children),
						document,
					);
		}

		// The multicolumn container can shrink to the text left on a page.
		// Its clientHeight is therefore content geometry, not the page stride.
		// Read & Listen anchors must snap against the visible player-safe
		// surface or a sentence crossing the boundary exposes two pages.
		const getPageSize = () =>
			verticalMode
				? scrollEl.clientHeight || viewportRef.current.height
				: viewportRef.current.width;

		const counter = new SectionCounter({
			content: contentEl,
			scroller: scrollEl,
			vertical: verticalMode,
			sections: s.sectionEls,
			counts: lazyBook?.sectionCharacterCounts,
			getStride: () => getPageSize() + PAGE_GAP,
			getPosition: () => s.virtualScrollPos,
		});
		s.counter = counter;

		const pages = new PageTurner({
			content: contentEl,
			scroller: scrollEl,
			vertical: verticalMode,
			pageGap: PAGE_GAP,
			getPageSize,
			sections: s.sectionEls,
			contents: sections,
			getSectionIndex: () => s.sectionIndex,
			openSection: renderSection,
			getPosition: () => s.virtualScrollPos,
			setPosition: (position) => {
				s.virtualScrollPos = position;
			},
			onPageChange: (isUser) => {
				if (!isUser) {
					// A reflow/restore can temporarily expose a different page while
					// columns settle. It is not reader input, so never publish its
					// geometry as progress.
					reportExplored(s.previousIntendedCount);
					return;
				}
				const explored = Math.max(0, counter.countRead());
				s.previousIntendedCount = explored;
				reportExplored(explored);
			},
			onProgress: (progress) => onSectionProgressChangeRef.current(progress),
		});
		s.pages = pages;

		const handleContentClick = (event: MouseEvent) =>
			routeReaderTap(event, {
				furigana: livePropsRef.current,
				navigateToSection,
				onTextTap: textTapRef.current,
				action: () => toggleChromeOnTap(event, toggleChromeRef.current),
			});
		// On the page, not the text: the gap between two columns is where a centre tap lands.
		scrollEl.addEventListener("click", handleContentClick);

		// Late image loads reflow the columns: re-measure and keep position.
		const handleResourceLoad = () => {
			const generation = s.renderGeneration;
			const sectionIndex = s.sectionIndex;
			clearTimeout(s.recalcTimer);
			s.recalcTimer = setTimeout(() => {
				if (
					cancelled ||
					generation !== s.renderGeneration ||
					sectionIndex !== s.sectionIndex ||
					!s.counter ||
					!s.pages
				) {
					return;
				}
				s.counter.measure();
				const pos = s.counter.pageOf(s.previousIntendedCount);
				if (pos >= 0) {
					s.pages.goTo(pos, false);
				}
				reportExplored(s.previousIntendedCount);
			}, 150);
		};
		contentEl.addEventListener("load", handleResourceLoad, true);

		// Wheel flips pages (nanahoshi: throttled, passive)
		const handleWheel = (ev: WheelEvent) => {
			if (
				disableWheelNavigationRef.current ||
				navigationBlockedRef.current ||
				isReaderOverlayEvent(ev)
			) {
				return;
			}
			const now = Date.now();
			if (now - s.lastWheelAt < 50) return;
			s.lastWheelAt = now;

			// Sideways, vertical text goes on to the left.
			const forwards =
				(verticalMode ? -ev.deltaX : ev.deltaX) || ev.deltaY || 1;
			pages.turn(forwards < 0 ? -1 : 1);
		};
		document.body.addEventListener("wheel", handleWheel, { passive: true });

		const handleTouchStart = (ev: TouchEvent) => {
			if (navigationBlockedRef.current || ev.touches.length !== 1) {
				s.touchStartX = Number.NaN;
				s.touchStartY = Number.NaN;
				return;
			}
			const touch = ev.touches[0];
			s.touchStartX = touch.clientX;
			s.touchStartY = touch.clientY;
		};

		const handleTouchEnd = (ev: TouchEvent) => {
			if (navigationBlockedRef.current) {
				s.touchStartX = Number.NaN;
				s.touchStartY = Number.NaN;
				return;
			}
			if (Number.isNaN(s.touchStartX) || Number.isNaN(s.touchStartY)) return;

			const startX = s.touchStartX;
			const startY = s.touchStartY;
			const touch = ev.changedTouches[0];
			s.touchStartX = Number.NaN;
			s.touchStartY = Number.NaN;
			if (!touch) return;

			const direction = swipePageFlipDirection(
				touch.clientX - startX,
				touch.clientY - startY,
				verticalMode,
			);
			if (!direction) return;

			ev.preventDefault();
			s.pages?.turn(direction);
		};
		scrollEl.addEventListener("touchstart", handleTouchStart, {
			passive: true,
		});
		scrollEl.addEventListener("touchend", handleTouchEnd, { passive: false });

		const finishInit = () => {
			if (cancelled) return;

			// load-time widths assume a full-height page
			refitImages();
			// The API is available before fonts settle. A requested cue owns the
			// destination if narration already navigated during startup.
			if (s.renderGeneration !== initialRenderGeneration) {
				scheduleRelayout();
				return;
			}

			// `exploredCharCount` is the canonical coordinate shared by every
			// renderer. A chapter locator remains useful for cross-document restore,
			// but its offsets are measured by a different engine and must not replace
			// that global coordinate during a layout switch.
			const charCount = Math.max(0, initialPosition?.exploredCharCount ?? 0);
			const startIndex = charCount ? counter.sectionOf(charCount) : 0;

			renderSection(startIndex, () => {
				s.previousIntendedCount = charCount;
				if (charCount) {
					const pos = counter.pageOf(charCount);
					if (pos >= 0) {
						pages.goTo(pos, false);
					}
				}
				reportExplored(s.previousIntendedCount);
			});
		};

		document.fonts.ready.then(() => {
			requestAnimationFrame(finishInit);
		});

		apiRef({
			nextPage: () => pages.turn(1),
			prevPage: () => pages.turn(-1),
			snapToPage: () => {
				const stride =
					(verticalMode
						? viewportRef.current.height
						: viewportRef.current.width) + PAGE_GAP;
				const browserPosition = verticalMode
					? scrollEl.scrollTop
					: scrollEl.scrollLeft;
				pages.goTo(
					stride * Math.round(Math.max(0, browserPosition) / stride),
					false,
				);
			},
			navigateToSection,
			navigateToTextAnchor,
			resolveTextAnchor,
			// Paginated mode never shows a document scrollbar (body is
			// overflow-hidden), so there is nothing to hide.
			getPosition: () =>
				positionForExplored(Math.max(0, s.previousIntendedCount)),
			scrollToPosition: (position) => {
				const target = Math.max(0, position.exploredCharCount);
				// Count 0 = the book start: first section, first page.
				const index = target ? counter.sectionOf(target) : 0;
				const scroll = () => {
					s.previousIntendedCount = target;
					const pos = target ? counter.pageOf(target) : 0;
					if (pos >= 0) {
						pages.goTo(pos, false);
					}
				};
				if (s.sectionIndex === index) {
					scroll();
				} else {
					renderSection(index, scroll);
				}
			},
			relayout: scheduleRelayout,
		});

		return () => {
			cancelled = true;
			s.renderGeneration += 1;
			layoutScheduler.cancel();
			if (s.layoutScheduler === layoutScheduler) {
				s.layoutScheduler = undefined;
			}
			clearTimeout(s.recalcTimer);
			clearTimeout(s.resizeTimer);
			clearPreparedSections();
			scrollEl.removeEventListener("click", handleContentClick);
			contentEl.removeEventListener("load", handleResourceLoad, true);
			scrollEl.removeEventListener("touchstart", handleTouchStart);
			scrollEl.removeEventListener("touchend", handleTouchEnd);
			contentEl.innerHTML = "";
			document.body.removeEventListener("wheel", handleWheel);
			cleanupChrome();
			apiRef(null);
		};
	});

	const scheduleSurfaceRelayout = () => {
		const s = internalsRef.current;
		// Resize fires after column geometry has started changing. Preserve the
		// last user-intended character rather than sampling a transient page.
		clearTimeout(s.resizeTimer);
		s.resizeTimer = setTimeout(() => {
			setResizeTick((tick) => tick + 1);
			scheduleRelayout();
		}, 100);
	};
	useWindowEvent("resize", scheduleSurfaceRelayout);
	useReaderSurfaceResize(() => scrollElRef.current, scheduleSurfaceRelayout);

	const { width, height } = viewport;
	const columnCount = verticalMode ? 1 : pageColumns || Math.ceil(width / 1000);
	const pageHeight = verticalMode
		? readerColumnHeightCss(viewportHeight(), secondDimensionMaxValue)
		: getPaginatedPageHeight(height);

	const scrollElStyle: CSSProperties = {
		...buildReaderStyle({
			theme,
			fontFamilyGroupOne,
			fontFamilyGroupTwo,
			fontWeight,
			fontSize,
			lineHeight,
			textIndentation,
			textMarginValue,
			verticalTextOrientation,
			verticalMode,
			firstDimensionMargin,
			enableFontKerning,
			enableFontVPAL,
		}),
		maxWidth: width ? `${width}px` : undefined,
		maxHeight: verticalMode && height ? pageHeight : undefined,
		// Page turns are horizontal swipes in both writing modes; the browser
		// must not claim that axis or it cancels the touch before touchend.
		touchAction: "pan-y pinch-zoom",
		...({
			"--book-page-width": `${width}px`,
			"--book-page-height": pageHeight,
			"--book-page-column-width":
				!verticalMode && columnCount === 1 ? `${width}px` : "",
			"--book-page-columns": columnCount,
			"--book-page-image-width": `${
				verticalMode ? width : (width + PAGE_GAP) / columnCount - PAGE_GAP
			}px`,
		} as CSSProperties),
	};

	const scrollElClasses = buildReaderClasses({
		mode: "paginated",
		verticalMode,
		hideFurigana,
		furiganaStyle,
		fontWeight,
		prioritizeReaderStyles,
		enableTextJustification,
		enableTextWrapPretty,
		textMarginMode,
		avoidPageBreak,
	});

	return (
		<>
			{/* Physical padding: Tailwind px-* is logical (padding-inline) and
			    under vertical-rl it becomes vertical padding, shrinking the
			    page height and breaking the column math. */}
			<div
				style={paginatedReaderFrameStyle(
					horizontalPadding,
					verticalMode,
					viewportHeight(),
				)}
			>
				<div
					ref={scrollElRef}
					data-reader-renderer="text-paginated"
					lang={language || undefined}
					className={scrollElClasses}
					style={scrollElStyle}
				>
					<div ref={contentElRef} className="book-content-container" />
				</div>
			</div>

			{!allowDisplay && <ReaderLoadingOverlay theme={theme} />}
		</>
	);
}
