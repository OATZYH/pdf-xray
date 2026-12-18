// All Thai UI text lives here. PDF terms stay in English.
import type { Confidence, Invisible, Item } from '../pdf/content/item.ts'
import type { Problem } from '../pdf/structure/document.ts'
import type { TreeNode } from '../pdf/structure/tree.ts'
import type { SourceView } from '../protocol.ts'
import type { TraceStep } from '../pdf/trace/trace.ts'

export const strings = {
  loading: 'กำลังโหลด…',
  objectTree: 'Object tree',
  toggleTree: 'แสดงหรือซ่อน object tree',
  page: 'หน้าที่แสดงผล',
  decodedStream: 'Content stream ที่ถอดรหัสแล้ว',
  rawBytes: 'ไบต์ดิบของไฟล์',
  expand: 'ขยาย',
  collapse: 'ยุบ',
  glossary: 'อภิธานศัพท์',
  breadcrumb: 'เส้นทางไปถึงไบต์',
  breadcrumbIdle: 'ชี้ที่ตัวอักษรบนหน้า หรือที่ข้อมูลทางขวา เพื่อดูเส้นทางไปถึงไบต์ในไฟล์ คลิกเพื่อปักหมุด',
  pinned: 'ปักหมุดอยู่ กด Esc เพื่อยกเลิก',
  presets: 'ไฟล์ตัวอย่าง',
  tryThis: 'ลองทำดู',
  presetFailed: 'โหลดไฟล์ตัวอย่างไม่สำเร็จ',
  pageFailed: 'แสดงผลหน้านี้ไม่สำเร็จ',
  inspectFailed: 'อ่านโครงสร้างไฟล์ไม่สำเร็จ',
  noHeader: 'ไม่พบ header ของ PDF',
  openFile: 'เปิดไฟล์ PDF',
  dropHint: 'หรือลากไฟล์มาวางที่นี่',
  openFailed: 'เปิดไฟล์นี้ไม่สำเร็จ',
  notPdf: 'ไฟล์นี้ไม่ใช่ PDF หรือเสียหายจนอ่านโครงสร้างไม่ได้',
  encrypted: 'ไฟล์นี้ถูกเข้ารหัส (มี /Encrypt ใน trailer) ซึ่ง pdf-xray ยังไม่รองรับ',
  largeFile: (megabytes: number) =>
    `ไฟล์นี้มีขนาด ${megabytes.toLocaleString('th-TH')} MB เกิน 30 MB ที่ออกแบบไว้ อาจทำงานช้าหรือใช้หน่วยความจำมาก`,
  privacy: 'ไฟล์จะถูกอ่านในเบราว์เซอร์เท่านั้น ไม่มีการอัปโหลด',
  previousPage: 'หน้าก่อนหน้า',
  nextPage: 'หน้าถัดไป',
  pageNumber: 'เลขหน้า',
  zoomIn: 'ขยาย',
  zoomOut: 'ย่อ',
  problems: (count: number) => `พบปัญหาในไฟล์ ${count} รายการ`,
  compare: 'เทียบกับ pdf.js',
  mismatches: (count: number, total: number) =>
    count === 0 ? `ตรงกันทั้ง ${total} ตัว` : `ต่างกัน ${count} จาก ${total} ตัว`,
  qpdf: 'เทียบกับ qpdf',
  qpdfTitle: 'เทียบตำแหน่ง object กับ qpdf',
  qpdfHelp: 'วางผลลัพธ์จากคำสั่งนี้:',
  qpdfResult: (different: number, total: number) => `ต่างกัน ${different} จาก ${total} object`,
  close: 'ปิด',
  noUnicode: 'ไม่มีค่า Unicode',
  unsupportedCMap: 'แยกเป็นราย glyph ไม่ได้ เพราะ CMap นี้ยังไม่รองรับ',
  filePosition: 'ตำแหน่งในไฟล์',
  showInvisible: 'แสดงสิ่งที่มองไม่เห็น',
  invisibleCount: (count: number) => `${count} รายการ`,
  stack: (count: number) => `ซ้อนกันตรงนี้ ${count} รายการ (Alt + เลื่อนล้อเมาส์เพื่อสลับ)`,
  inspectTab: 'ตรวจไฟล์',
  patterns: 'รูปแบบในไฟล์ PDF',
  patternsIntro: (name: string) =>
    `แต่ละหัวข้อแสดงว่าองค์ประกอบหนึ่งของ ${name} อยู่ในไฟล์อย่างไร ทั้งใน content stream ที่ถอดรหัสแล้ว และในไบต์ดิบของไฟล์ ตัวอย่างทั้งหมดอ่านจากไฟล์จริง ตัวเลขด้านซ้ายคือตำแหน่งจริงในแต่ละแหล่ง`,
  notice: 'สังเกต',
  inContentStream: 'ใน content stream (ถอดรหัสแล้ว)',
  inRawFile: 'ในไบต์ดิบของไฟล์',
  decodedOf: (obj: number) => `obj ${obj} หลังถอดรหัส`,
  noContentStream: 'ไม่มีใน content stream ของหน้า',
  sameAsAbove: 'อยู่ใน stream ที่ถูกบีบอัดของหน้า จึงต้องถอดรหัสก่อนจึงจะอ่านได้ ดูตัวอย่างไบต์ดิบของ stream นี้ได้ที่หัวข้อแรก',
  moreRows: (count: number) => `… อีก ${count.toLocaleString('th-TH')} บรรทัด`,
  showInInspector: (page: number) => `ดูในหน้าตรวจ (หน้า ${page})`,
  whatIsThis: 'คืออะไร?',
  pretty: 'จัดบรรทัดตาม operator',
  noContent: 'หน้านี้ไม่มี content stream',
  fileSize: (size: number) => `${size.toLocaleString('th-TH')} ไบต์`,
}

export function confidenceLabel(confidence: Confidence): string {
  switch (confidence) {
    case 'exact': return 'ตำแหน่งแม่นยำ'
    case 'approximate': return 'กรอบโดยประมาณ'
    case 'operator-only': return 'ระบุได้ถึงระดับ operator'
  }
}

export function invisibleLabel(reason: Invisible): string {
  switch (reason) {
    case 'render-mode': return 'มองไม่เห็น: text render mode 3 หรือ 7'
    case 'clipped': return 'มองไม่เห็น: อยู่นอก clip (โดยประมาณ)'
    case 'same-colour': return 'มองไม่เห็น: สีเดียวกับพื้นหลัง (โดยประมาณ)'
    case 'hidden-layer': return 'มองไม่เห็น: อยู่ใน layer ที่ปิดอยู่'
    case 'hidden-annotation': return 'มองไม่เห็น: annotation ถูกซ่อน'
  }
}

/** The heading of a stream: which object it is, where it comes from, and how it was decoded. */
export function sourceTitle({ id, bytes, origin }: SourceView): string {
  if (id.kind === 'file' || !origin) return 'file'
  const from = {
    contents: `มาจาก /Contents ของ Page obj ${origin.page}`,
    form: 'form XObject ที่เรียกด้วย Do',
    annotation: 'รูปลักษณ์ (/AP) ของ annotation',
    'object-stream': 'object stream (ไม่ใช่คำสั่งวาด)',
    'xref-stream': 'xref stream (ไม่ใช่คำสั่งวาด)',
    other: 'stream',
  }[origin.kind]
  const size = origin.filters.length > 0
    ? `${origin.filters.join(' → ')}: ${origin.rawSize.toLocaleString('th-TH')} → ${strings.fileSize(bytes.length)}`
    : `ไม่ใช้ filter: ${strings.fileSize(bytes.length)}`
  return `obj ${id.obj} ${id.gen} · ${from} · ${size}`
}

export function tagLabel(tag: NonNullable<TreeNode['tag']>): string {
  switch (tag) {
    case 'free': return 'ว่าง'
    case 'added': return 'เพิ่มใหม่'
    case 'redefined': return 'เขียนทับของเดิม'
    case 'superseded': return 'ถูกเขียนทับแล้ว'
    case 'wrong': return 'ชี้ผิดตำแหน่ง'
    case 'linearized': return 'linearized'
    case 'reconstructed': return 'reconstructed'
  }
}

/** An item in the list of overlapping items. */
export function itemLabel(item: Item): string {
  return item.kind === 'glyph' ? `glyph "${item.glyph.text ?? '?'}"` : `${item.kind} ${item.description}`
}

/** A step of the breadcrumb. These are PDF terms, so they stay in English. */
export function stepLabel({ kind, num, text }: TraceStep): string {
  switch (kind) {
    case 'glyph': return `glyph ${text ? `"${text}"` : '?'}`
    case 'path': return `path (${text})`
    case 'image': return `image ${text}`
    case 'shading': return `shading ${text}`
    case 'annotation': return `annotation ${text}`
    case 'form': return `${text} @ stream+${num}`
    case 'operator': return `${text} @ stream+${num}`
    case 'value': return text ? `/${text}` : 'value'
    case 'stream': return `stream obj ${num}`
    case 'object': return text ? `${text} obj ${num}` : `obj ${num}`
    case 'font': return `Font obj ${num}`
    case 'page': return `Page obj ${num}`
    case 'pages': return `Pages obj ${num}`
    case 'catalog': return `Catalog obj ${num}`
    case 'object-stream': return `ObjStm obj ${num} [${text}]`
    case 'xref': return 'xref'
    case 'rebuilt': return `obj ${num} (rebuilt)`
    case 'xref-row': return `xref row ${num}`
    case 'byte': return `byte ${num}`
    case 'trailer': return 'trailer'
    case 'startxref': return `startxref ${num}`
    case 'header': return 'header'
  }
}

export function problemLabel({ code, num }: Problem): string {
  switch (code) {
    case 'no-xref': return 'อ่าน xref ไม่ได้ หรืออ่านได้ไม่ครบทุก revision'
    case 'bad-startxref': return 'startxref ชี้ไปผิดตำแหน่ง'
    case 'wrong-row': return `xref row ${num} ชี้ไปผิดตำแหน่ง`
    case 'reconstructed': return 'สร้าง xref ใหม่โดยค้นหา “n g obj” ทั้งไฟล์ (reconstructed) pdf.js ซ่อมไฟล์ด้วยวิธีของตัวเอง ภาพที่เห็นจึงอาจไม่ตรงกับโครงสร้างนี้'
    case 'stream-length': return `obj ${num}: ค่า /Length ไม่ตรงกับข้อมูลจริง จึงหา endstream แทน`
    case 'stream-damaged': return `obj ${num}: ข้อมูล stream เสียหาย แสดงเท่าที่ถอดรหัสได้`
    case 'stream-too-large': return `obj ${num}: stream ถอดรหัสแล้วใหญ่เกินขีดจำกัด จึงแสดงเพียงบางส่วน`
  }
}
