const en = {
	title: "Open a book",
	hint: "Drop an EPUB, a PDF or a comic here. The file never leaves this device.",
	choose: "Choose a file",
	drop: "Drop it to open it",
	continueReading: "Continue reading",
	unsupported: (name: string, formats: string) =>
		`“${name}” cannot be opened. It has to be ${formats}.`,
	unreadable: (name: string) =>
		`“${name}” could not be read. Check that the file is still there.`,
	dismiss: "Close",
};

const es: typeof en = {
	title: "Abre un libro",
	hint: "Suelta aquí un EPUB, un PDF o un cómic. El archivo no sale de este dispositivo.",
	choose: "Elegir un archivo",
	drop: "Suéltalo para abrirlo",
	continueReading: "Seguir leyendo",
	unsupported: (name, formats) =>
		`«${name}» no se puede abrir. Tiene que ser ${formats}.`,
	unreadable: (name) =>
		`No se ha podido leer «${name}». Comprueba que el archivo siga en su sitio.`,
	dismiss: "Cerrar",
};

const ja: typeof en = {
	title: "本を開く",
	hint: "EPUB、PDF、コミックをここにドロップしてください。ファイルはこの端末から外に送信されません。",
	choose: "ファイルを選ぶ",
	drop: "ドロップして開く",
	continueReading: "続きを読む",
	unsupported: (name, formats) =>
		`「${name}」は開けません。対応形式は${formats}です。`,
	unreadable: (name) =>
		`「${name}」を読み込めませんでした。ファイルがまだあるか確認してください。`,
	dismiss: "閉じる",
};

const languages = { en, es, ja };

export const language = pickLanguage(navigator.language);
export const text = languages[language];

/** "es-MX" reads Spanish; any language we do not speak, English. */
export function pickLanguage(tag: string): keyof typeof languages {
	const code = tag.toLowerCase().split("-")[0] as keyof typeof languages;
	return code in languages ? code : "en";
}

/** "EPUB, PDF or CBZ", said as each language does. */
export const anyOf = (names: string[]) =>
	new Intl.ListFormat(language, { type: "disjunction" }).format(names);
