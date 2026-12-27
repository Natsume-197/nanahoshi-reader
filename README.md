# Nanahoshi Reader

A book reader for the web: EPUB, MOBI, AZW3, FB2, PDF and comics (CBZ, CBR, CB7).
It works on its own, without [Nanahoshi](https://github.com/Natsume-197/Nanahoshi),
and also inside an app such as Nanahoshi or Nadeshiko.

## Try it

It needs [Bun](https://bun.sh) 1.4 or later.

```bash
bun install
bun run dev      # http://localhost:3200
```

Drop some books on the page: they stay on a shelf, with the page you are on, and
what you read is counted in the statistics. Drop an audiobook on its book to
listen to it there, and press **Sync** for the text to follow the voice. If you
already synced it with [Honomiya](https://github.com/Natsume-197/Honomiya), add its
`.honomiya.alignment.json` in that same window. Nothing leaves the device. Built and served over https (or on `localhost`)
it can be installed as an app, and it opens without a connection.

Syncing needs the models that understand each language, which the web serves
itself. `bun run models` downloads them into `apps/web/public/models` (330 MB, or
`bun run models ja` for a single language); whoever reads only downloads one, the
first time.

## Put it in any page

The whole web of the reader, with its shelf, its audiobooks and its statistics, can be a part
of another one. It comes already built, so that page may be made with anything.

```bash
npm install nanahoshi-reader-app
```

Serve its folder `app` with the rest of your files, at any address, and tell it where to go:

```html
<div id="reader"></div>
<script type="module">
	import { mount } from "/reader/app.js";

	mount(document.getElementById("reader"), {
		onView({ title, reading }) {
			document.title = title;
			// An open book takes the whole window: hide everything else.
			document.body.classList.toggle("reading", reading);
		},
	});
</script>
```

- **Its styles are only for itself**, and those of the page count for nothing inside, all but
  the ones marked `!important`. To give it your colours, set the variables of
  [`theme.css`](packages/ui/src/styles/theme.css) on `[data-nanahoshi]`, and for the dark ones
  on `[data-nanahoshi="dark"]`. There also go `--app-primary`, a colour for the buttons over a
  book, `--app-font`, and `--app-width`, how wide the shelf may be. Its sizes follow the
  `font-size` of the page (`rem`).
- **The shelf fills the element** when that has a height: make it a column
  (`display: flex; flex-direction: column`) if it grows with the page.
- **`dark`** and **`language`** (`en`, `es` or `ja`) are those of the device, unless you say.
  `mount` gives back `update`, to change them later, and `unmount`.
- **What is open is in the address** of the page, as `?book=…`. If a router looks after it,
  give it a `navigate(search, { replace, state })` that goes there and keeps `state` in
  `history.state`.
- **`dictionary`** is who explains the words: `{ panel, name, icon }`, the options of
  [a dictionary](#with-a-dictionary).
- The books are kept in the browser, for the address of the page: another one has other books.
- **A page with a policy** (`Content-Security-Policy`) has to let it use `'wasm-unsafe-eval'`
  in its scripts, `'unsafe-inline'` in its styles, and `blob:` in images, media, workers and
  frames, with `data:` in images.
- It brings its own `<main>`, and nothing around it may have a `transform` or a `filter`:
  what covers the window would only cover that.

It leaves out what makes a text follow its audiobook, which is heavy, but reads the ones that
[Honomiya](https://github.com/Natsume-197/Honomiya) made. Nor does it open without a connection:
that is up to the page. [`index.ts`](packages/reader/app/index.ts) has all the options, and
[`e2e/somebody`](apps/web/e2e/somebody/index.html) is a page with it.

## Build an app with its parts

```bash
npm install nanahoshi-reader
```

The app needs React 19, Vite and Tailwind 4, and chooses what it takes. This goes in its
stylesheet:

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";
@import "nanahoshi-reader/theme.css"; /* or your own, with the same names */
@import "nanahoshi-reader/styles.css";
```

```tsx
import { Reader, type ReaderHost } from "nanahoshi-reader";
import { sessions } from "nanahoshi-reader/modules/sessions";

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
  the audiobook player, Read & Listen, or one written by the app. The ones not
  imported are never downloaded.

### With a library

`Library`, in `nanahoshi-reader/modules/library`, is the shelf for an app that has
none: it adds files, shows them and opens them. [`app.tsx`](apps/web/src/app.tsx) is
all it takes. The books live in a `LibraryPlace`; `devicePlace()` keeps them in the
browser. Another place only has to list, read, save and remove, and to keep files
next to a book (`extras`) if its books are to have audio. "Save a copy" downloads
all of it in one file; what else should go in there is a `copyParts`.

### With sessions and statistics

`sessions({ source })` counts what is read, and `StatsPage`, in
`nanahoshi-reader/modules/statistics`, shows it. They ask a `source` for everything:

- An app with a server writes its own, with the twelve calls of
  [`ReadingSessionsSource`](packages/sessions/src/source.ts).
- `deviceSessions({ books })`, from `nanahoshi-reader/sessions/device`, keeps them in the
  browser. [`sessions.ts`](apps/web/src/sessions.ts) is all it takes.

### With audiobooks

The player is in `nanahoshi-reader/modules/player`, and asks a `PlayerSource` where
the audio is and where to keep how far it got. There are two ways to have it:

- `player({ source, audiobook, open, onOpenChange })` is a module: it plays under
  the open book. [`listening.tsx`](apps/web/src/listening.tsx) does it with the audio of a library,
  which `openAudiobook(place, book)` gets ready.
- `AudioPlayerProvider` and `PlayerHostProvider`, around a whole app, keep it
  playing from one page to the next.

`readListen({ source, audio: playerAudio(…) })`, from
`nanahoshi-reader/modules/read-listen`, makes the text follow it, and
`listeningSessions({ source })`, given to the player as its `follower`, counts
what is listened to in the statistics.

### With text that follows the audio

`sync({ source, onReadListen })`, from `nanahoshi-reader/modules/sync`, is the
button that makes the text of a book follow its audiobook, for the ones that do
not have it yet. It asks a `SyncSource` to do it:

- `deviceSync({ place })`, from `nanahoshi-reader/modules/sync/device`, listens to
  the audiobook in the browser with the engine of Honomiya, one book at a time.
  It uses the graphics card when it can, goes on where it was if the page is
  closed, and leaves the text next to the book. The app has to serve the models
  at `/models/`, or wherever `modelsUrl` says: they are the files of
  [this release](https://github.com/Natsume-197/Honomiya/releases/tag/models-v1).
- An app with a server writes its own: `start`, `cancel`, `state` and `watch`.

`useShelfSync(source, onReadListen)`, from `nanahoshi-reader/modules/sync/shelf`,
gives a `Library` the same thing on its cards, and offers it when an audiobook is
added. [`app.tsx`](apps/web/src/app.tsx) does both.

### With a dictionary

`words({ panel, name, icon })`, from `nanahoshi-reader/modules/words`, asks a dictionary about
every Japanese word that is tapped. `name` and `icon`, the address of a small square picture,
are for its section of the settings, where whoever reads can turn it off. The `panel` can be
one of two:

- **A page of any web**: `panel` is its address, and the reader shows it over the book. They
  talk with `postMessage`: it says `{ type: "reader:ready" }` to its parent when it is ready.
- **Your own card**, on the page where the reader is: `panel` is a function, called with every
  book. It gets `tell`, to talk to the reader, and gives back `{ hear, remove }`, what listens
  to it and what runs when the book is closed. [`card.ts`](apps/web/e2e/pages/card.ts) is one.

Both say the same things. The dictionary gets every tapped word as
`{ type: "reader:sentence", id, sentence, offset, background }`, the last one being the colour
around it; a card of your own also gets `range(start, end)`, where those letters are on the
page. It may answer `{ type: "reader:word", id, start, end }`, to mark the word in the
book: until then nothing is marked, unless its colours already said which word it is.
`{ type: "reader:close" }` goes both ways: the card was closed, or the word is no longer on
the page.

It can also colour the words of the book, such as the ones somebody does not know:

1. It says `{ type: "reader:colors" }`, and the reader offers it, once, to whoever reads.
2. After a yes it gets the text in pieces, `{ type: "reader:text", id, sentences }`: what is
   on screen first, and then the rest of the book. It answers
   `{ type: "reader:words", id, words }`: for each sentence, the start, the end and a
   number of its own for every word, in a row.
3. It is told which numbers the book has, `{ type: "reader:keys", keys }`, and says how they
   are painted, whenever that changes: `{ type: "reader:marks", marks: [{ color, keys }] }`.
   A colour that also has a `name` and an `id` is explained in the settings, and can be turned
   off there.

If it knows which words somebody knows, they can also take the furigana off those. It says so
with `{ type: "reader:colors", known: true }`, and gives their numbers in `known`, next to the
`marks`. With `readings` next to the `words`, how each one is usually read there, in kana, the
furigana that says something else stays, as in 今日《こんにち》.

When something is missing before it can colour them, such as an account, it says
`{ type: "reader:colors-need", text }` instead. The settings show that text where the colours
would be, and when it is pressed the dictionary gets `{ type: "reader:colors-need" }`. As soon
as it can, it says `reader:colors`.

And it can have **settings of its own** in its section. It lists them all, each time that one
changes, in `{ type: "reader:settings", settings: [{ id, name, about, value, choices }] }`:
`about` is what it goes with, a tapped `"word"` or the `"colors"`, and without `choices`,
`[{ value, name }]`, it is on or off. The reader says what is chosen,
`{ type: "reader:setting", id, value }`, and the dictionary keeps it.

Where the words are is kept in the browser for a month, without the text, so a book is asked
about once. What leaves the reader is the tapped sentence and, only after that yes or to take
the furigana off, the text of the books that are opened.

This repo's own web has a dictionary when it is built with `VITE_DICTIONARY`, the address of a
page; `{language}` in it becomes the reader's.

### Without a screen

`nanahoshi-reader/sessions/*` has the data and the sums of the reading sessions, and
`nanahoshi-reader/parser` opens the files. A server can do the same sums, and open the
files on its disk with `nanahoshi-reader/parser/node`: that one also needs
`node-stream-zip` and `@napi-rs/canvas`.

### Books from anywhere

A book is a file from a stranger. The reader takes out of it whatever would run, ask
somebody for something or send what is typed, and keeps its styles to itself. A page with a
`Content-Security-Policy` has a second lock: `script-src` needs `'wasm-unsafe-eval'` and
`worker-src` needs `blob:` for PDFs, `frame-src` needs `blob:` to print them, `style-src`
needs `'unsafe-inline'`, `img-src` needs `blob:` and `data:`, and `media-src` needs `blob:`.
[`vite.config.ts`](apps/web/vite.config.ts) has the one of this repo's own web.

### Colours

[`styles.css`](apps/web/src/styles.css) is a complete example. An app with a colour of its own
also sets `--app-primary` on the root, and the buttons over a book will take it.
`--app-listening` is the colour of what is listened to in the statistics.

On sign-out, `forgetReaderData()`, from `nanahoshi-reader/device`, clears the books, the
reading points and the settings that the reader kept on the device. The place in each book
and the sessions still to be sent stay.

An app that renders on its server has to let its bundler read the package there too, since
the modules import their own styles. With Vite: `ssr: { noExternal: ["nanahoshi-reader"] }`.

## Write a module

A module fills the places it needs and leaves the rest: a button in the bar, a
layer over the text, a tap on a word, a section in the settings… `ReaderModuleParts` in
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

bun run pack           # leaves in dist what would be published
bun run test:package   # the same checks, with that installed in another app
```

With `READER_E2E_INSIDE=1`, those checks use the reader inside a page of somebody else's.

## Publish a version

Create a release on GitHub with the version as its tag, such as `v1.2.0`. When every
check passes, that version of both packages is published on npm. The number is written
nowhere else.
A release marked as "pre-release" is only for who asks for `nanahoshi-reader@next`.

## License

Copyright (C) 2026 Natsume-197 and contributors.

Nanahoshi Reader is free software under the [GNU Affero General Public License, version 3](LICENSE),
with an [additional permission](LICENSE-EXCEPTION.md) for the library that opens CBR and
CB7 comics. If you change it, or put it in your own app, and let others use the result,
also over a network, you have to offer them its source code.

The web links to its code and to the license of everything it carries, from the
foot of the shelf. If you publish a changed copy, say where your code is in
[`source.ts`](apps/web/src/source.ts). An app built with Vite can have the same list,
made from what its build really has inside:

```ts
import { licenses } from "nanahoshi-reader/licenses";

plugins: [licenses({ own: { name, license, url, files } })]; // leaves /licenses.json
```
