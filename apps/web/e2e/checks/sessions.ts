import assert from "node:assert/strict";
import type { SessionUpload } from "@nanahoshi/sessions/model";
import type { Page } from "playwright-core";
import { type Check, eventually, type Kit } from "../kit";
import type {} from "../pages/sessions";

/** The clock in the bar and the diary of a book, as `pages/sessions.tsx` sets them. */
const OUTBOX = "nanahoshi:reading-outbox:preview:";
type StoredSession = SessionUpload & { acknowledgedRevision?: number };

const button = (page: Page, name: string) =>
	page.getByRole("button", { name, exact: true });
const clockButton = (page: Page) => button(page, "Sesión de lectura");

const stored = (page: Page): Promise<StoredSession[]> =>
	page.evaluate(
		(prefix) =>
			Object.keys(localStorage)
				.filter((key) => key.startsWith(prefix))
				.map((key) => JSON.parse(localStorage.getItem(key) ?? "null")),
		OUTBOX,
	);

/** Until the server has everything this device had recorded. */
const uploaded = (page: Page) =>
	page.waitForFunction((prefix) => {
		const rows = Object.keys(localStorage)
			.filter((key) => key.startsWith(prefix))
			.map((key) => JSON.parse(localStorage.getItem(key) ?? "null"));
		return (
			rows.length > 0 &&
			rows.every(
				(row) =>
					row.acknowledgedRevision === row.revision &&
					row.segments.length === 0,
			)
		);
	}, OUTBOX);

async function openPanel(page: Page) {
	const panel = page.getByRole("region", { name: "Esta sesión" });
	if (!(await panel.isVisible())) await clockButton(page).click();
	await panel.waitFor();
	return panel;
}

/** What the clock of the panel says, in seconds. */
async function seconds(page: Page) {
	await page.waitForTimeout(50);
	const panel = await openPanel(page);
	const text = await panel.locator('p[aria-live="off"]').innerText();
	assert.match(text.trim(), /^(\d+:)?\d+:\d{2}$/, "The clock is not a clock");
	return text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

async function characters(page: Page) {
	const panel = await openPanel(page);
	const text = await panel
		.locator("dt", { hasText: "Caracteres" })
		.locator("xpath=following-sibling::dd[1]")
		.innerText();
	return Number(text.replace(/\D/g, ""));
}

async function open(page: Page, url: string) {
	await page.goto(url);
	await button(page, "Añadir sesión").waitFor();
}

async function start(page: Page) {
	await openPanel(page);
	await button(page, "Iniciar sesión").click();
	await button(page, "Pausar").waitFor();
}

/** From here on time only passes when the check says so. */
async function stopTime(page: Page) {
	await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
}

const setVisibility = (page: Page, state: "hidden" | "visible") =>
	page.evaluate((state) => {
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: state,
		});
		document.dispatchEvent(new Event("visibilitychange"));
	}, state);

const check = (
	name: string,
	run: (page: Page, url: string, kit: Kit) => Promise<void>,
): Check => ({
	name: `sessions: ${name}`,
	device: {
		viewport: { width: 1440, height: 1100 },
		locale: "es",
		timezoneId: "America/Bogota",
		reducedMotion: "reduce",
	},
	run: (kit) => run(kit.page, `${kit.pages}/sessions.html`, kit),
});

export const sessions: Check[] = [
	check("an empty diary offers to add a session", async (page, url) => {
		await page.goto(`${url}?history=empty`);
		await button(page, "Añadir sesión").click();
		await page.getByRole("dialog").waitFor();
		await page.getByLabel("Minutos de lectura", { exact: true }).waitFor();
	}),

	check("a day of the chart opens in the diary", async (page, url, kit) => {
		await open(page, url);
		const diary = page.locator("[data-reading-diary]");
		const chart = page.locator("[data-reading-chart]");
		await button(page, "Ver más días").click();
		assert.equal(await diary.locator("button[aria-expanded]").count(), 17);
		await button(page, "Tiempo").click();
		await kit.picture("sessions-diary");
		const days = chart.locator("button[aria-pressed]:enabled");
		await days.last().click();
		assert.equal(await days.last().getAttribute("aria-pressed"), "true");
		await diary.locator("button[aria-expanded=true]").waitFor();
		assert.equal(await diary.locator("[data-reading-session]").count(), 1);
		await button(page, "Corregir sesión").first().click();
		await page.getByRole("dialog", { name: "Corregir sesión" }).waitFor();
		await page.keyboard.press("Escape");
		await page.getByRole("dialog").waitFor({ state: "hidden" });
	}),

	check("the clock counts, pauses and works offline", async (page, url) => {
		await page.clock.install();
		await open(page, url);
		await start(page);
		await stopTime(page);
		await page.clock.runFor(2000);
		const first = await seconds(page);
		for (let tick = 1; tick <= 3; tick++) {
			await page.clock.runFor(1000);
			assert.equal(await seconds(page), first + tick, "It skipped a second");
		}

		const moveTo = async (position: number) => {
			await page.evaluate((position) => {
				window.readingTestPosition = position;
			}, position);
			await page.clock.runFor(1000);
		};
		await moveTo(0.702);
		assert.equal(await characters(page), 200);
		await moveTo(0.9);
		assert.equal(await characters(page), 200, "A jump counted as reading");
		await page.clock.runFor(7000);
		await uploaded(page);
		const segments = await page.evaluate(() =>
			window.readingTestUploads.flatMap((upload) => upload.segments),
		);
		assert(
			segments.some((segment) => segment.seconds > 0),
			"No time was uploaded",
		);
		assert(
			segments.some((segment) => segment.kind === "jump"),
			"The jump was not uploaded as one",
		);

		await button(page, "Pausar").click();
		const paused = await seconds(page);
		await page.clock.runFor(60_000);
		assert.equal(await seconds(page), paused, "It counted while paused");
		await button(page, "Reanudar").click();
		await page.clock.runFor(2000);
		assert.equal(await seconds(page), paused + 2, "It did not go on");
		await uploaded(page);

		await page.context().setOffline(true);
		await page.clock.runFor(12_000);
		assert(
			(await stored(page)).some(
				(row) =>
					row.revision !== row.acknowledgedRevision && row.segments.length > 0,
			),
			"What was read offline was not kept",
		);
		await page.context().setOffline(false);
		await uploaded(page);
		assert.deepEqual(
			(await stored(page)).map((row) => row.state),
			["active"],
		);

		await button(page, "Pausar").click();
		const longPause = await seconds(page);
		await page.clock.fastForward(31 * 60_000);
		await page.keyboard.press("Escape");
		await page
			.getByRole("heading", { name: "El nombre del viento", exact: true })
			.click();
		await page.keyboard.press("ArrowRight");
		await page.clock.runFor(2000);
		assert.equal(await seconds(page), longPause, "Moving undid the pause");
		await button(page, "Reanudar").waitFor();
	}),

	check("finishing and discarding a session", async (page, url) => {
		await page.clock.install();
		await open(page, url);
		await start(page);
		await stopTime(page);
		await page.clock.runFor(12_000);
		await button(page, "Ver historial del libro").click();
		const history = page.getByRole("dialog", {
			name: "Historial de lectura",
			exact: true,
		});
		await history.getByRole("heading", { name: "Diario de lectura" }).waitFor();
		await page.keyboard.press("Escape");
		await page.clock.runFor(500);
		await history.waitFor({ state: "hidden" });

		await openPanel(page);
		await page.getByText("Pausado por ti", { exact: true }).first().waitFor();
		await button(page, "Reanudar").click();
		await page.clock.runFor(3000);
		await button(page, "Terminar sesión").click();
		await page.getByText("Sesión guardada en tu historial.").waitFor();
		const finished = await seconds(page);
		await page.clock.runFor(5000);
		assert.equal(await seconds(page), finished, "It counted once finished");
		await button(page, "Descartar sesión").click();
		await button(page, "Descartar sesión").waitFor({ state: "hidden" });
		await page.clock.runFor(12_000);
		assert.deepEqual(await stored(page), [], "The discarded one came back");
	}),

	check(
		"it fits every screen and works by keyboard",
		async (page, url, kit) => {
			await open(page, url);
			await clockButton(page).focus();
			await page.keyboard.press("Enter");
			await button(page, "Iniciar sesión").focus();
			await page.keyboard.press("Enter");
			await button(page, "Pausar").focus();
			await page.keyboard.press("Space");
			await button(page, "Reanudar").waitFor();
			await page.keyboard.press("Escape");
			// It comes back once the panel has gone, which takes a moment.
			const focusIsBack = (where = "") =>
				eventually(
					() =>
						clockButton(page).evaluate((el) => el === document.activeElement),
					Boolean,
					`Closing it lost the focus${where}`,
					2000,
				);
			await focusIsBack();

			for (const scale of [1, 2]) {
				await page.evaluate((scale) => {
					document.documentElement.style.fontSize = `${scale * 100}%`;
				}, scale);
				for (const width of [320, 375, 768, 1440]) {
					const at = `at ${width} px with text at ${scale * 100} %`;
					await page.setViewportSize({ width, height: 900 });
					if (scale === 1)
						assert(
							await page.evaluate(() => {
								const table = document.querySelector("[data-reading-diary]");
								const frame = table?.parentElement;
								return (
									document.documentElement.scrollWidth <= innerWidth &&
									frame &&
									frame.scrollWidth <= frame.clientWidth
								);
							}),
							`The diary does not fit ${at}`,
						);

					await clockButton(page).focus();
					await page.keyboard.press("Enter");
					await button(page, "Reanudar").waitFor();
					await kit.picture(`sessions-${width}-${scale}`);
					const { left, right } = await button(page, "Reanudar").evaluate(
						(el) => el.getBoundingClientRect().toJSON(),
					);
					assert(left >= 0 && right <= width, `The panel is cut ${at}`);
					assert(
						await page
							.getByRole("dialog")
							.evaluate((panel) => panel.scrollWidth <= panel.clientWidth + 1),
						`The panel hides part of itself ${at}`,
					);
					if (width < 768)
						for (let tab = 0; tab < 8; tab++) {
							await page.keyboard.press("Tab");
							await page.waitForTimeout(50);
							assert(
								await page.evaluate(() =>
									Boolean(document.activeElement?.closest('[role="dialog"]')),
								),
								`The focus left the panel ${at}`,
							);
						}
					await page.keyboard.press("Escape");
					await page.getByRole("dialog").waitFor({ state: "hidden" });
					await focusIsBack(` ${at}`);
				}
			}
		},
	),

	check("the bar has room for every button", async (page, url) => {
		await page.goto(`${url}?toolbar=full`);
		// The ones of the reading point, which only exist over an open book.
		await page.locator("[data-reader-point-actions]").evaluate((toolbar) => {
			for (const label of ["Save point", "Go to point", "Use selection"]) {
				const button = document.createElement("button");
				button.className = "size-10 shrink-0";
				button.setAttribute("aria-label", label);
				toolbar.append(button);
			}
		});
		for (const scale of [1, 2]) {
			await page.evaluate((scale) => {
				document.documentElement.style.fontSize = `${scale * 100}%`;
			}, scale);
			for (const width of [320, 375, 768, 1440]) {
				await page.setViewportSize({ width, height: 900 });
				const boxes: DOMRect[] = await page
					.locator("[data-reader-header] button:visible")
					.evaluateAll((buttons) =>
						buttons.map((button) => button.getBoundingClientRect().toJSON()),
					);
				const at = `at ${width} px with text at ${scale * 100} %`;
				assert(
					boxes.every(({ left, right }) => left >= 0 && right <= width),
					`A button is out of the screen ${at}`,
				);
				for (const [index, a] of boxes.entries())
					for (const b of boxes.slice(index + 1))
						assert(
							Math.min(a.right, b.right) - Math.max(a.left, b.left) <= 1 ||
								Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) <= 1,
							`Two buttons overlap ${at}`,
						);
			}
		}
	}),

	check("another tab ends the session of one that broke", async (page, url) => {
		await open(page, url);
		await start(page);
		await page.waitForFunction(() =>
			window.readingTestUploads.some((row) => row.segments.length > 0),
		);
		await uploaded(page);
		const [active] = await stored(page);
		assert(active);

		const second = await page.context().newPage();
		await open(second, url);
		await openPanel(second);
		assert(
			await button(second, "Iniciar sesión").isDisabled(),
			"Two tabs could record at once",
		);
		// It breaks without a goodbye, unlike closing it.
		const cdp = await page.context().newCDPSession(page);
		const crashed = page.waitForEvent("crash");
		void cdp.send("Page.crash").catch(() => {});
		await crashed;

		await second.waitForFunction(() =>
			window.readingTestUploads.some((row) => row.state === "finished"),
		);
		const finished = (
			await second.evaluate(() => window.readingTestUploads)
		).find((row) => row.id === active.id && row.state === "finished");
		assert(finished, "It ended some other session");
		assert(finished.revision > active.revision);
		assert(
			!(await stored(second)).some((row) => row.id === active.id),
			"The finished session is still waiting",
		);
		await start(second);
	}),

	check(
		"a hidden tab stops counting and can go on later",
		async (page, url) => {
			await open(page, url);
			await start(page);
			await uploaded(page);
			const [active] = await stored(page);
			assert(active);
			const second = await page.context().newPage();
			await open(second, url);
			await openPanel(second);
			assert(await button(second, "Iniciar sesión").isDisabled());

			// Without a window, the browser never hides a tab by itself.
			await setVisibility(page, "hidden");
			await page.waitForFunction(
				(prefix) =>
					Object.keys(localStorage)
						.filter((key) => key.startsWith(prefix))
						.some(
							(key) =>
								JSON.parse(localStorage.getItem(key) ?? "null").state ===
								"paused",
						),
				OUTBOX,
			);
			await start(second);
			const paused = await seconds(page);
			await page.waitForTimeout(2100);
			assert.equal(await seconds(page), paused, "It counted while hidden");
			assert.equal(
				(await stored(second)).find((row) => row.id === active.id)?.state,
				"paused",
				"The other tab ended a session that was only hidden",
			);

			await setVisibility(page, "visible");
			assert(
				await button(page, "Reanudar").isDisabled(),
				"It took over from the tab that is recording",
			);
			await setVisibility(second, "hidden");
			await button(page, "Reanudar").click();
			await button(page, "Pausar").waitFor();
		},
	),
];
