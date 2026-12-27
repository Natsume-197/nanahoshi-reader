import { join } from "node:path";
import type { License } from "@nanahoshi/reader/licenses";
import { assert } from "../kit";

/** From each corner of the build: its code, a worker, its fonts and styles. */
const SOME = [
	"Nanahoshi Reader",
	"react",
	"music-metadata",
	"@embedpdf/pdfium",
	"7z-wasm",
	"@fontsource/noto-serif-jp",
	"@fontsource-variable/geist",
	"tailwindcss",
];
/** What makes a text follow its audio, which only its own web has. */
const TO_SYNC = [
	"mediabunny",
	"onnxruntime-web",
	"NVIDIA NeMo stt_es_quartznet15x5",
];

/** Whoever made a part of the web is named in it, with their conditions. */
export const allCredited = (web: string) =>
	assertCredited(web, [...SOME, ...TO_SYNC]);
/** And of the piece that goes in the page of somebody else. */
export const allCreditedInside = (app: string) => assertCredited(app, SOME);

async function assertCredited(web: string, some: string[]) {
	const licenses: License[] = await Bun.file(join(web, "licenses.json")).json();
	const names = licenses.flatMap(({ pieces }) => pieces.map((it) => it.name));
	for (const name of some) assert(names.includes(name), `${name} is not named`);
	const silent = licenses.filter(({ text }) => !text);
	assert(
		!silent.length,
		`No license text for ${silent.map(({ pieces }) => pieces[0]?.name)}: see packages/reader/licenses/README.md`,
	);
}
