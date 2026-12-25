import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, mock, test } from "bun:test";
import type { ReadingSessionsSource } from "@nanahoshi/sessions/source";

const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { AppLink } = await import("./app-link");
const { SessionsProvider } = await import("./sessions-context");

const openLink = mock((_href: string) => {});
const show = (open?: typeof openLink) =>
	render(
		<SessionsProvider source={{} as ReadingSessionsSource} openLink={open}>
			<AppLink href="/dashboard/stats">Stats</AppLink>
		</SessionsProvider>,
	);
afterEach(() => {
	cleanup();
	openLink.mockClear();
});

test("a plain click opens the page in the app", () => {
	const view = show(openLink);

	const allowed = fireEvent.click(view.getByText("Stats"));

	expect(openLink).toHaveBeenCalledWith("/dashboard/stats");
	expect(allowed).toBe(false);
});

test("a modified click is left to the browser, e.g. a new tab", () => {
	const view = show(openLink);

	const allowed = fireEvent.click(view.getByText("Stats"), { ctrlKey: true });

	expect(openLink).not.toHaveBeenCalled();
	expect(allowed).toBe(true);
});

test("a host that does not open links leaves them to the browser", () => {
	const view = show();

	expect(fireEvent.click(view.getByText("Stats"))).toBe(true);
});
