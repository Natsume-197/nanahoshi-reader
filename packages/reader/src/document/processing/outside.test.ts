import { expect, test } from "bun:test";
import { isOutside, loadsOutside } from "./outside";

test("what came inside the book is not outside", () => {
	for (const address of [
		"nanahoshi:epub/resource-0.png",
		"blob:http://localhost/1",
		"data:image/gif;nanahoshi:a;base64,R0",
		"#drawing",
	]) {
		expect(isOutside(address)).toBe(false);
		expect(loadsOutside(`url(${address}) center`)).toBe(false);
		expect(loadsOutside(`url( "${address}" )`)).toBe(false);
	}
});

test("everything else is, also a file of the app itself", () => {
	for (const address of [
		"https://outside.test/a.png",
		"//outside.test/a.png",
		"/api/delete",
		"images/a.png",
		" blob:x",
		"",
	]) {
		expect(isOutside(address)).toBe(true);
		expect(loadsOutside(`no-repeat URL( '${address}' )`)).toBe(true);
	}
});

test("no other way of writing it gets through", () => {
	for (const value of [
		"\\75rl(https://outside.test/a)",
		"\\000075 rl(https://outside.test/a)",
		"u\\72 l(//outside.test/a)",
		'url("\\68ttps://outside.test/a")',
		// The quotes are part of the address: it would be a file of the app.
		"url(\\22 data:/../../api/delete\\22 )",
		// Not a space for CSS, so this one is a file of the app too.
		"url(\u00a0data:/../../api/delete)",
		"url(\ufeffblob:x)",
		'image-set("https://outside.test/a" 1x)',
		"-webkit-image-set(var(--a) 1x)",
		"src(var(--a))",
		'image("a.png")',
		"cross-fade(url(blob:a), url(//outside.test/a), 50%)",
		'"/*" url(//outside.test/a) "*/"',
		"'url(blob:a\n;--a:url(//outside.test/a)",
		"url(blob:url(//outside.test/a)",
		"\\ffffff url(//outside.test/a)",
	])
		expect([value, loadsOutside(value)]).toEqual([value, true]);
});

test("a value that loads nothing is left alone", () => {
	for (const value of [
		"red",
		'"\\201C"',
		"linear-gradient(#fff, rgb(0 0 0 / 50%))",
		"var(--image)",
	])
		expect([value, loadsOutside(value)]).toEqual([value, false]);
});
