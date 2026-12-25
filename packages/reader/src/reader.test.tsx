import "@nanahoshi/test-utils/setup-dom";
import { afterEach, describe, expect, mock, test } from "bun:test";
import type { ReadingSessionsSource } from "@nanahoshi/sessions/source";
import { epubBook } from "@nanahoshi/test-utils/books";
import type { ReaderHost } from "./host/reader-host";
import type { ReadListenAudio, ReadListenSource } from "./modules/read-listen";
import type { OpenBook, ReaderModule } from "./reader-module";

class TestObserver {
	observe() {}
	unobserve() {}
	disconnect() {}
}
Object.assign(globalThis, {
	DOMParser: window.DOMParser,
	XMLSerializer: window.XMLSerializer,
	MutationObserver: window.MutationObserver,
	NodeFilter: window.NodeFilter,
	ResizeObserver: TestObserver,
	IntersectionObserver: TestObserver,
	addEventListener: window.addEventListener.bind(window),
	removeEventListener: window.removeEventListener.bind(window),
});
window.HTMLElement.prototype.scrollTo = () => {};
window.scrollTo = () => {};
window.Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
window.Range.prototype.getBoundingClientRect = () => new window.DOMRect();

const { act, cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { Reader } = await import("./reader");
const { sessions } = await import("./modules/sessions");
const { readListen } = await import("./modules/read-listen");

const file = new Blob([
	epubBook({
		title: "夜の本",
		chapters: [
			{ title: "一", body: ["雨が降っていた。", "彼は歩き出した。"] },
			{ title: "二", body: ["朝が来た。"] },
		],
	}),
]);
const book = { id: "book", title: "夜の本", filename: "yoru.epub" };

afterEach(() => {
	cleanup();
	localStorage.clear();
});

const sessionsModule = () =>
	sessions({
		source: {
			preferences: async () => ({
				mode: "automatic",
				idleMinutes: 5,
				dayStartHour: 0,
				goals: {
					readingUnit: "minutes",
					reading: null,
					listeningMinutes: null,
				},
			}),
			history: async () => ({ runId: null, segments: [] }),
			sync: async () => ({ runId: "run" }),
		} as unknown as ReadingSessionsSource,
	});
const readListenModule = () =>
	readListen({
		source: {} as ReadListenSource,
		audio: {} as ReadListenAudio,
		pairUuid: undefined,
		readyPairUuid: "pair",
		stopAudio: () => {},
		enterMode: () => {},
		leaveMode: () => {},
		exitReadListen: () => {},
	});

async function open(
	modules?: ReaderModule[],
	props: Partial<Parameters<typeof Reader>[0]> = {},
) {
	const host: ReaderHost = {
		openFile: async () => ({ filename: book.filename, blob: file }),
	};
	const view = render(
		<Reader
			host={host}
			book={book}
			modules={modules}
			onExit={() => {}}
			{...props}
		/>,
	);
	await waitFor(() => expect(view.getByText("雨が降っていた。")).toBeTruthy());
	await act(async () => {});
	return view;
}

describe("the modules an app turns on", () => {
	const session = "Reading session";
	const listen = "Read & Listen";

	for (const [name, list, shown] of [
		["none", undefined, []],
		["sessions", () => [sessionsModule()], [session]],
		["Read & Listen", () => [readListenModule()], [listen]],
		["all", () => [readListenModule(), sessionsModule()], [listen, session]],
	] as const) {
		test(`${name}: the book opens with their buttons and no others`, async () => {
			const view = await open(list?.());
			const buttons = view
				.getAllByRole("button", { hidden: true })
				.map((button) => button.getAttribute("aria-label"))
				.filter((label) => label === session || label === listen);
			expect(buttons).toEqual([...shown]);
		});
	}
});

describe("a module from outside", () => {
	test("draws in its places and hears the book", async () => {
		const seen: OpenBook[] = [];
		const onExit = mock(() => {});
		const view = await open(
			[
				{
					id: "guest",
					wrap: (reader) => <div data-testid="around">{reader}</div>,
					useBook: (openBook) => {
						seen.push(openBook);
						return {
							headerControl: <button type="button">Guest button</button>,
							layer: ({ sections }) => (
								<output>{sections.length} sections</output>
							),
							bottomBar: {
								content: <footer>Guest bar</footer>,
								expanded: true,
							},
							onExit,
						};
					},
				},
			],
			{ owner: "ana" },
		);

		expect(view.getByTestId("around").contains(view.getByRole("main"))).toBe(
			true,
		);
		expect(view.getByText("Guest button")).toBeTruthy();
		expect(view.getByText("2 sections")).toBeTruthy();
		// Its bar covers the book: the bar still answers, the book does not.
		expect(view.getByText("Guest bar").closest("[inert]")).toBeNull();
		expect(view.getByRole("main").hasAttribute("inert")).toBe(true);
		expect(seen[0]?.reading).toBe(false);
		const { owner, format, reading, renderer } = seen.at(-1) as OpenBook;
		expect({ owner, format, reading, renderer }).toEqual({
			owner: "ana",
			format: "epub",
			reading: true,
			renderer: "text-paginated",
		});

		fireEvent.click(view.getByTitle("Exit reader"));
		expect(onExit).toHaveBeenCalledTimes(1);
	});

	test("reads the sentence that was tapped, and only it gets the tap", async () => {
		const tapped: (string | null)[] = [];
		const view = await open([
			{
				id: "guest",
				useBook: () => ({
					onTap: (event) => {
						tapped.push((event.target as Element).textContent);
						return true;
					},
				}),
			},
			{
				id: "late",
				useBook: () => ({
					onTap: () => {
						throw new Error("The first module had already taken the tap");
					},
				}),
			},
		]);

		fireEvent.click(view.getByText("彼は歩き出した。"));

		expect(tapped).toEqual(["彼は歩き出した。"]);
	});

	test("a rejection before finishing keeps the book unfinished", async () => {
		const onBookCompleted = mock(() => {});
		const save = mock(async () => {});
		const notifyError = mock(() => {});
		let refuse = true;
		const view = await open(
			[
				{
					id: "guest",
					useBook: () => ({
						onComplete: async () => {
							if (refuse) throw new Error("not yet");
						},
					}),
				},
			],
			{
				host: {
					openFile: async () => ({ filename: book.filename, blob: file }),
					progress: { load: async () => null, save },
					notifyError,
				},
				onBookCompleted,
			},
		);
		const finish = async () => {
			fireEvent.click(view.getByTitle("More actions"));
			await act(async () => {
				fireEvent.click(view.getByText("Mark as finished"));
			});
		};
		save.mockClear();

		await finish();
		expect(onBookCompleted).not.toHaveBeenCalled();
		expect(save).not.toHaveBeenCalled();
		expect(notifyError).toHaveBeenCalledTimes(1);

		refuse = false;
		await finish();
		expect(save).toHaveBeenCalledWith(
			"book",
			expect.objectContaining({ status: "completed" }),
			{ keepalive: false },
		);
		expect(onBookCompleted).toHaveBeenCalledTimes(1);
	});
});

test("an app that does nothing with finished books is not offered to finish them", async () => {
	const view = await open();
	fireEvent.click(view.getByTitle("More actions"));

	expect(view.getByText("Full screen")).toBeTruthy();
	expect(view.queryByText("Mark as finished")).toBeNull();
});
