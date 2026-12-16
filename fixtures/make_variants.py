#!/usr/bin/env python3
"""Make structural variants of showcase.pdf:
  showcase-objstm.pdf        objects packed into object streams + xref stream (made by qpdf, filters kept)
  showcase-incremental.pdf   showcase.pdf + one appended incremental update (revision 2)
  showcase-broken-xref.pdf   wrong startxref and two wrong xref offsets, so readers must rebuild the xref
"""
import json, re, subprocess, zlib, hashlib

base = open("showcase.pdf", "rb").read()
man = json.load(open("showcase.manifest.json"))
o = man["objects"]

# 1. object streams + xref stream ------------------------------------------------------------
subprocess.run(["qpdf", "--object-streams=generate", "--decode-level=none", "--compress-streams=n",
                "showcase.pdf", "showcase-objstm.pdf"], check=True)

# 2. incremental update ----------------------------------------------------------------------
def get_obj(num):
    m = re.search(rb"\n%d 0 obj\n(.*?)\nendobj\n" % num, base, re.S)
    return m.group(1)
size = int(re.search(rb"/Size (\d+)", base).group(1))
prev_xref = int(re.search(rb"startxref\n(\d+)\n%%EOF\n$", base).group(1))
ident = re.search(rb"/ID \[<([0-9A-F]+)>", base).group(1).decode()
p1, info, c1b = o["page1"], o["info"], o["page1_contents"][1]
new_annot = size                                 # brand-new object number
upd = {}
# page 1: same object number, new definition that adds /Annots
upd[p1] = get_obj(p1).replace(b"/Contents [", b"/Annots [%d 0 R]\n   /Contents [" % new_annot)
# page 1, content stream B: replaced, and now FlateDecode instead of ASCIIHexDecode
old_hex = re.search(rb"stream\n(.*?)\nendstream", get_obj(c1b), re.S).group(1).replace(b"\n", b"")
src = bytes.fromhex(old_hex.rstrip(b">").decode())
src += (b"% ---- added in revision 2 (incremental update) ----\n"
        b"BT /F2 12 Tf 0.75 0.1 0.1 rg 50 140 Td (Revision 2: this line was appended by an incremental update.) Tj ET\n"
        + f"BT /F1 8.5 Tf 0.35 g 50 126 Td (Objects {p1} (page), {c1b} (this stream) and {info} (/Info) were redefined; "
          f"object {new_annot} (annotation) is new.) Tj ET\n".encode())
comp = zlib.compress(src, 9)
upd[c1b] = b"<< /Length %d /Filter /FlateDecode >>\nstream\n" % len(comp) + comp + b"\nendstream"
upd[info] = (b"<< /Title (pdf-xray showcase, revision 2) /Subject (Fixture with many PDF component types)\n"
             b"   /Producer (hand-written build_showcase.py + make_variants.py) /CreationDate (D:20261217040000+07'00')\n"
             b"   /ModDate (D:20261217050000+07'00') >>")
upd[new_annot] = (b"<< /Type /Annot /Subtype /Text /Rect [470 132 490 152] /Name /Note /C [0.9 0.3 0.3] /Open false\n"
                  b"   /T (revision 2) /Contents (This annotation only exists in the incremental update.) >>")
out = bytearray(base)
offs = {}
for num in sorted(upd):
    offs[num] = len(out)
    out += b"%d 0 obj\n" % num + upd[num] + b"\nendobj\n"
xref = len(out)
out += b"xref\n"
nums = sorted(upd)
groups, start = [], nums[0]
for a, b in zip(nums, nums[1:] + [None]):           # contiguous subsections
    if b != a + 1:
        groups.append((start, a)); start = b
for s, e in groups:
    out += b"%d %d\n" % (s, e - s + 1)
    for n in range(s, e + 1): out += b"%010d 00000 n \n" % offs[n]
new_id = hashlib.md5(bytes(out)).hexdigest().upper()
out += (b"trailer\n<< /Size %d /Root %d 0 R /Info %d 0 R /Prev %d\n   /ID [<%s> <%s>] >>\nstartxref\n%d\n%%%%EOF\n"
        % (size + 1, o["catalog"], info, prev_xref, ident.encode(), new_id.encode(), xref))
open("showcase-incremental.pdf", "wb").write(out)
print("incremental: revision 2 starts at byte", len(base), "redefines", sorted(upd), "xref2 at", xref)

# 3. broken xref ------------------------------------------------------------------------------
bad = bytearray(base)
m = re.search(rb"startxref\n(\d+)\n", bad)
wrong = str(int(m.group(1)) - 37).encode()
bad[m.start(1):m.end(1)] = wrong.ljust(len(m.group(1)), b"\n")[:len(m.group(1))] if len(wrong) == len(m.group(1)) else wrong
for num in (3, 10):                                  # two xref rows now point at the wrong byte
    rows = list(re.finditer(rb"(\d{10}) (\d{5}) ([nf]) \n", bad[prev_xref:]))
    r = rows[num]
    pos = prev_xref + r.start(1)
    bad[pos:pos + 10] = b"%010d" % (int(r.group(1)) + 5)
open("showcase-broken-xref.pdf", "wb").write(bad)
print("broken: startxref", m.group(1).decode(), "->", wrong.decode(), "; rows 3 and 10 shifted by +5 bytes")
