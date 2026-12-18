# PDFGEN — แหล่งศึกษาต่อ แยกตาม component และภาษา

Flow ของแอป: Upload → **Parser** → **Document model** → Renderer / **Editor UI** → **Writer** → Download
(ตัวหนา = ส่วนที่ทำเอง) · **[เริ่มที่นี่]** = แนะนำให้อ่านอันนี้ก่อน

---

## 0. พื้นฐานร่วม (ใช้ได้ทุกภาษา)

- **ISO 32000-2 (PDF 2.0)** — ดาวน์โหลดฟรีผ่าน PDF Association (pdfa.org)
  - บท 7 Syntax → ใช้กับ Parser และ Writer
  - บท 8–9 Graphics / Text → ใช้กับ content stream ใน Document model
- **หนังสือ "PDF Explained"** (John Whitington, O'Reilly) — สั้น อ่านง่าย **[เริ่มที่นี่]**
- **หนังสือ "Developing with PDF"** (Leonard Rosenthol, O'Reilly) — ลงลึกเรื่อง content และ graphics
- **เครื่องมือส่องไฟล์**
  - `qpdf --qdf --object-streams=disable in.pdf out.pdf` → แตกไฟล์ให้เปิดอ่านด้วย text editor ได้
  - `mutool show file.pdf trailer` / `xref` / `<obj num>` (มากับ MuPDF)
  - pdf.js debugger (pdfBug) → ดู operators ของแต่ละหน้า
  - `pdf-parser.py` (Didier Stevens) → ส่องโครงสร้าง object แบบ command line

---

## 1. Parser (lexer → objects → xref)

**หัวข้อที่ต้องเข้าใจ**
- Tokenizer
- การหา `startxref` จากท้ายไฟล์
- xref table กับ xref stream
- Object streams (`/ObjStm`)
- Filters (FlateDecode)
- การ recover ไฟล์ที่ xref เสีย

| ภาษา | Reference | ดูตรงไหน |
|---|---|---|
| TS | **pdf.js** [เริ่มที่นี่] | `src/core/parser.js` (Lexer, Parser), `src/core/xref.js` (รวมการ reconstruct เมื่อ xref เสีย) |
| TS | **pdf-lib** | `src/core/parser/` (BaseParser, PDFObjectParser, PDFParser) — อ่านง่ายกว่า pdf.js |
| TS | **LibPDF** (Documenso) | library TS รุ่นใหม่ — ดูหน้า docs "Concepts" |
| Python | **pypdf** [เริ่มที่นี่] | `pypdf/_reader.py` (อ่าน xref และ trailer), `pypdf/generic/` (ชนิดของ object) |
| Python | **pdfminer.six** | `psparser.py` (lexer แบบ PostScript), `pdfparser.py`, `pdfdocument.py` |
| Python (C++) | **qpdf** (ตัวที่อยู่ใต้ pikepdf) | `QPDF.cc`, `QPDFTokenizer.cc` — ดีมากเรื่อง error recovery |
| Rust | **hayro-syntax** [เริ่มที่นี่] | implement บท Syntax ของ spec และรองรับ xref ทุกแบบ เล็กและอ่านง่าย (อ่านอย่างเดียว) |
| Rust | **lopdf** | parser เขียนด้วย nom — `src/parser.rs`, `src/reader.rs` |
| Rust | **pdf** (pdf-rs) | object model อีกแนวที่ใช้ typed structs |

---

## 2. Document model (objects + spans + undo)

ส่วนนี้แยกศึกษาเป็น 3 ชั้น:

1. **Object graph**
   - indirect objects และ reference (object number + generation)
   - lazy loading
2. **Page / content model**
   - page tree (Catalog → Pages → Page) และ resources
   - parse content stream เป็นรายการ operators แล้วจัดกลุ่มเป็น "component" (ข้อความหนึ่งก้อน, รูป, เส้น) → ส่วนนี้คือสิ่งที่ map กับ UI
3. **Edit state**
   - selection
   - undo/redo
   - รายการ object ที่ถูกแก้ (dirty) เพื่อใช้ตอน incremental save

| ภาษา | Reference | ดูตรงไหน |
|---|---|---|
| TS | **pdf-lib** [เริ่มที่นี่] | `PDFDocument`, `PDFContext` (ที่เก็บ indirect objects), `PDFPage` — object model ที่อ่านเข้าใจง่ายที่สุด |
| TS | **pdf.js** | `src/core/document.js`, `src/core/catalog.js` (page tree); `src/display/editor/` (editor ของ Firefox ที่มี CommandManager สำหรับ undo/redo) |
| TS | **EmbedPDF** | สถาปัตยกรรมแบบ plugin (document-manager, render, annotation) ที่ทำงานบน PDFium WASM |
| Python | **pikepdf** [เริ่มที่นี่] | `Pdf`, `Object`, `Page`; ใช้ `parse_content_stream()` / `unparse_content_stream()` แปลงไปกลับระหว่าง content stream กับ list ของ operators |
| Python | **pypdf** | `PageObject`, `generic.ContentStream` |
| Rust | **lopdf** [เริ่มที่นี่] | `Document`, `Object` enum, `lopdf::content::{Content, Operation}` (decode/encode content stream) |
| Rust | **hayro-syntax** | `page.typed_operations()` ให้ operators แบบมี type |
| Rust | **hayro-interpret** | แนวคิด `Device` trait (interpret operators แล้วส่งต่อให้ device) — ใช้เป็นแบบสร้าง "component extractor" ของเราเองได้ |

**Undo/redo (ไม่ขึ้นกับภาษา)**
- บท "Command" ในหนังสือ *Game Programming Patterns* (Robert Nystrom, อ่านฟรีออนไลน์)
- Immer patches (TS) — เก็บ diff ของ state ไว้ทำ undo

---

## 3. Renderer (ใช้ library ไม่ต้องเขียนเอง)

| ภาษา | Reference | หมายเหตุ |
|---|---|---|
| TS | **pdf.js** [เริ่มที่นี่] | `getDocument`, `page.render`, `getTextContent`, `getOperatorList`; ดูโฟลเดอร์ `examples/` ใน repo |
| TS | **@embedpdf/pdfium** | PDFium ที่คอมไพล์เป็น WASM — ตัว package เป็น MIT, PDFium เป็น Apache-2.0 |
| TS | MuPDF.js | ⚠ AGPL |
| Python | **pypdfium2** | render เป็นรูป ใช้เป็นตัวเทียบผลหรือใช้ฝั่ง server |
| Python | PyMuPDF | ⚠ AGPL |
| Rust | **hayro** | pure Rust, render เป็น bitmap หรือ SVG, Apache-2.0 |
| Rust | pdfium-render | binding ของ PDFium |
| Rust | mupdf crate | ⚠ AGPL |

---

## 4. Editor UI

| ภาษา | Reference | ดูตรงไหน |
|---|---|---|
| TS | **Konva / react-konva** [เริ่มที่นี่] | Transformer สำหรับลาก ย่อ หมุน; การจัด layers |
| TS | **Fabric.js** | ทางเลือกแทน Konva |
| TS | **pdf.js** `src/display/editor/` | ตัวอย่างจริงของ editor overlay ที่วางบน pdf.js |
| TS | **EmbedPDF** | ตัวอย่าง UI แบบ plugin สำหรับ PDF |
| TS | tldraw | อ่านเพื่อศึกษาสถาปัตยกรรมของ canvas editor (license ของ SDK ไม่ใช่ open source เสรี) |
| Python | — | UI อยู่ฝั่ง TS |
| Rust | Leptos / Dioxus | ถ้าอยากเขียน UI ด้วย Rust ทั้งหมด |
| Rust | egui | ทำเครื่องมือ debug แบบ desktop ไว้ใช้เอง |

---

## 5. Writer (serialize + incremental update)

**หัวข้อที่ต้องเข้าใจ**
- spec ข้อ 7.5.6 Incremental updates
- การเขียน xref ใหม่ และใส่ `/Prev` ใน trailer
- การ serialize object กลับเป็น bytes

| ภาษา | Reference | ดูตรงไหน |
|---|---|---|
| TS | **pdf-lib** [เริ่มที่นี่] | `src/core/writers/` (PDFWriter, PDFStreamWriter) |
| TS | **pdf.js** | `src/core/writer.js` (incrementalUpdate ที่ใช้ตอน save annotation/form) |
| TS | **LibPDF** (Documenso) | docs หัวข้อ "Incremental Saves" |
| Python | **pypdf** [เริ่มที่นี่] | `PdfWriter(incremental=True)` + เอกสาร dev "How pypdf writes PDF files" |
| Python | **pikepdf / qpdf** | `save()`, QDF mode |
| Python | **pyHanko** | `pdf_utils.incremental_writer` (ใช้กับลายเซ็นดิจิทัล) |
| Rust | **pdf-writer** (Typst) [เริ่มที่นี่] | writer ระดับต่ำที่ API ออกแบบดีมาก |
| Rust | **lopdf** | `save()`, `IncrementalDocument` |
| Rust | **krilla** | สร้าง PDF ระดับ high-level บน pdf-writer |

---

## License ที่ต้องระวัง

- **AGPL:** MuPDF, MuPDF.js, PyMuPDF, mupdf crate → ถ้าโปรเจกต์อาจปิด source หรือใช้เชิงพาณิชย์ ให้ใช้เป็นแค่ตัวเทียบผลตอนพัฒนา
- **MIT / Apache:** pdf.js, pdf-lib, pypdf, pikepdf (MPL-2.0), hayro, lopdf, pdf-writer → ใช้ใน product ได้
