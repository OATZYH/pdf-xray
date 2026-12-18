# pdf-xray

A learning tool that shows a rendered PDF page next to the raw data behind it. Hover a letter to see the operator, object and file bytes that produced it, or hover the bytes to see what they draw. Everything runs in the browser, and your file is never uploaded.

## What you can do

- **Hover** anything on the page, in the decoded stream, in the raw bytes or in the object tree. **Click** to pin it, and press Esc to let go.
- Open the **patterns tab** to see how each component of `showcase.pdf`, such as text, Thai fonts, tables, images, forms and annotations, looks in its content stream and in the raw file. Each card can take you to that item in the inspector.
- Pick an **example file** from the menu. Each one explains what it shows and what to try.
- Click the header of a panel on the right to **collapse** it. Collapse both to give the page the full width.
- **Alt + scroll** to reach items underneath others.
- Show invisible content, such as OCR text layers and white-on-white text.
- Switch the raw bytes to hex, or put one operator per line in the decoded stream.
- Browse every revision and xref section, including files with a broken xref.
- Compare text positions with pdf.js, and object offsets with pasted `qpdf --show-xref` output.

Encrypted PDFs aren't supported. The [implementation plan](docs/implementation-plan.md) lists what was checked and the known limits.

## Run it

Needs [Bun](https://bun.sh). Vite and Vitest also use Node 22.12 or newer.

```sh
bun install
bun run dev      # then open the URL it prints, ending in /pdf-xray/
```

| Command | What it does |
|---|---|
| `bun run lint` | Lint, including the module boundary rules |
| `bun run typecheck` | Type-check the parser, app and scripts |
| `bun run test` | Run the smoke test |
| `bun run build` | Build the static site into `dist/` |
| `bun run preview` | Serve `dist/` locally, with the security policy on |

## Where things are

| Path | Contents |
|---|---|
| `src/pdf/` | The parser. No browser, React or pdf.js code. |
| `src/worker/` | Runs the parser in a Web Worker |
| `src/render/` | Draws pages with pdf.js |
| `src/ui/` | Panes, overlay and Thai UI text |
| `scripts/prepare.ts` | Generates font metrics and copies pdf.js data files |
| `fixtures/` | Sample PDFs ([what each one covers](fixtures/README.md)) |
| `docs/` | [Architecture](docs/architecture.md), [decisions](docs/adr/), [plan](docs/implementation-plan.md), [scaffold notes](docs/scaffold-notes.md) |

## Third-party data

- `third_party/adobe-core14-afm/`: Adobe's Core 14 AFM files, unmodified, with their licence in `MustRead.html`.
- `third_party/adobe-glyph-list/`: the Adobe Glyph List, unmodified, with its `LICENSE.md`.
