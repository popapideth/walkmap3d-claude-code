/** The columns of the village Excel file, the same going in (tools/db-import.ts) and coming out. */
export const COLUMNS = {
  no: 'บ้านเลขที่',
  type: 'ประเภทบ้าน',
  seq: 'สมาชิกคนที่',
  name: 'ชื่อ-นามสกุล',
  age: 'อายุ',
  sex: 'เพศ',
  disease: 'โรคประจำตัว',
  disability: 'สถานะความพิการ',
} as const;
