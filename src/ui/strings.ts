// All Thai UI text lives here. PDF terms stay in English.
export const strings = {
  loading: 'กำลังโหลด…',
  objectTree: 'Object tree',
  toggleTree: 'แสดงหรือซ่อน object tree',
  page: 'หน้าที่แสดงผล',
  decodedStream: 'Content stream ที่ถอดรหัสแล้ว',
  rawBytes: 'ไบต์ดิบของไฟล์',
  notReady: 'ส่วนนี้ยังไม่พร้อมใช้งาน',
  breadcrumbIdle: 'เส้นทางจากรายการบนหน้าไปจนถึงไบต์ในไฟล์จะแสดงที่นี่',
  sampleFailed: 'โหลดไฟล์ตัวอย่างไม่สำเร็จ',
  pageFailed: 'แสดงผลหน้านี้ไม่สำเร็จ',
  inspectFailed: 'อ่านโครงสร้างไฟล์ไม่สำเร็จ',
  noHeader: 'ไม่พบ header ของ PDF',
  fileSize: (size: number) => `${size.toLocaleString('th-TH')} ไบต์`,
}
