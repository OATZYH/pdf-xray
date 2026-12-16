import brokenXrefUrl from '../../fixtures/showcase-broken-xref.pdf?url&no-inline'
import incrementalUrl from '../../fixtures/showcase-incremental.pdf?url&no-inline'
import objstmUrl from '../../fixtures/showcase-objstm.pdf?url&no-inline'
import sampleUrl from '../../fixtures/sample.pdf?url&no-inline'
import showcaseUrl from '../../fixtures/showcase.pdf?url&no-inline'

/** A PDF that comes with the app, with an explanation in Thai of what it shows. */
export type Preset = {
  name: string
  url: string
  title: string
  about: string
  /** Things worth trying, in order. */
  tryThis: string[]
}

/** The first one opens when the app starts. */
export const presets: Preset[] = [
  {
    name: 'sample.pdf',
    url: sampleUrl,
    title: 'เริ่มต้น: PDF ขนาดเล็ก',
    about:
      'PDF ขนาด 691 ไบต์ มีเพียง 5 object คือ Catalog, Pages, Page, Font และ content stream เล็กพอที่จะอ่านได้ครบทุกไบต์ จึงเหมาะกับการเริ่มทำความเข้าใจโครงสร้าง',
    tryThis: [
      'ชี้ตัว H ใน “Hello PDF” แล้วดูไบต์ที่ 438 ทางขวาล่าง stream นี้ไม่ได้บีบอัด จึงชี้ไปถึงไบต์จริงในไฟล์ได้',
      'อ่านเส้นทางด้านบนจาก glyph ไปจนถึง xref row 5 ซึ่งบอกว่า obj 5 เริ่มที่ไบต์ 323',
      'เลื่อนไปท้ายไฟล์เพื่อดู xref, trailer และ startxref',
    ],
  },
  {
    name: 'showcase.pdf',
    url: showcaseUrl,
    title: 'รวมทุกองค์ประกอบ',
    about:
      'PDF 3 หน้าที่รวมสิ่งที่พบบ่อย ได้แก่ ฟอนต์หลายชนิดรวมถึงภาษาไทย ตาราง สมการ รูปภาพ กราฟิก form XObject, annotation และช่องกรอกฟอร์ม',
    tryThis: [
      'หน้า 1: ชี้ข้อความภาษาไทย แล้วดูว่าแต่ละ glyph ใช้รหัส 2 ไบต์ (CID) และแปลงเป็น Unicode อย่างไร',
      'กด “แสดงสิ่งที่มองไม่เห็น” หน้า 1 มีข้อความสีขาวบนพื้นขาว และหน้า 2 มีข้อความ OCR ซ่อนอยู่บนรูปภาพ',
      'หน้า 3: ชี้ป้าย “FORM XOBJ” ทั้งสองอัน ทั้งคู่มาจาก stream เดียวกันที่ถูกเรียกด้วย Do สองครั้ง',
    ],
  },
  {
    name: 'showcase-objstm.pdf',
    url: objstmUrl,
    title: 'Object stream และ xref stream',
    about:
      'เนื้อหาเหมือน “รวมทุกองค์ประกอบ” แต่เก็บแบบ PDF 1.5 ขึ้นไป object 32 ตัวถูกเก็บรวมกันไว้ใน ObjStm obj 1 และ xref เป็น stream แทนตาราง object เหล่านี้จึงไม่มีบรรทัดอย่าง “14 0 obj” ของตัวเอง ไฟล์ทั่วไปมักบีบอัด ObjStm ด้วย แต่ไฟล์นี้ไม่ได้บีบอัด จึงยังอ่านได้ในไบต์ดิบ',
    tryThis: [
      'คลิกตัวอักษรสักตัว แล้วเลื่อนดูด้านล่างของแผงขวาบน จะเห็นเนื้อหาของ ObjStm obj 1 ต่อท้าย',
      'เปิด object tree → Revision 1 → xref stream แล้วดูรายการที่เขียนว่า ObjStm 1 [ลำดับ]',
      'เทียบกับ showcase.pdf: เลข object ไม่เหมือนกัน เพราะ qpdf จัดเลขใหม่',
    ],
  },
  {
    name: 'showcase-incremental.pdf',
    url: incrementalUrl,
    title: 'การแก้ไขแบบต่อท้ายไฟล์',
    about:
      'ไฟล์ที่ถูกแก้ไขด้วย incremental update ของเดิมยังอยู่ครบทุกไบต์ ส่วนที่แก้ถูกต่อท้ายเป็น revision 2 พร้อม xref ใหม่ที่ชี้กลับไปหาของเดิมด้วย /Prev',
    tryThis: [
      'เปิด object tree → Revision 2 → xref table จะเห็น obj 18, 23 และ 54 ถูกเขียนทับ และ obj 55 ถูกเพิ่มใหม่',
      'เปิด Revision 1 แล้วชี้ obj 23 ตัวเดิม ข้อมูลยังอยู่ในไฟล์ แต่ไม่ได้วาดอะไรบนหน้าแล้ว',
      'ดูท้ายหน้า 1 จะมีบรรทัดที่เพิ่มเข้ามาใน revision 2',
    ],
  },
  {
    name: 'showcase-broken-xref.pdf',
    url: brokenXrefUrl,
    title: 'xref เสียหาย',
    about:
      'ไฟล์ที่จงใจทำให้เสีย startxref ชี้ผิดไป 37 ไบต์ และ xref ของ obj 3 กับ obj 10 ก็ชี้ผิดตำแหน่ง โปรแกรมอ่าน PDF ต้องค้นหา object ทั้งไฟล์แล้วสร้าง xref ใหม่เอง',
    tryThis: [
      'เปิดแถบสีเหลืองด้านบนเพื่อดูว่าพบปัญหาอะไรบ้าง',
      'เปิด object tree → xref table แล้วหารายการที่ติดป้าย “ชี้ผิดตำแหน่ง”',
      'หน้ายังแสดงผลได้ตามปกติ เพราะ object ยังอยู่ครบ มีเพียงสารบัญที่ผิด',
    ],
  },
]
