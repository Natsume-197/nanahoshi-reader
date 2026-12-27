# AGENTS.md

Guidance for coding agents working in this repository.

## What this is

A book reader for the web, split out of Nanahoshi with its history. It runs by
itself (`apps/web`) and inside other apps, which all get the same code: nothing
here may exist for only one of them.

## Structure

Bun workspaces:

- `apps/web`: the reader's own web (Vite, port 3200). `src/main.tsx` draws it in a page of its own, and `src/mount.tsx` in one of somebody else's (`vite.app.config.ts`): only they know which. Its browser tests are in `e2e/`; `e2e/pages/app.tsx` uses the reader as any app would.
- `packages/reader`: the reader. `src/index.ts` is all an app can import, plus one entry per module. `app/` has the types of `mount`.
- `packages/parser`: opens each format; its callers only see `EbookDocument`.
- `packages/sessions`: reading sessions and their sums, without any screen. `src/keep-sessions.ts` does on the device what a server does for an app, with the same rules.
- `packages/ui`: shadcn components, `cn`, React hooks and design tokens. Add shadcn components from this folder.
- `scripts/pack.ts`: makes the two packages that are published. `nanahoshi-reader` is the others as one: what an app can import is what their `exports` say; the dependencies are the ones the code really imports. `nanahoshi-reader-app` is the web already built, for any page, and depends on nothing. `@nanahoshi/*` are only names inside this repository.
- `packages/test-utils`: `setup-dom`, `renderBindingHook` and `books` (EPUB, comic, PDF and WAV files made on the spot).

## The rules that keep it modular

`packages/reader/src/boundary.test.ts` watches the first two.

- **The base knows no module.** Only `src/modules/*` may name one. A module may use the base, and another module only when it needs it.
- **Nothing comes from an app.** What the reader needs from outside is asked through `ReaderHost` (`src/host/reader-host.ts`).
- **A module fills places** of `ReaderModuleParts` (`src/reader-module.ts`). When one does not fit, add a place anybody could use, never a special case for that module.
- **A place for books knows four things**: list, read, save and remove (`src/modules/library/place.ts`). What only some need is optional there, such as `extras`, the files next to a book.
- **The sessions ask one source** (`packages/sessions/src/source.ts`) and do not know where it keeps them. The rules (what counts, what is a jump, what a correction does) are the same in every source.
- **New things are optional**, in the host and in the parts: an app that updates must go on working untouched. Only `openFile` is required.
- **The player asks one source** (`src/modules/player/source.ts`), and it may live in one book or around a whole app: it must work when it is taken away in the middle of a sentence, and also when it never is.
- **A module that is off is not downloaded.** Each one has its own entry in `exports`; the base never imports it, not even lazily. `apps/web/e2e/checks/modules-apart.ts` looks for them in the build.
- **Synchronizing asks one source** (`src/modules/sync/source.ts`): the device or the server of an app. The one of the device (`device.ts`) works in pieces of five minutes, each kept as soon as it is heard, so it can be closed at any moment. How a book is aligned belongs to Honomiya (`honomiya/engine`): nothing of it is copied or corrected here.
- **A book is a stranger's file.** What it brings runs nothing, asks nobody for anything (`src/document/processing/outside.ts`) and styles only itself. What the web may load is written in its page by `apps/web/vite.config.ts`, and any check that breaks that policy fails. `apps/web/e2e/bad-book.ts` has all a bad one would try: a new way of loading something goes there too.
- **It may be a part of somebody else's page.** `apps/web/styles-in-a-box.ts` keeps its styles in a box, and those of the page out of it. What the build does not see has to help: what floats over the page is drawn in `portalRoot()`, and the styles written while reading go through `ownStyles()` (`packages/ui/src/lib/page-around.ts`). The web changes its address with `useAddress`, never by itself. What a book does to `html` and `body` is undone when it closes.
- **A tap has one owner**, decided in `src/renderers/shared/reader-tap.ts`: links and furigana, then the modules, then the reading mode.
- **Whoever made a part of it is credited**: the build lists by itself the license of every package (`packages/reader/licenses`). Only what is inside a package, such as an engine or a model, is written by hand there.
- **What is already stored keeps its name** (`reader-library`, `reader-sessions`, `reader-sync`, `audio-*` and `nanahoshi-*` keys, `NanahoshiReaderCache`): renaming it would lose people's positions and settings.

## Commands

```bash
bun run dev            # the web, on port 3200
bun run validate       # types, Biome and unit tests
bun run check          # Biome, fixing what it can
bun run test           # unit tests, each file in its own process
bun test <file>        # one file
bun run test:browser   # every browser check; add words to pick some: `bun run test:browser pdf`
bun run pack 1.2.0     # what is published, into dist
bun run test:package   # every browser check with those packages installed in a web elsewhere
READER_E2E_INSIDE=1 bun run test:browser   # and with the web inside e2e/somebody, a hostile page
bun run models         # what syncing needs, into apps/web/public/models (330 MB)
sh scripts/try-image.sh <image>  # the web's container, after `docker build -t <image> .`
bun run generate       # the reader's texts, after editing packages/reader/src/i18n/messages
```

## Testing

- `bun:test`, next to the code. `scripts/test.sh` runs each file in its own process because `mock.module()` leaks between files.
- The web without a connection is `apps/web/service-worker.js`, filled in by the build: it is not there with `bun run dev`. Browser checks run without it unless their `device` says `serviceWorkers: "allow"`.
- Anything about layout, scrolling, selection or real files needs a browser check in `apps/web/e2e/checks`: jsdom draws nothing. `READER_E2E_PICTURES=<folder>` leaves pictures.
- Reading for minutes takes no time with `page.clock`: `apps/web/e2e/checks/statistics.ts` has `read`.
- Make books and audio with `@nanahoshi/test-utils/books`; never add real ones. `apps/web/e2e/books.ts` has one read aloud, with its synchronized text.
- `apps/web/e2e/speech.ts` has a book in an invented language with its audio, and the tiny model that understands it: the whole of synchronizing runs for real in a second, without the models.

## Conventions

- **Package manager**: Bun. Workspace packages with `workspace:*`; versions shared by several in the root `catalog`.
- **Biome**: tabs and double quotes.
- **Texts** of the reader: every key in `en`, `es` and `ja`. Its language follows the host.
- **Comments** are short and say why, not what.
- **Fetching** with TanStack Query, only inside modules; the base has no query client.

## No useEffect Rule

**Never call `useEffect` directly in components or custom hooks.** This is a strict codebase convention. Background: React's [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect). Apply the correct replacement pattern instead:

| Instead of useEffect for... | Use |
|---|---|
| Deriving state from other state/props | Inline computation (compute during render) |
| Fetching data | `useQuery` / TanStack Query |
| Responding to user actions | Event handlers |
| One-time external sync on mount | `useMountEffect` (the only sanctioned escape hatch) |
| Resetting state when a prop changes | `key` prop on parent, or render-phase ref tracking |

### Escape hatch: `useMountEffect`

Defined in `packages/ui/src/hooks/use-mount-effect.ts` (import `@nanahoshi/ui/hooks/use-mount-effect`). This is the **only** place `useEffect` is imported directly. Use it exclusively for setup/cleanup of external systems on mount (service workers, SSE, IndexedDB repair, etc.).

### Utility hooks (prefer these over `useMountEffect` in components)

These hooks encapsulate `useMountEffect` internally so components stay declarative:

- `useWindowEvent(type, handler)` — subscribe to a `window` event
- `useDocumentEvent(type, handler)` — subscribe to a `document` event
- `useInterval(callback, ms)` — run a callback on a fixed interval
- `useOnUnmount(callback)` — run a callback when the component unmounts

All live in `packages/ui/src/hooks/`.

### Render-phase patterns

For state that depends on props/other state, adjust during render with a ref guard instead of `useEffect`:

```tsx
const prevValueRef = useRef(value);
if (value !== prevValueRef.current) {
  prevValueRef.current = value;
  setDerivedState(computeFrom(value));
}
```

### What NOT to do

- **No side effects during render** — API calls, navigation, toasts must go in event handlers or `useMountEffect`, never in the render body.
- **No `useEffect` with dependencies** — if you need to react to a value change, use derived state (inline computation), render-phase ref tracking, or a `key` prop reset.
- **No `useEffect` for data fetching** — always use TanStack Query (`useQuery`, `useInfiniteQuery`, `useMutation`).

### Replacement patterns in detail

**Rule 1 — Derive state, don't sync it.** *Smell test:* you're about to write `useEffect(() => setX(deriveFromY(y)), [y])`, or you have state that only mirrors other state/props.

```tsx
// BAD: two render cycles
const [filtered, setFiltered] = useState([]);
useEffect(() => setFiltered(products.filter((p) => p.inStock)), [products]);

// GOOD: compute inline in one render
const filtered = products.filter((p) => p.inStock);
```

**Rule 2 — Use TanStack Query for fetching.** *Smell test:* your effect does `fetch(...)` then `setState(...)`, or re-implements caching/retries/cancellation.

```tsx
// BAD: race condition risk
useEffect(() => { fetchProduct(productId).then(setProduct); }, [productId]);

// GOOD: query library handles cancellation/caching/staleness
const { data: product } = useQuery(productQuery(productId));
```

**Rule 3 — Event handlers, not effects.** *Smell test:* state is used as a flag so an effect can do the real action ("set flag → effect runs → reset flag").

```tsx
// BAD: effect as an action relay
useEffect(() => { if (liked) { postLike(); setLiked(false); } }, [liked]);
// GOOD
<button onClick={() => postLike()}>Like</button>
```

**Rule 4 — `useMountEffect` for one-time external sync.** *Smell test:* synchronizing with an external system, behavior is naturally "setup on mount, cleanup on unmount." Mount the component only when preconditions are met (early-return the wrapper) rather than guarding inside the effect.

```tsx
// BAD: useEffect with a dependency that never changes
useEffect(() => {
  connectionManager.on("connected", handleConnect);
  return () => connectionManager.off("connected", handleConnect);
}, [connectionManager]); // singleton from context

// GOOD
useMountEffect(() => {
  connectionManager.on("connected", handleConnect);
  return () => connectionManager.off("connected", handleConnect);
});
```

**Rule 5 — Reset with `key`, not dependency choreography.** *Smell test:* an effect whose only job is to reset local state when an ID/prop changes.

```tsx
// GOOD: key forces a clean remount per entity
<VideoPlayer key={videoId} videoId={videoId} />;
function VideoPlayer({ videoId }) { useMountEffect(() => loadVideo(videoId)); }
```

### Component structure convention

Computed values come after hooks and local state, never via `useEffect` + `setState`:

```tsx
export function FeatureComponent({ featureId }: ComponentProps) {
  const { data, isLoading } = useQueryFeature(featureId); // hooks first
  const [isOpen, setIsOpen] = useState(false);            // local state
  const displayName = user?.name ?? "Unknown";            // computed values
  const handleClick = () => setIsOpen(true);              // event handlers
  if (isLoading) return <Loading />;                       // early returns
  return <Flex direction="column" gap="lg">...</Flex>;     // render
}
```
