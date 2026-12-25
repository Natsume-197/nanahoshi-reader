import { expect, test } from "bun:test";
import { uiLabels } from "@nanahoshi/ui/lib/labels";
import { m } from "../i18n/paraglide/messages";
import { bindFakeReaderHost } from "./fake-reader-host";
import { bindReaderLocale } from "./reader-host";

test("speaks the closest language to the host's", () => {
	const spoken = (locale: string) => {
		bindFakeReaderHost({ locale: () => locale });
		return m["common.close"]();
	};
	expect(spoken("es-MX")).toBe(m["common.close"]({}, { locale: "es" }));
	expect(spoken("ja-JP")).toBe(m["common.close"]({}, { locale: "ja" }));
	expect(spoken("EN")).toBe(m["common.close"]({}, { locale: "en" }));
	expect(spoken("fr")).toBe(m["common.close"]({}, { locale: "en" }));
});

test("the shared components speak it too", () => {
	bindReaderLocale(() => "es");
	expect(uiLabels().close()).toBe(m["common.close"]({}, { locale: "es" }));
});
