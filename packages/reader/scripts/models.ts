/**
 * Downloads what makes the text of a book follow its audio into the web, which
 * has to serve it itself: GitHub does not let other pages read its releases.
 *
 *   bun run models        every language
 *   bun run models ja es  only these
 */
import { existsSync, mkdirSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { defaultCtcModelForLanguage } from "honomiya/engine";

const folder = resolve(import.meta.dirname, "../../../apps/web/public/models");
const languages = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
for (const language of languages.length ? languages : ["ja", "es", "en"]) {
	const model = defaultCtcModelForLanguage(language);
	if (!model) throw new Error(`There is no model for ${language}`);
	for (const file of Object.values(model.files)) {
		if (!file) continue;
		const path = join(folder, `${model.id}.${file.name}`);
		if (existsSync(path)) continue;
		console.log(
			`${model.id}.${file.name}, ${(file.bytes / 1e6).toFixed(1)} MB`,
		);
		const response = await fetch(file.url);
		if (!response.ok) throw new Error(`${file.url}: ${response.status}`);
		const bytes = await response.arrayBuffer();
		const digest = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
		if (digest !== file.sha256) throw new Error(`${file.url} is not the same`);
		// Half a file must not look like a whole one.
		await Bun.write(`${path}.part`, bytes);
		renameSync(`${path}.part`, path);
	}
}
