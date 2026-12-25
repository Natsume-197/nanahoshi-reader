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
};

const languages = { en, es, ja };

export const language = pickLanguage(navigator.language);
export const text = languages[language];

/** "es-MX" reads Spanish; any language we do not speak, English. */
export function pickLanguage(tag: string): keyof typeof languages {
	const code = tag.toLowerCase().split("-")[0] as keyof typeof languages;
	return code in languages ? code : "en";
}
