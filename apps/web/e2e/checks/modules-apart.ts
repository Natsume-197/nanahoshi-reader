import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { assert } from "../kit";

/** Names each module writes in the browser, which no minifier can change. */
const MARKS = {
	sessions: "nanahoshi-reading-lifecycle:",
	"read-listen": "read-listen-active-sentence",
};

/** The web turns no module on, so none of their code may travel with it. */
export async function modulesApart(web: string, pages: string) {
	const [without, withThem] = await Promise.all([code(web), code(pages)]);
	for (const [module, mark] of Object.entries(MARKS)) {
		assert(withThem.includes(mark), `"${mark}" no longer names ${module}`);
		assert(!without.includes(mark), `${module} is downloaded while it is off`);
	}
}

async function code(folder: string) {
	const assets = join(folder, "assets");
	const files = (await readdir(assets)).filter((name) => name.endsWith(".js"));
	const texts = await Promise.all(
		files.map((name) => Bun.file(join(assets, name)).text()),
	);
	return texts.join("\n");
}
