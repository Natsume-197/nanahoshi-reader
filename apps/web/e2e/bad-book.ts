import { epubBook, png } from "@nanahoshi/test-utils/books";
import { bookFile } from "./kit";

/**
 * All that a bad book would try: to run its own code, to send what somebody
 * types, to tell `out` that it was opened, and to change the page around it.
 * What has to be pressed first is a `.trap`.
 */
export function badText(out: string) {
	const run = (name: string) =>
		`(top.ran=top.ran||[]).push('${name}');fetch('${out}/ran/${name}')`;
	return `
<script>${run("script")}</script>
<script src="${out}/script"></script>
<x:script xmlns:x="http://www.w3.org/1999/xhtml">${run("named-script")}</x:script>
<img src="nothing.png" onerror="${run("onerror")}"/>
<svg xmlns="http://www.w3.org/2000/svg" onload="${run("svg-onload")}" width="9" height="9"><script>${run("svg-script")}</script></svg>
<iframe srcdoc="&lt;script&gt;${run("srcdoc")}&lt;/script&gt;"></iframe>
<iframe src="javascript:parent.eval(&quot;${run("iframe")}&quot;)"></iframe>
<iframe src="${out}/iframe"></iframe>
<object data="${out}/object"></object><embed src="${out}/embed"/>
<details open="open" ontoggle="${run("toggle")}"><summary>s</summary>x</details>
<input autofocus="autofocus" onfocus="${run("focus")}"/>
<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=&quot;${run("mutation")}&quot;&gt;"/></mglyph></table></mtext></math>
<meta http-equiv="refresh" content="0;url=${out}/refresh"/>
<base href="${out}/base/"/>
<link rel="stylesheet" href="${out}/link"/>
<style>@import url("${out}/import"); * { --around: 1 } .drawn { fill: rgb(1, 2, 3) }</style>
<p style="background:url('${out}/inline')">x</p>
<p style="background:\\75rl('${out}/escaped')">x</p>
<p style="--a:'${out}/variable';background:image-set(var(--a) 1x)">x</p>
<img src="${out}/picture"/><img srcset="${out}/srcset 1x"/><img srcset="data:, 9x, ${out}/srcset-2 1x"/>
<picture><source srcset="${out}/source"/><img src="images/own.png" class="own"/></picture>
<input type="image" src="${out}/button"/><table background="${out}/table"><tr><td>x</td></tr></table>
<video src="${out}/video" poster="${out}/poster" autoplay="autoplay"></video><audio src="${out}/audio" autoplay="autoplay"></audio>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="90" height="30"><image xlink:href="${out}/svg-image" width="9" height="9"/><use href="${out}/use#a"/><rect fill="url(${out}/fill#a)" filter="url(${out}/filter#a)" width="9" height="9"/><rect class="drawn" x="9" width="9" height="9"/>
<a xlink:href="javascript:${run("svg-link")}"><text class="trap" y="20">svg link</text></a></svg>
<p><a class="trap" href="javascript:${run("link")}">link</a> <a class="trap" href="java&#9;script:${run("tab-link")}">tab link</a> <a class="trap" href="${out}/left">other place</a></p>
<p><img src="images/own.png" usemap="#map" class="trap"/><map name="map"><area shape="default" href="${out}/area"/></map></p>
<form action="${out}/form"><input name="password" value="secret"/><button class="trap">Sign in</button></form>
<form><button class="trap" formaction="javascript:${run("form")}">Go on</button></form>`;
}

export function badBook(out: string) {
	const run = "(top.ran=top.ran||[]).push(1)";
	return bookFile(
		"bad.epub",
		epubBook({
			title: `&lt;img src=x onerror="${run}"&gt;`,
			chapters: [
				{
					title: "第1章",
					body: `<p>雨が静かに降っていた。</p>${badText(out)}`,
				},
			],
			images: { "own.png": png(60, 40, [90, 90, 160]) },
			style: `@import url("${out}/sheet-import");
@font-face { font-family: x; src: url("${out}/font") }
h1 { font-family: x }
p { background-image: url("${out}/sheet") }
p { cursor: u\\72l("${out}/sheet-escaped"), auto }
p { content: "\r} * { --around: 1 } " }
p { background: url(data:a(b)} * { --around: 1 } q { left: 0) }
p { color: a//**/*; } q { content: "*/ } * { --around: 1 } " }
+ *, ~ * { --around: 1 }
p { color: rgb(1, 2, 3) }`,
		}),
	);
}
