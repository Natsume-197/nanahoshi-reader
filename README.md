# Reader

A book reader for the web: EPUB, MOBI, AZW3, FB2, PDF and comics (CBZ, CBR, CB7).
It works on its own, and inside an app such as Nanahoshi or Nadeshiko.

## Try it

It needs [Bun](https://bun.sh) 1.4 or later.

```bash
bun install
bun run dev      # http://localhost:3200
```

Drop a book on the page. The file never leaves the device.

## Put it in an app

```tsx
import { Reader, type ReaderHost } from "@reader/reader";
import { sessions } from "@reader/reader/modules/sessions";

const host: ReaderHost = {
	openFile: async (book) => ({
		filename: "book.epub",
		url: `/books/${book.id}`,
	}),
};
const modules = [sessions({ source })];

<Reader
	host={host}
	book={{ id: "42", title: "夜の駅" }}
	modules={modules}
	onExit={() => history.back()}
/>;
```

- **`host`** is what the reader asks of the app. Only `openFile` is required;
  keeping positions or settings on a server, colours and language are optional.
- **`modules`** are the extras, each one from its own import: sessions, statistics,
  Read & Listen, or one written by the app. The ones not imported are never
  downloaded.

Styles: after Tailwind and the design tokens, import `@reader/reader/styles.css`.
`apps/web/src/styles.css` is a complete example.

## Write a module

A module fills the places it needs and leaves the rest: a button in the bar, a
layer over the text, a tap on a word, reading progress… `ReaderModuleParts` in
[`reader-module.ts`](packages/reader/src/reader-module.ts) lists them all.
[`words.tsx`](apps/web/e2e/pages/words.tsx) is a small dictionary: it colours the
words somebody knows and answers when one is tapped.

## Where things are

| Folder | What it is |
| --- | --- |
| `apps/web` | The reader's own web |
| `apps/web/e2e` | Browser tests, and pages that use the reader as an app would |
| `packages/reader` | The reader; its extras are in `src/modules` |
| `packages/parser` | Opens each book format |
| `packages/sessions` | Reading sessions: data and sums, without any screen |
| `packages/ui` | Buttons, panels and design tokens |

## Check a change

```bash
bun run validate       # types, style and unit tests
bun run test:browser   # uses the reader in a real Chrome
```
