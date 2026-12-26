import { join } from "node:path";
import type { License } from "@nanahoshi/reader/licenses";
import { assert } from "../kit";

/** From each corner of the build: its code, a worker, its fonts and styles. */
const SOME = [
	"Nanahoshi Reader",
	"react",
	"mediabunny",
	"onnxruntime-web",
	"@embedpdf/pdfium",
	"7z-wasm",
	"@fontsource/noto-serif-jp",
	"@fontsource-variable/geist",
	"tailwindcss",
	"NVIDIA NeMo stt_es_quartznet15x5",
];

/** Whoever made a part of the web is named in it, with their conditions. */
export async function allCredited(web: string) {
	const licenses: License[] = await Bun.file(join(web, "licenses.json")).json();
	const names = licenses.flatMap(({ pieces }) => pieces.map((it) => it.name));
	for (const name of SOME) assert(names.includes(name), `${name} is not named`);
	const silent = licenses.filter(({ text }) => !text);
	assert(
		!silent.length,
		`No license text for ${silent.map(({ pieces }) => pieces[0]?.name)}: see packages/reader/licenses/README.md`,
	);
}
