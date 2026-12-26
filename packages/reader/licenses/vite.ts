import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** Of whoever says the same: many packages share the words of their license. */
export interface License {
	pieces: { name: string; version?: string; url: string }[];
	license: string;
	/** Empty when nobody knows it: `texts` is missing something. */
	text: string;
}

interface Options {
	/** The web itself, and where the files with its license are. */
	own: { name: string; license: string; url: string; files: string[] };
	/** Packages that leave no trace in the build, such as those of the styles. */
	also?: string[];
}

const TEXTS = join(import.meta.dirname, "texts");

/** What is inside a package, or of the reader itself, and has another owner. */
export const CARRIED = [
	{
		name: "NVIDIA NeMo stt_es_quartznet15x5",
		by: "honomiya",
		license: "CC-BY-4.0",
		url: "https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/stt_es_quartznet15x5",
		files: ["models/es.txt", "models/CC-BY-4.0.txt"],
	},
	{
		name: "NVIDIA NeMo stt_en_quartznet15x5",
		by: "honomiya",
		license: "CC-BY-4.0",
		url: "https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/stt_en_quartznet15x5",
		files: ["models/en.txt", "models/CC-BY-4.0.txt"],
	},
	{
		name: "kinouchi/japanese-quartznet-large",
		by: "honomiya",
		license: "Apache-2.0",
		url: "https://huggingface.co/kinouchi/japanese-quartznet-large",
		files: ["models/ja.txt", "models/Apache-2.0.txt"],
	},
	{
		name: "Emscripten",
		by: "7z-wasm",
		license: "MIT OR NCSA",
		url: "https://github.com/emscripten-core/emscripten",
		files: ["wasm/emscripten.txt"],
	},
	{
		name: "musl",
		by: "7z-wasm",
		license: "MIT",
		url: "https://musl.libc.org",
		files: ["wasm/musl.txt"],
	},
	{
		name: "Paraglide JS",
		license: "MIT",
		url: "https://github.com/opral/paraglide-js",
		files: ["paraglide/LICENSE.txt"],
	},
];

/** The ones that only say where to look. */
const NAMES: Record<string, string> = {
	"7z-wasm": "LGPL-2.1-or-later, unRAR",
};

/** Leaves `licenses.json` in the build, with all that the web is made of. */
export function licenses({ own, also = [] }: Options) {
	const folders = new Set<string>();
	let root = "";
	const collect = (bundle: Bundle) => {
		for (const file of Object.values(bundle))
			for (const id of file.moduleIds ?? file.originalFileNames ?? []) {
				if (id.startsWith("\0") || !id.includes("node_modules/")) continue;
				const [path = ""] = resolve(root, id).split("?");
				folders.add(folderOf(path));
			}
	};
	return {
		name: "licenses",
		apply: "build" as const,
		// The workers are built apart, and before the rest is written.
		config: () => ({
			worker: {
				plugins: () => [
					{
						name: "licenses-of-workers",
						generateBundle: (_: unknown, bundle: Bundle) => collect(bundle),
					},
				],
			},
		}),
		configResolved(config: { root: string }) {
			root = config.root;
		},
		generateBundle(
			this: { emitFile: (file: EmittedFile) => unknown },
			_: unknown,
			bundle: Bundle,
		) {
			collect(bundle);
			for (const name of also) folders.add(installed(name, root));
			const packages = [...folders].map(readPackage).sort(byName);
			const carried = CARRIED.filter(
				({ by }) => !by || packages.some(({ name }) => name === by),
			);
			this.emitFile({
				type: "asset",
				fileName: "licenses.json",
				source: JSON.stringify(
					together([
						{ ...own, text: read(own.files) },
						...carried.map(({ files, ...piece }) => ({
							...piece,
							text: read(files.map((it) => join(TEXTS, it))),
						})),
						...packages,
					]),
				),
			});
		},
	};
}

type Bundle = Record<
	string,
	{ moduleIds?: string[]; originalFileNames?: string[] }
>;
interface EmittedFile {
	type: "asset";
	fileName: string;
	source: string;
}
interface Piece {
	name: string;
	version?: string;
	license: string;
	url: string;
	text: string;
}

const byName = (one: Piece, other: Piece) => one.name.localeCompare(other.name);

/** The folder of the package a file is from. */
function folderOf(file: string, path = file): string {
	const folder = dirname(path);
	if (folder === path) throw new Error(`${file} is of no package`);
	const about = join(folder, "package.json");
	// Some have others inside, which only say how to read their files.
	if (existsSync(about) && JSON.parse(readFileSync(about, "utf8")).version)
		return folder;
	return folderOf(file, folder);
}

function installed(name: string, from: string): string {
	const folder = join(from, "node_modules", name);
	if (existsSync(folder)) return folder;
	if (dirname(from) === from) throw new Error(`${name} is not installed`);
	return installed(name, dirname(from));
}

function readPackage(folder: string): Piece {
	const about = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
	const { name, version, license = "", repository, homepage } = about;
	const textsIn = (folder: string, wanted: RegExp) =>
		existsSync(folder)
			? readdirSync(folder)
					.filter((file) => wanted.test(file))
					.sort()
					.map((file) => join(folder, file))
			: [];
	return {
		name,
		version,
		license: NAMES[name] ?? license,
		url:
			addressOf(repository?.url ?? repository) ??
			homepage ??
			`https://www.npmjs.com/package/${name}`,
		text: read([
			...textsIn(folder, /^(un\w+)?(licen[cs]e|copying|notice)/i),
			...textsIn(join(TEXTS, name), /\.txt$/),
		]),
	};
}

/** The page of the code, from any of the ways npm lets it be written. */
export function addressOf(repository: string | undefined) {
	if (!repository) return undefined;
	const short = repository.match(/^(?:github:)?([\w.-]+\/[\w.-]+)$/)?.[1];
	if (short) return `https://github.com/${short}`;
	return repository
		.replace(/^git\+/, "")
		.replace(/^(git|ssh|http):\/\/(git@)?/, "https://")
		.replace(/\.git$/, "");
}

const read = (files: string[]) =>
	files.map((file) => readFileSync(file, "utf8").trim()).join(RULE);
const RULE = `\n\n${"─".repeat(20)}\n\n`;

/** One of each text, with all of those it is of. */
function together(all: Piece[]): License[] {
	const found = new Map<string, License>();
	for (const { name, version, url, license, text } of all) {
		const piece = { name, version, url };
		const same = found.get(text || name);
		if (!same) {
			found.set(text || name, { pieces: [piece], license, text });
			continue;
		}
		same.pieces.push(piece);
		same.license ||= license;
	}
	return [...found.values()];
}
