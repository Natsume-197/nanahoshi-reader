/** The web's own words; those of the library and the reader come with them. */
const en = {
	library: "Library",
	statistics: "Statistics",
	audioMissing: "Its audiobook could not be opened. You can still read.",
	installTitle: "Install it as an app",
	installHint: "It opens on its own, also without a connection.",
	installApple:
		"Tap Share and then “Add to Home Screen”, better before adding books: Safari deletes them after 7 days without a visit, and the installed app does not see those of Safari.",
	install: "Install",
	notNow: "Not now",
	sourceCode: "Source code",
	licenses: "Licenses",
	freeSoftware:
		"Nanahoshi Reader is free software: you can use it, study it, change it and share it under the GNU Affero General Public License, version 3. It comes without any warranty.",
	carries:
		"It is built on the work of others. These are the terms of each part:",
	licensesMissing: "The list could not be loaded. Try again with a connection.",
};

const es: typeof en = {
	library: "Biblioteca",
	statistics: "Estadísticas",
	audioMissing: "No se ha podido abrir su audiolibro. Puedes leer igualmente.",
	installTitle: "Instálalo como una app",
	installHint: "Se abre aparte, también sin conexión.",
	installApple:
		"Toca Compartir y luego «Añadir a pantalla de inicio», mejor antes de añadir libros: Safari los borra si pasas 7 días sin entrar, y la app instalada no ve los de Safari.",
	install: "Instalar",
	notNow: "Ahora no",
	sourceCode: "Código fuente",
	licenses: "Licencias",
	freeSoftware:
		"Nanahoshi Reader es software libre: puedes usarlo, estudiarlo, cambiarlo y compartirlo según la Licencia Pública General Affero de GNU, versión 3. Se ofrece sin ninguna garantía.",
	carries:
		"Está hecho con el trabajo de otras personas. Estas son las condiciones de cada parte:",
	licensesMissing:
		"No se ha podido cargar la lista. Inténtalo de nuevo con conexión.",
};

const ja: typeof en = {
	library: "ライブラリ",
	statistics: "統計",
	audioMissing: "オーディオブックを開けませんでした。本はそのまま読めます。",
	installTitle: "アプリとしてインストール",
	installHint: "単独のアプリとして開き、オフラインでも使えます。",
	installApple:
		"共有ボタンから「ホーム画面に追加」を選んでください。本を追加する前がおすすめです。Safariでは7日間開かないと本が削除され、インストールしたアプリからSafariの本は見えません。",
	install: "インストール",
	notNow: "今はしない",
	sourceCode: "ソースコード",
	licenses: "ライセンス",
	freeSoftware:
		"Nanahoshi Readerは自由ソフトウェアです。GNU Affero General Public License バージョン3のもとで、自由に使用、研究、改変、共有できます。いかなる保証もありません。",
	carries:
		"このアプリは多くの人の成果をもとに作られています。それぞれのライセンスは次のとおりです。",
	licensesMissing:
		"一覧を読み込めませんでした。接続を確認して、もう一度お試しください。",
};

const languages = { en, es, ja };

export let language = pickLanguage(navigator.language);
export let text = languages[language];

/** In the language of the page around, when it is not that of the browser. */
export function speak(tag: string) {
	language = pickLanguage(tag);
	text = languages[language];
}

/** "es-MX" reads Spanish; any language we do not speak, English. */
export function pickLanguage(tag: string): keyof typeof languages {
	const code = tag.toLowerCase().split("-")[0] as keyof typeof languages;
	return code in languages ? code : "en";
}
