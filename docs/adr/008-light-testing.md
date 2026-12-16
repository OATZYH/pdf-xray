# ADR-008: One smoke test plus in-app comparison

**Status:** Accepted · **Date:** 2026-12-17
**Requirements addressed:** lightweight correctness checking (handoff §8)

## Context

Accuracy is the top quality goal, but this is a solo learning project and a large test suite isn't wanted.

## Decision

- **Vitest** runs one smoke test on the known sample file, covering object offsets, the xref offset and the visible text strings.
- **An in-app compare toggle** draws pdf.js's text positions over ours and counts disagreements. It can also show pasted `qpdf --show-xref` offsets beside ours.
- The other PDFs in `fixtures/` are for manual checks and the compare toggle. They are not used in automated tests.
- There is no E2E framework, coverage target, automated fixture corpus or pixel-diff test.

## Options considered

- **Smoke test plus compare toggle (chosen).** Little upkeep, and the toggle works on any file the user opens. Regressions in advanced features won't be caught automatically.
- **A fixture corpus with variants from qpdf.** Much better coverage. Rejected in the handoff as too much for this project.
- **An E2E framework.** Would cover hover and pinning. Not justified at this size.

## Consequences

- The sample file covers none of object streams, predictors, CID fonts or nested XObjects. Those are checked by hand with the showcase files.
- The compare toggle checks text only, not paths or images.
- Revisit if the same kind of bug returns. A short test with inline bytes for that case would fit the spirit of this decision.
