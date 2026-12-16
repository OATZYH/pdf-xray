# pdf-xray

A learning tool that shows a rendered PDF page next to the raw data behind it. Hovering a letter will highlight the operator, object and file bytes that produced it. Everything runs in the browser.

**Status:** walking skeleton. It draws the bundled sample file and shows its raw bytes. Hovering, the decoded stream, the object tree and opening your own files aren't built yet. See the [implementation plan](docs/implementation-plan.md).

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

`third_party/adobe-core14-afm/` holds Adobe's Core 14 AFM files, unmodified, with their licence in `MustRead.html`.
