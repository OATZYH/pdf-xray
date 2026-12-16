import { writeFileSync } from "node:fs";
export const CONTENT = [
  "q","1 0.9 0 rg","20 20 260 40 re f","Q","1 w","20 120 m 280 120 l S",
  "BT","/F1 28 Tf","24 136 Td","(Hello PDF) Tj","/F1 12 Tf","0 -96 Td","(PDFGEN demo) Tj","ET",
].join("\n");
const objs = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R\n   /MediaBox [0 0 300 180]\n   /Resources << /Font << /F1 4 0 R >> >>\n   /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1\n   /BaseFont /Helvetica >>",
  `<< /Length ${CONTENT.length} >>\nstream\n${CONTENT}\nendstream`,
];
let s = "%PDF-1.7\n"; const offsets = [];
objs.forEach((b,i)=>{ offsets.push(s.length); s += `${i+1} 0 obj\n${b}\nendobj\n`; });
const xrefAt = s.length;
s += `xref\n0 ${objs.length+1}\n0000000000 65535 f \n`;
for (const o of offsets) s += `${String(o).padStart(10,"0")} 00000 n \n`;
s += `trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
writeFileSync("sample.pdf", s, "latin1");
console.log("bytes", s.length, "content", CONTENT.length, "offsets", offsets, "xref", xrefAt);
