import { strings } from './strings.ts'

/** Common operators, with an example of each. */
const OPERATORS: [operators: string, example: string, meaning: string][] = [
  ['q  Q', 'q … Q', 'บันทึกสถานะกราฟิก แล้วคืนค่าเดิม'],
  ['cm', '1 0 0 1 50 70 cm', 'ย้าย ย่อขยาย หรือหมุนระบบพิกัด'],
  ['BT  ET', 'BT … ET', 'เริ่มและจบส่วนข้อความ'],
  ['Tf', '/F1 28 Tf', 'เลือกฟอนต์ /F1 ขนาด 28'],
  ['Td', '24 136 Td', 'เลื่อนตำแหน่งเริ่มต้นของข้อความ'],
  ['Tj  TJ', '(Hello PDF) Tj', 'แสดงข้อความ'],
  ['rg', '1 0.9 0 rg', 'ตั้งสีเติมแบบ RGB'],
  ['re  f', '20 20 260 40 re f', 'สร้างสี่เหลี่ยม แล้วเติมสี'],
  ['m  l  S', '20 120 m 280 120 l S', 'ลากเส้นจากจุดหนึ่งไปอีกจุด'],
  ['Do', '/Im1 Do', 'วาดรูปภาพหรือ form XObject'],
]

/** A button that explains what a content stream is and where it comes from. */
export function ContentStreamHelp() {
  return (
    <>
      <button type="button" popoverTarget="content-stream-help">{strings.whatIsThis}</button>
      <div id="content-stream-help" className="help" popover="auto">
        <h2>Content stream คืออะไร</h2>
        <p>
          คือชุดคำสั่งสำหรับวาดหน้า PDF โปรแกรมอ่านจะทำตามทีละคำสั่งจากบนลงล่าง
          แต่ละคำสั่งเขียนค่าที่ใช้ (operand) ก่อน แล้วปิดท้ายด้วยชื่อคำสั่ง (operator) เช่น{' '}
          <code>(Hello PDF) Tj</code> คือ “แสดงข้อความ Hello PDF”
        </p>

        <h2>มาจากไหน</h2>
        <ol>
          <li>Page object มี <code>/Contents</code> ชี้ไปยัง stream object หนึ่งตัวหรือหลายตัว ถ้ามีหลายตัวจะอ่านต่อกันเป็นชุดเดียว</li>
          <li>ในไฟล์ ข้อมูลของ stream อยู่ระหว่าง <code>stream</code> กับ <code>endstream</code> และมักถูกบีบอัดด้วยวิธีที่ระบุใน <code>/Filter</code> เช่น FlateDecode</li>
          <li>แผงนี้แสดงข้อมูลที่ถอดรหัสแล้ว ส่วนแผง “{strings.rawBytes}” แสดงไบต์เดิมก่อนถอดรหัส</li>
        </ol>
        <p>
          form XObject และ annotation ก็มี content stream ของตัวเอง จึงอาจเห็นหลาย stream ในแผงนี้
          หัวข้อของแต่ละ stream บอกว่ามาจาก object ไหน
        </p>
        <p>ตัวเลขด้านซ้ายคือตำแหน่งใน stream ที่ถอดรหัสแล้ว ไม่ใช่ตำแหน่งในไฟล์</p>

        <h2>คำสั่งที่พบบ่อย</h2>
        <table>
          <thead>
            <tr><th>operator</th><th>ตัวอย่าง</th><th>ความหมาย</th></tr>
          </thead>
          <tbody>
            {OPERATORS.map(([operators, example, meaning]) => (
              <tr key={operators}><td><code>{operators}</code></td><td><code>{example}</code></td><td>{meaning}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="help-note">
          เมื่อปักหมุดรายการที่ใช้ object ใน object stream แผงนี้อาจแสดง object stream หรือ xref stream ต่อท้ายด้วย
          สองแบบนี้เก็บโครงสร้างของไฟล์ ไม่ใช่คำสั่งวาด
        </p>
      </div>
    </>
  )
}
