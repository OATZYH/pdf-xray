// All Thai UI text lives here. PDF terms stay in English.
import type { TraceStep } from '../pdf/trace/trace.ts'

export const strings = {
  loading: 'กำลังโหลด…',
  objectTree: 'Object tree',
  toggleTree: 'แสดงหรือซ่อน object tree',
  page: 'หน้าที่แสดงผล',
  decodedStream: 'Content stream ที่ถอดรหัสแล้ว',
  rawBytes: 'ไบต์ดิบของไฟล์',
  notReady: 'ส่วนนี้ยังไม่พร้อมใช้งาน',
  breadcrumb: 'เส้นทางไปถึงไบต์',
  breadcrumbIdle: 'ชี้ที่ตัวอักษรบนหน้า หรือที่ข้อมูลทางขวา เพื่อดูเส้นทางไปถึงไบต์ในไฟล์ คลิกเพื่อปักหมุด',
  pinned: 'ปักหมุดอยู่ กด Esc เพื่อยกเลิก',
  sampleFailed: 'โหลดไฟล์ตัวอย่างไม่สำเร็จ',
  pageFailed: 'แสดงผลหน้านี้ไม่สำเร็จ',
  inspectFailed: 'อ่านโครงสร้างไฟล์ไม่สำเร็จ',
  noHeader: 'ไม่พบ header ของ PDF',
  noContent: 'หน้านี้ไม่มี content stream',
  fileSize: (size: number) => `${size.toLocaleString('th-TH')} ไบต์`,
}

/** A step of the breadcrumb. These are PDF terms, so they stay in English. */
export function stepLabel({ kind, num, text }: TraceStep): string {
  switch (kind) {
    case 'glyph': return `glyph ${text ? `"${text}"` : '?'}`
    case 'operator': return `${text} @ stream+${num}`
    case 'value': return text ? `/${text}` : 'value'
    case 'stream': return `stream obj ${num}`
    case 'object': return text ? `${text} obj ${num}` : `obj ${num}`
    case 'font': return `Font obj ${num}`
    case 'page': return `Page obj ${num}`
    case 'pages': return `Pages obj ${num}`
    case 'catalog': return `Catalog obj ${num}`
    case 'xref-row': return `xref row ${num}`
    case 'byte': return `byte ${num}`
    case 'trailer': return 'trailer'
    case 'startxref': return `startxref ${num}`
    case 'header': return 'header'
  }
}
