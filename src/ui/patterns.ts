import type { ExcerptRequest } from '../pdf/trace/excerpt.ts'

/**
 * One component of showcase.pdf: how it works, and what it looks like in the content stream
 * and in the raw file. The excerpts are read from the file when the tab opens, so they can't go stale.
 */
export type Pattern = {
  id: string
  title: string
  /** 1-based, as shown in the page switcher. */
  page: number
  about: string
  /** What to look for in the excerpts. */
  notice: string[]
  decoded: ExcerptRequest[]
  raw: ExcerptRequest[]
}

export type PatternGroup = { title: string; patterns: Pattern[] }

const decoded = (obj: number, find?: string, rows?: number): ExcerptRequest => ({ obj, view: 'decoded', find, rows })
const raw = (obj: number, rows?: number): ExcerptRequest => ({ obj, view: 'raw', rows })

export const patternGroups: PatternGroup[] = [
  {
    title: 'ข้อความ',
    patterns: [
      {
        id: 'tj',
        title: 'ข้อความธรรมดา (Tj)',
        page: 1,
        about:
          'ข้อความทุกบรรทัดอยู่ระหว่าง BT กับ ET เลือกฟอนต์ด้วย Tf กำหนดตำแหน่งด้วย Td แล้วแสดงด้วย Tj ฟอนต์อ้างอิงด้วยชื่อสั้น เช่น /F3 ซึ่งเชื่อมกับ object จริงผ่าน /Resources ของหน้า',
        notice: [
          'ข้อความอยู่ในวงเล็บ ( ) และอ่านได้ตรงๆ หลังถอดรหัส',
          '/F3 ใน content stream คือ obj 3 (Times-Roman) ตาม /Resources /Font ของ Page obj 18',
          'ในไฟล์ stream นี้ถูกบีบอัดด้วย FlateDecode จึงอ่านไม่ออกจนกว่าจะถอดรหัส',
        ],
        decoded: [decoded(22, 'BT\n/F3', 5)],
        raw: [raw(3), raw(22, 4)],
      },
      {
        id: 'tj-array',
        title: 'การจัดระยะตัวอักษร (TJ)',
        page: 1,
        about:
          'TJ รับ array ที่สลับระหว่างข้อความกับตัวเลข ตัวเลขเลื่อนตัวอักษรถัดไปเป็นหน่วย 1/1000 ของขนาดฟอนต์ ค่าบวกเลื่อนไปทางซ้าย (ชิดขึ้น) ค่าลบเลื่อนไปทางขวา',
        notice: ['(W) 80 (A) แปลว่า A ขยับเข้าหา W เป็น 80/1000 ของขนาดฟอนต์', '-250 ก่อน (A) ตัวที่สองสร้างช่องว่างระหว่างคำ ไม่ได้ใช้ตัวอักษรเว้นวรรค'],
        decoded: [decoded(22, '[(W) 80', 1)],
        raw: [],
      },
      {
        id: 'text-state',
        title: 'ระยะห่าง การยืด และการยกตัวอักษร (Tc Tw Tz Ts)',
        page: 1,
        about:
          'ค่าเหล่านี้เปลี่ยน “สถานะข้อความ” และมีผลกับข้อความถัดไปทั้งหมดจนกว่าจะตั้งใหม่ จึงมักเห็นการตั้งค่ากลับเป็น 0 หรือ 100 หลังใช้เสร็จ',
        notice: [
          'Tc เพิ่มระยะทุกตัวอักษร, Tw เพิ่มเฉพาะช่องว่าง, Tz ยืดแนวนอนเป็นเปอร์เซ็นต์',
          'ตัวยก mc² และตัวห้อย H₂O ทำด้วย Ts พร้อมเปลี่ยนขนาดฟอนต์ ไม่มีคำสั่ง “ตัวยก” โดยตรง',
          'T* ขึ้นบรรทัดใหม่ตามระยะที่ตั้งด้วย TL',
        ],
        decoded: [decoded(22, '3 Tc', 7)],
        raw: [],
      },
      {
        id: 'strings',
        title: 'การเขียนข้อความแบบ escape และแบบ hex',
        page: 1,
        about:
          'ในวงเล็บ ต้องใส่ \\ หน้า ( ) และ \\ เอง ส่วน \\101 คือรหัสฐานแปด หรือเขียนเป็น hex ในเครื่องหมาย < > ก็ได้ ทั้งสองแบบให้ไบต์เดียวกัน',
        notice: ['\\101\\102\\103 กลายเป็น ABC', '<48657820…> แต่ละคู่ตัวเลขคือ 1 ไบต์ 48 = H'],
        decoded: [decoded(22, '(Escapes', 2)],
        raw: [],
      },
      {
        id: 'render-mode',
        title: 'โหมดการวาดข้อความ (Tr)',
        page: 1,
        about: 'Tr เลือกว่าจะเติมสี ลากเส้นขอบ หรือทั้งสองอย่าง สีเติมตั้งด้วย rg และสีเส้นตั้งด้วย RG',
        notice: ['0 Tr เติมสี, 1 Tr เส้นขอบ, 2 Tr ทั้งคู่, 3 Tr ไม่วาดเลย (ใช้กับข้อความ OCR)', 'ต้องตั้งกลับเป็น 0 Tr ไม่อย่างนั้นข้อความถัดไปจะเป็นเส้นขอบด้วย'],
        decoded: [decoded(22, 'BT /F2 30 Tf', 3)],
        raw: [],
      },
      {
        id: 'rotated',
        title: 'ข้อความหมุน (cm)',
        page: 1,
        about:
          'ข้อความไม่มีคำสั่งหมุน แต่หมุนระบบพิกัดทั้งหมดด้วย cm แล้ววาดข้อความตามปกติ q และ Q คั่นไว้เพื่อให้การหมุนมีผลแค่ช่วงนี้',
        notice: ['0.866 0.5 -0.5 0.866 คือ cos 30° และ sin 30°', 'ตัวเลขสองตัวท้าย 390 470 คือจุดที่ย้ายไป'],
        decoded: [decoded(22, 'q 0.866', 3)],
        raw: [],
      },
    ],
  },
  {
    title: 'ฟอนต์',
    patterns: [
      {
        id: 'thai',
        title: 'ภาษาไทย (Type0 / Identity-H)',
        page: 1,
        about:
          'ฟอนต์ที่ฝังไว้ใช้รหัสตัวละ 2 ไบต์ (CID) ไม่ใช่ตัวอักษรตรงๆ ข้อความจึงเป็น hex อ่านไม่ออก ตารางใน /ToUnicode บอกว่าแต่ละรหัสคือตัวอักษรอะไร ทำให้ค้นหาและคัดลอกได้',
        notice: [
          '<0AAD> คือ 1 glyph ใช้ 2 ไบต์ ไม่ใช่ “ภ” โดยตรง',
          'สระและวรรณยุกต์ถูกจัดตำแหน่งทีละตัวด้วยตัวเลขใน TJ และ Ts',
          'obj 12 (Type0) ชี้ไปยัง obj 11 (CIDFont) และ /ToUnicode 10 0 R',
          'obj 23 ใช้ ASCIIHexDecode ไบต์ดิบจึงเป็นตัวอักษร hex ทั้งหมด',
        ],
        decoded: [decoded(23, 'BT /F7 22 Tf', 5)],
        raw: [raw(12), raw(23, 5)],
      },
      {
        id: 'type3',
        title: 'ฟอนต์ที่วาดเอง (Type3)',
        page: 1,
        about:
          'แต่ละ glyph ของ Type3 เป็น content stream ของตัวเอง ใน /CharProcs ข้อความ (ab) ใช้รหัส a และ b ซึ่ง /Differences แปลงเป็นชื่อ /star และ /diamond',
        notice: ['ใน content stream ดูเหมือนข้อความทั่วไป แต่สิ่งที่วาดคือรูปดาวและข้าวหลามตัด', 'obj 13 คือคำสั่งวาดรูปดาว ขึ้นต้นด้วย d1'],
        decoded: [decoded(23, 'BT /F8', 1)],
        raw: [raw(16), raw(13, 6)],
      },
      {
        id: 'hidden-text',
        title: 'ข้อความสีขาวบนพื้นขาว',
        page: 1,
        about: 'ข้อความนี้มีอยู่จริงและคัดลอกได้ แต่มองไม่เห็นเพราะใช้สีขาว (1 1 1 rg) บนหน้ากระดาษสีขาว',
        notice: ['ไม่มีอะไรบอกว่า “ซ่อน” มีเพียงสีที่ตั้งไว้', 'เปิด “แสดงสิ่งที่มองไม่เห็น” ในหน้าตรวจเพื่อดูกรอบของข้อความนี้'],
        decoded: [decoded(23, '1 1 1 rg 50 200', 1)],
        raw: [],
      },
    ],
  },
  {
    title: 'ตารางและสมการ',
    patterns: [
      {
        id: 'table',
        title: 'ตาราง',
        page: 2,
        about:
          'PDF ไม่มี object ที่เป็นตาราง ตารางคือสี่เหลี่ยมเติมสี (re f) เส้นตาราง (re S, m l S) และข้อความที่วางตำแหน่งตรงกับช่อง โปรแกรมที่ดึงตารางออกจาก PDF ต้องเดาโครงสร้างจากตำแหน่งเหล่านี้',
        notice: [
          're f เติมสีพื้นหลังแถว re S วาดกรอบรอบตาราง',
          'm … l S แต่ละคู่คือเส้นแบ่งแถวหรือคอลัมน์หนึ่งเส้น',
          'ข้อความในช่องมี Td ของตัวเอง ไม่ได้ผูกกับเส้นตาราง',
        ],
        decoded: [decoded(29, 'q 0.13 0.2 0.33 rg', 13)],
        raw: [],
      },
      {
        id: 'equation',
        title: 'สมการ',
        page: 2,
        about:
          'สมการคือข้อความหลายชิ้นวางตำแหน่งด้วย Td เส้นเศษส่วนเป็นสี่เหลี่ยมบางๆ (re f) เครื่องหมายพิเศษมาจากฟอนต์ Symbol และ /ActualText เก็บสมการแบบข้อความไว้สำหรับคัดลอก',
        notice: [
          'BDC … EMC ครอบสมการพร้อม /ActualText',
          'เครื่องหมายลบ ± และ √ ใช้ฟอนต์ /F6 (Symbol) ซึ่งรหัสไม่ตรงกับตัวอักษรปกติ',
          'ตัวยก ² ใช้ Ts เหมือนในหน้า 1',
        ],
        decoded: [decoded(29, '/Span << /ActualText <FEFF0078', 7)],
        raw: [raw(6)],
      },
    ],
  },
  {
    title: 'รูปภาพ',
    patterns: [
      {
        id: 'image',
        title: 'รูปภาพ (XObject + Do)',
        page: 2,
        about:
          'ข้อมูลรูปอยู่ใน object แยก content stream มีเพียง cm ที่กำหนดขนาดและตำแหน่ง แล้ว Do วาดรูป รูปภาพทุกรูปถูกวาดลงสี่เหลี่ยมขนาด 1×1 เสมอ cm จึงเป็นตัวกำหนดขนาดจริง',
        notice: [
          '200 0 0 125 50 335 cm คือกว้าง 200 สูง 125 มุมล่างซ้ายที่ (50, 335)',
          '/Im1 ชี้ไปยัง obj 24 ผ่าน /Resources /XObject',
          'obj 24 เป็น JPEG (DCTDecode) ข้อมูลรูปอยู่หลังคำว่า stream',
        ],
        decoded: [decoded(29, 'q 200 0 0 125 50 335 cm', 1)],
        raw: [raw(24, 5)],
      },
      {
        id: 'ocr',
        title: 'ข้อความ OCR บนรูปภาพ',
        page: 2,
        about:
          'ไฟล์สแกนมักมีข้อความที่ได้จาก OCR วางทับรูป โดยใช้ 3 Tr ซึ่งไม่วาดอะไรเลย ผู้อ่านจึงเห็นเพียงรูป แต่ยังค้นหาและคัดลอกข้อความได้',
        notice: ['3 Tr อยู่ก่อนข้อความ และ 0 Tr คืนค่าหลังจบ', 'ข้อความวางตำแหน่งให้ตรงกับรูปที่วาดก่อนหน้า'],
        decoded: [decoded(29, '3 Tr', 1)],
        raw: [],
      },
      {
        id: 'image-filters',
        title: 'รูปภาพหลายแบบการบีบอัด',
        page: 2,
        about: 'รูปภาพแต่ละรูปเลือก filter และ color space เองได้ ดูได้จาก dictionary ของ object รูปภาพ',
        notice: [
          'obj 26: FlateDecode กับ /Predictor 15 และมี /SMask สำหรับความโปร่งใส',
          'obj 27: LZWDecode กับ /Indexed ใช้ 4 สีจากตารางสี 2 บิตต่อจุด',
          'obj 28: /ImageMask true เป็นรูปขาวดำที่ระบายด้วยสีเติมปัจจุบัน',
        ],
        decoded: [decoded(29, 'q 80 0 0 80 275 360 cm', 6)],
        raw: [raw(26, 5), raw(27, 3), raw(28, 3)],
      },
      {
        id: 'inline-image',
        title: 'รูปภาพในบรรทัด (BI ID EI)',
        page: 2,
        about:
          'รูปเล็กๆ เขียนไว้ใน content stream ได้เลย โดยไม่ต้องมี object แยก BI เริ่ม dictionary แบบย่อ ID เริ่มข้อมูลรูป และ EI จบรูป',
        notice: [
          '/W /H /CS /BPC /F เป็นชื่อย่อของ /Width /Height /ColorSpace /BitsPerComponent /Filter',
          '/F /AHx คือ ASCIIHexDecode ข้อมูลรูปจึงเป็นตัวอักษร hex',
          'ไม่มี /Length จึงต้องหาคำว่า EI เพื่อรู้ว่าข้อมูลจบตรงไหน',
        ],
        decoded: [decoded(29, 'BI /W 8', 3)],
        raw: [],
      },
      {
        id: 'clip',
        title: 'การตัดขอบ (W n)',
        page: 2,
        about:
          'สร้าง path ก่อน แล้ว W n ใช้ path นั้นเป็นขอบเขตตัด ทุกอย่างที่วาดหลังจากนั้นจนถึง Q จะเห็นเฉพาะส่วนที่อยู่ในขอบเขต',
        notice: ['c สี่ครั้งต่อกันประกอบเป็นวงกลม', 'n คือจบ path โดยไม่วาด ใช้คู่กับ W เพื่อตัดอย่างเดียว'],
        decoded: [decoded(29, '% the photo again', 10)],
        raw: [],
      },
    ],
  },
  {
    title: 'กราฟิก',
    patterns: [
      {
        id: 'curves',
        title: 'เส้นโค้ง เส้นประ และปลายเส้น',
        page: 3,
        about: 'm ย้ายจุดเริ่ม c วาดเส้นโค้ง Bézier ด้วยจุดควบคุม 2 จุด d ตั้งรูปแบบเส้นประ และ J ตั้งรูปปลายเส้น',
        notice: ['c รับ 6 ตัวเลข: จุดควบคุม 2 จุด และจุดปลาย', '[8 4] 0 d คือเส้นยาว 8 เว้น 4', '0 J ปลายตัด 1 J ปลายมน 2 J ปลายเหลี่ยมยื่นออก'],
        decoded: [decoded(36, 'q 0.15 0.45 0.75 RG', 8)],
        raw: [],
      },
      {
        id: 'fill-rules',
        title: 'กฎการเติมสี (f กับ f*)',
        page: 3,
        about:
          'เมื่อ path ตัดกันเอง f กับ f* ตัดสินว่าจุดไหนอยู่ “ข้างใน” ต่างกัน ดาวที่วาดด้วย f* จึงมีรูตรงกลาง แม้ path จะเหมือนกันทุกจุด',
        notice: ['ดาวทั้งสองดวงมีจุดเหมือนกันทุกจุด ต่างกันแค่ f กับ f*', 'h ปิด path กลับไปจุดเริ่ม'],
        decoded: [decoded(36, '200.0 635.0 m', 14)],
        raw: [],
      },
      {
        id: 'transparency',
        title: 'ความโปร่งใส (ExtGState)',
        page: 3,
        about: 'ค่าที่ตั้งด้วยคำสั่งตรงๆ ไม่ได้ เช่นความโปร่งใส ต้องเก็บใน ExtGState object แล้วเรียกด้วย gs',
        notice: ['/GS1 gs ชี้ไปยัง obj 30', '/ca 0.55 คือความทึบของสีเติม /BM /Multiply คือวิธีผสมสีกับสิ่งที่อยู่ข้างใต้'],
        decoded: [decoded(36, 'q /GS1 gs', 2)],
        raw: [raw(30)],
      },
      {
        id: 'shading',
        title: 'การไล่สี (sh)',
        page: 3,
        about: 'sh ระบายการไล่สีเต็มพื้นที่ตัดปัจจุบัน จึงต้องตัดด้วย re W n ก่อน รายละเอียดสีอยู่ใน Shading object',
        notice: ['/ShadingType 2 คือไล่สีตามแนวเส้นตรง', '/C0 และ /C1 คือสีต้นและสีปลาย'],
        decoded: [decoded(36, '/Sh1 sh', 1)],
        raw: [raw(32)],
      },
    ],
  },
  {
    title: 'Form, annotation และ layer',
    patterns: [
      {
        id: 'form',
        title: 'Form XObject (ใช้ซ้ำได้)',
        page: 3,
        about:
          'Form XObject คือ content stream ที่เรียกใช้ซ้ำได้ เหมือนฟังก์ชัน หน้าเรียก /Badge สองครั้งด้วยขนาดต่างกัน และ /Badge เองก็เรียก /Dot ซ้อนอีกชั้น',
        notice: [
          'ทั้งสองครั้งใช้ obj 35 เดียวกัน ต่างกันแค่ cm',
          'obj 35 มี /BBox และ /Resources ของตัวเอง',
          'ไบต์ดิบของ obj 35 ถูกบีบอัดด้วย LZWDecode',
        ],
        decoded: [decoded(36, 'q 1 0 0 1 330 445 cm', 2), decoded(35, undefined, 6)],
        raw: [raw(35, 5)],
      },
      {
        id: 'annotations',
        title: 'Annotation',
        page: 3,
        about:
          'ลิงก์ โน้ต และกรอบสี่เหลี่ยมไม่ได้อยู่ใน content stream แต่อยู่ใน /Annots ของหน้า แต่ละตัวมี /Rect บอกตำแหน่ง และ /AP เก็บรูปลักษณ์เป็น form XObject',
        notice: [
          'obj 41 เป็นลิงก์ไปเว็บ /URI ไม่มีรูปลักษณ์ของตัวเอง',
          'obj 44 มี /AP << /N 37 0 R >> ซึ่งเป็น content stream สั้นๆ ที่วาดกรอบ',
          'content stream ของหน้ามีเพียงข้อความกำกับ ไม่มีตัว annotation',
        ],
        decoded: [decoded(37)],
        raw: [raw(41), raw(44)],
      },
      {
        id: 'fields',
        title: 'ช่องกรอกฟอร์ม (AcroForm)',
        page: 3,
        about:
          'ช่องกรอกเป็น annotation ชนิด /Widget ค่าที่กรอกอยู่ใน /V แต่สิ่งที่เห็นบนหน้ามาจาก /AP ช่องติ๊กมีรูปลักษณ์สองแบบคือ /Yes กับ /Off และ /AS เลือกว่าใช้แบบไหน',
        notice: ['obj 45: /FT /Tx คือช่องข้อความ ค่า (Sarun)', 'obj 46: /AS /Yes จึงแสดงเครื่องหมายถูกจาก obj 39', 'obj 38 วาดข้อความ Sarun ลงในช่อง'],
        decoded: [decoded(38)],
        raw: [raw(45), raw(46)],
      },
      {
        id: 'layer',
        title: 'Layer (optional content)',
        page: 3,
        about:
          'เนื้อหาระหว่าง /OC … BDC กับ EMC เป็นของ layer หนึ่ง ซึ่งเปิดหรือปิดได้ในโปรแกรมอ่าน /MC0 ชี้ไปยัง OCG object และ Catalog บอกว่า layer ไหนเปิดอยู่ตอนเริ่ม',
        notice: ['obj 33 คือ layer ชื่อ “Watermark layer”', 'Tm ตั้งทั้งตำแหน่งและการหมุนของคำว่า DRAFT ในคำสั่งเดียว', '/GS2 ทำให้ลายน้ำโปร่งใส'],
        decoded: [decoded(36, '/OC /MC0 BDC', 5)],
        raw: [raw(33)],
      },
    ],
  },
]
