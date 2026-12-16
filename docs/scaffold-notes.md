# Scaffold notes

Built on 2026-12-17 with Node 24.22.0.

## Generator

`npx create-vite@9.4.1 pdf-xray --template react-ts --no-interactive`, run in a temporary folder and copied in, so it couldn't overwrite existing files. Versions are pinned exactly in `package.json`.

**Removed:** the demo page, its images and styles, and the template README.

## Choices the architecture left open

- **Bun** as package manager and script runner. The skeleton first used npm and was switched on request. Vite and Vitest stay, as the architecture chose them.
- **One package at the repo root**, because everything ships as one static app.
- **`react-resizable-panels`** for the resizable panes.
- **Oxlint**, which the Vite template includes.
- **No `.env` files.** The app has no servers, secrets or environments. The base path is set in `vite.config.ts`.
- **No E2E framework or coverage tool**, per ADR-008. The skeleton was checked by hand in a browser.

## Generated files

`scripts/prepare.ts` runs before dev, build, typecheck and test. It writes files that Git ignores:

- `src/pdf/fonts/generated/standard-14.json`: widths and vertical metrics from Adobe's AFM files.
- `src/pdf/fonts/generated/glyph-names.json`: glyph name to Unicode, from the Adobe Glyph List.
- `public/pdfjs/`: CMaps, fonts, WebAssembly and ICC profiles for pdf.js.
- `public/licenses/`: the licences for the AFM data and the glyph list.

The AFM files came from Adobe: `https://download.macromedia.com/pub/developer/opentype/tech-notes/Core14_AFMs.zip`, SHA-256 `8c892c3c49553cfd2d2a27c4495b4bb12e2875115be7fd127ed3876df19d8654`.

## Findings

- **The Content Security Policy doesn't cover workers.** A test page was blocked from contacting another origin, but a worker it started was not. Covering workers needs a response header, which GitHub Pages can't send.
- **The policy is added to production builds only**, because the dev server uses inline scripts. Use `bun run preview` to test with it on.
- **Vite allows one preview server per project** unless `--bypass-lock` is passed.
- **The JavaScript bundle is about 790 kB** (241 kB compressed), mostly pdf.js. Vite warns about it.

## Pending

The GitHub Actions workflow and GitHub Pages can't be proven until the first push. Pages must first be set to deploy from GitHub Actions in the repo settings.
