# Licenses of what a web carries

`vite.ts` leaves a `licenses.json` in the build with the license of every package
that is really in it, also inside its workers. Raising a version asks for nothing.

`texts/` only has what the packages do not bring themselves:

- `texts/<package>/`: added to what that package says, such as the libraries inside
  the engine of PDF.
- `texts/models`, `texts/wasm` and `texts/paraglide`: what is not a package, listed
  in `CARRIED`.

`bun run test:browser` fails when something in the web has no license text: put it
in `texts/<package>/`.
