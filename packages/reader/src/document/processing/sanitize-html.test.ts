import "@nanahoshi/test-utils/setup-dom";
import { expect, test } from "bun:test";
import {
	sanitizeBookHtmlToFragment,
	sanitizeStoredBookHtml,
} from "./sanitize-html";

/** The same twice: as it is kept, and as it goes to the page. */
function clean(html: string): string {
	const kept = document.createElement("div");
	kept.innerHTML = html;
	sanitizeStoredBookHtml(kept);
	const shown = document.createElement("div");
	shown.append(sanitizeBookHtmlToFragment(html.replaceAll("nanahoshi:", "#")));
	expect(shown.innerHTML).toBe(kept.innerHTML.replaceAll("nanahoshi:", "#"));
	return kept.innerHTML;
}

const OUT = "https://outside.test/a";

test("a book loads nothing from outside", () => {
	for (const html of [
		`<img src="${OUT}">`,
		`<img srcset="${OUT} 2x">`,
		`<img srcset="data:, 1x, ${OUT} 2x">`,
		`<picture><source srcset="${OUT}"></picture>`,
		`<input type="image" src="${OUT}">`,
		`<table background="${OUT}"></table>`,
		`<video src="${OUT}" poster="${OUT}"><track src="${OUT}"></video>`,
		`<audio src="${OUT}"><source src="${OUT}"></audio>`,
		`<svg><image href="${OUT}"></image></svg>`,
		`<svg><image xlink:href="${OUT}"></image></svg>`,
		`<svg><path fill="url(${OUT}#a)" stroke="url(${OUT}#a)" filter="url(${OUT}#a)" mask="url(${OUT}#a)" clip-path="url(${OUT}#a)" marker-end="url(${OUT}#a)"></path></svg>`,
		`<svg><textPath href="${OUT}#a"></textPath></svg>`,
		`<math href="${OUT}"></math>`,
		`<p style="background:url(${OUT})"></p>`,
		`<p style="--a:'${OUT}';background:image-set(var(--a) 1x)"></p>`,
		`<iframe src="${OUT}"></iframe>`,
		`<object data="${OUT}"></object>`,
		`<link rel="stylesheet" href="${OUT}">`,
		`<a ping="${OUT}"></a>`,
	]) {
		const result = clean(html);
		// Without quotes: by itself, a name in a variable loads nothing.
		expect([html, result.replace(/'[^']*'/, "")]).not.toEqual([
			html,
			expect.stringContaining("outside.test"),
		]);
	}
});

test("nor sends what somebody types", () => {
	expect(
		clean(
			`<form action="${OUT}"><p>Name <input name="a"></p><button formaction="${OUT}">Go</button></form>`,
		),
	).toBe('<p>Name <input name="a"></p><button>Go</button>');
});

test("nor runs anything", () => {
	expect(
		clean(
			'<p onclick="a()">雨</p><script>a()</script><a href="javascript:a()">傘</a><img src="#" onerror="a()">',
		),
	).toBe('<p>雨</p><a>傘</a><img src="#">');
});

test("what it brings stays, with its links to other places", () => {
	const html =
		`<p epub:type="note" style="color:red;background:url(nanahoshi:a.png)"><ruby>駅<rt>えき</rt></ruby> <a href="${OUT}">a</a> <a href="#b">b</a></p>` +
		`<map><area href="${OUT}"></map><img src="nanahoshi:a.png" alt="url(${OUT})">` +
		'<svg viewBox="0 0 1 1"><defs><linearGradient id="g"></linearGradient></defs><path fill="url(#g)"></path><image xlink:href="nanahoshi:b.png"></image></svg>';
	expect(clean(html)).toBe(html);
});

test("only what loads leaves a style", () => {
	expect(
		clean(
			`<p style='color: red; background: url("${OUT}") /* ; */; Top: 0; content: "/*" url(${OUT}) "*/"'></p>`,
		),
	).toBe('<p style="color:red;top:0"></p>');
});

test("a style among the text is off, and its letters still count", () => {
	expect(
		clean(
			'<p>雨</p><style>header{top:0}</style><svg><style type="text/css">.a{top:0}</style></svg>',
		),
	).toBe(
		'<p>雨</p><style type="off">header{top:0}</style><svg><style type="off">.a{top:0}</style></svg>',
	);
});
