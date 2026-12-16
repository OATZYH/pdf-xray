#!/usr/bin/env python3
"""Hand-written generator for showcase.pdf: a fixture for pdf-xray.

Every object is written by hand so the decoded content streams stay readable.
Run:  python3 build_showcase.py  -> showcase.pdf (+ manifest printed to stdout)
"""
import base64, hashlib, io, math, sys, zlib
from fontTools.ttLib import TTFont
from fontTools import subset as ftsubset
import uharfbuzz as hb
from PIL import Image, ImageDraw

THAI_FONT = "/usr/share/fonts/truetype/freefont/FreeSerif.ttf"
LIB = "/usr/share/fonts/truetype/liberation/"
OUT = sys.argv[1] if len(sys.argv) > 1 else "showcase.pdf"
PAGE_W, PAGE_H = 595, 842

# --------------------------------------------------------------------------- encoders
def enc_flate(d): return zlib.compress(d, 9)
def enc_ahx(d):
    h = d.hex().upper()
    return ("\n".join(h[i:i + 64] for i in range(0, len(h), 64)) + ">").encode()
def enc_a85(d):
    a = base64.a85encode(d)
    return b"\n".join(a[i:i + 72] for i in range(0, len(a), 72)) + b"~>"
def enc_rl(d):
    out, i, n = bytearray(), 0, len(d)
    while i < n:
        j = i
        while j + 1 < n and d[j + 1] == d[i] and j - i < 127: j += 1
        if j > i:                               # repeat run of j-i+1 bytes
            out += bytes([257 - (j - i + 1), d[i]]); i = j + 1
        else:                                   # literal run
            k = i
            while k < n and k - i < 128 and not (k + 1 < n and d[k + 1] == d[k]): k += 1
            k = max(k, i + 1)
            out += bytes([k - i - 1]) + d[i:k]; i = k
    return bytes(out + b"\x80")
def enc_lzw(d):
    """LZW with EarlyChange 1 (the PDF default)."""
    bits, nbits = 0, 0
    out = bytearray()
    def emit(code, width):
        nonlocal bits, nbits
        bits = (bits << width) | code; nbits += width
        while nbits >= 8:
            nbits -= 8; out.append((bits >> nbits) & 0xFF)
    table = {bytes([i]): i for i in range(256)}
    nxt, width = 258, 9
    emit(256, width)
    w = b""
    for b in d:
        wc = w + bytes([b])
        if wc in table:
            w = wc; continue
        emit(table[w], width)
        table[wc] = nxt; nxt += 1
        if nxt + 1 >= (1 << width) and width < 12: width += 1
        if nxt >= 4093:
            emit(256, width); table = {bytes([i]): i for i in range(256)}; nxt, width = 258, 9
        w = bytes([b])
    if w:
        emit(table[w], width)
        nxt += 1
        if nxt + 1 >= (1 << width) and width < 12: width += 1
    emit(257, width)
    if nbits: out.append((bits << (8 - nbits)) & 0xFF)
    return bytes(out)
def dec_lzw(d):                                  # mirrors pdf.js, used to self-test enc_lzw
    pos, buf, nb = 0, 0, 0
    def read(w):
        nonlocal pos, buf, nb
        while nb < w:
            if pos >= len(d): return None
            buf = (buf << 8) | d[pos]; pos += 1; nb += 8
        nb -= w; return (buf >> nb) & ((1 << w) - 1)
    width, table, nxt, prev, out = 9, None, 258, None, bytearray()
    while True:
        c = read(width)
        if c is None or c == 257: break
        if c == 256:
            table = {i: bytes([i]) for i in range(256)}; nxt, width, prev = 258, 9, None; continue
        if c < nxt and c in table: seq = table[c]
        else: seq = prev + prev[:1]
        if prev is not None:
            table[nxt] = prev + seq[:1]; nxt += 1
            if (nxt + 1) & nxt == 0 and width < 12: width += 1
        out += seq; prev = seq
    return bytes(out)
ENC = {"FlateDecode": enc_flate, "ASCIIHexDecode": enc_ahx, "ASCII85Decode": enc_a85,
       "RunLengthDecode": enc_rl, "LZWDecode": enc_lzw}

# --------------------------------------------------------------------------- writer
class PDF:
    def __init__(self):
        self.objs, self.n = {}, 0
    def reserve(self):
        self.n += 1; return self.n
    def set(self, num, body):
        self.objs[num] = body if isinstance(body, bytes) else body.encode("latin-1")
        return num
    def add(self, body):
        return self.set(self.reserve(), body)
    def stream(self, dict_extra, data, filters=(), num=None, parms=None):
        raw = data if isinstance(data, bytes) else data.encode("latin-1")
        enc = raw
        for f in reversed(filters): enc = ENC[f](enc)   # first filter listed = applied last
        d = f"<< /Length {len(enc)}"
        if filters:
            d += " /Filter " + ("/" + filters[0] if len(filters) == 1 else "[" + " ".join("/" + f for f in filters) + "]")
        if parms: d += f" /DecodeParms {parms}"
        if dict_extra: d += " " + dict_extra
        d += " >>"
        body = d.encode("latin-1") + b"\nstream\n" + enc + b"\nendstream"
        num = num or self.reserve()
        return self.set(num, body)
    def write(self, path, root, info, free=()):
        out = bytearray(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
        offs = {}
        for num in sorted(self.objs):
            offs[num] = len(out)
            out += f"{num} 0 obj\n".encode() + self.objs[num] + b"\nendobj\n"
        size = self.n + 1
        ident = hashlib.md5(bytes(out)).hexdigest().upper()
        xref = len(out)
        free = sorted(free)
        chain = free + [0]                     # linked list of free objects, ends at 0
        out += f"xref\n0 {size}\n".encode()
        out += f"{chain[0]:010d} 65535 f \n".encode()
        for num in range(1, size):
            if num in free:
                out += f"{chain[chain.index(num) + 1]:010d} 00001 f \n".encode()
            else:
                out += f"{offs[num]:010d} 00000 n \n".encode()
        out += (f"trailer\n<< /Size {size} /Root {root} 0 R /Info {info} 0 R\n"
                f"   /ID [<{ident}> <{ident}>] >>\nstartxref\n{xref}\n%%EOF\n").encode()
        open(path, "wb").write(out)
        return offs, xref, len(out)

# --------------------------------------------------------------------------- metrics
class Metrics:
    """Widths of the Standard-14 fonts, taken from the metric-compatible Liberation fonts."""
    def __init__(self, path):
        f = TTFont(path); self.cmap = f.getBestCmap(); self.hmtx = f["hmtx"]; self.upem = f["head"].unitsPerEm
    def w(self, text, size):
        return sum(self.hmtx[self.cmap.get(ord(c), self.cmap[32])][0] for c in text) * size / self.upem
HELV, HELVB = Metrics(LIB + "LiberationSans-Regular.ttf"), Metrics(LIB + "LiberationSans-Bold.ttf")
TIMES, TIMESI = Metrics(LIB + "LiberationSerif-Regular.ttf"), Metrics(LIB + "LiberationSerif-Italic.ttf")
SYMBOL_W = {" ": 250, "-": 549, "\xb1": 549, "\xd6": 549, "S": 592, "=": 549, "+": 549, "(": 333, ")": 333}
def symw(t, size): return sum(SYMBOL_W[c] for c in t) * size / 1000

def pstr(s):
    """PDF literal string (WinAnsi) with escapes."""
    return "(" + s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ")"
def utf16(s):
    return "<FEFF" + s.encode("utf-16-be").hex().upper() + ">"
def circle(cx, cy, r):
    k = 0.5523 * r
    return (f"{cx + r:.2f} {cy:.2f} m\n"
            f"{cx + r:.2f} {cy + k:.2f} {cx + k:.2f} {cy + r:.2f} {cx:.2f} {cy + r:.2f} c\n"
            f"{cx - k:.2f} {cy + r:.2f} {cx - r:.2f} {cy + k:.2f} {cx - r:.2f} {cy:.2f} c\n"
            f"{cx - r:.2f} {cy - k:.2f} {cx - k:.2f} {cy - r:.2f} {cx:.2f} {cy - r:.2f} c\n"
            f"{cx + k:.2f} {cy - r:.2f} {cx + r:.2f} {cy - k:.2f} {cx + r:.2f} {cy:.2f} c\nh\n")
def star_pts(cx, cy, r_out, r_in, n=5):
    pts = []
    for i in range(2 * n):
        r = r_out if i % 2 == 0 else r_in
        a = math.pi / 2 + i * math.pi / n
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts
def poly(pts):
    s = f"{pts[0][0]:.1f} {pts[0][1]:.1f} m\n"
    s += "".join(f"{x:.1f} {y:.1f} l\n" for x, y in pts[1:])
    return s + "h\n"
def label(x, y, text, size=8.5):
    return f"BT /F1 {size} Tf 0.35 g {x} {y} Td {pstr(text)} Tj ET\n"
def heading(x, y, text, size=13):
    return f"BT /F2 {size} Tf 0.1 0.1 0.15 rg {x} {y} Td {pstr(text)} Tj ET\n"

pdf = PDF()
manifest = []
def note(page, what, where): manifest.append((page, what, where))

# --------------------------------------------------------------------------- fonts
F = {}
for key, base in [("F1", "Helvetica"), ("F2", "Helvetica-Bold"), ("F3", "Times-Roman"),
                  ("F4", "Times-Italic"), ("F5", "Courier")]:
    F[key] = pdf.add(f"<< /Type /Font /Subtype /Type1 /BaseFont /{base} /Encoding /WinAnsiEncoding >>")
F["F6"] = pdf.add("<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>")
F["ZaDb"] = pdf.add("<< /Type /Font /Subtype /Type1 /BaseFont /ZapfDingbats >>")

# --- Thai: Type0 / Identity-H / CIDFontType2, shaped with HarfBuzz, subset with fontTools
THAI_TEXT = "ภาษาไทย: สวัสดีครับ น้ำใจ ผู้ใหญ่ ปฏิทิน"
face = hb.Face(hb.Blob.from_file_path(THAI_FONT)); hbfont = hb.Font(face)
buf = hb.Buffer(); buf.add_codepoints([ord(c) for c in THAI_TEXT]); buf.guess_segment_properties()
hb.shape(hbfont, buf, {})
tt = TTFont(THAI_FONT); upem = tt["head"].unitsPerEm; assert upem == 1000
hmtx = tt["hmtx"]; order = tt.getGlyphOrder(); cmap = tt.getBestCmap()
gid_of = lambda cp: order.index(cmap[cp])
# (gid, x_advance, x_offset, y_offset, cluster) straight from HarfBuzz
glyphs = [[i.codepoint, p.x_advance, p.x_offset, p.y_offset, i.cluster]
          for i, p in zip(buf.glyph_infos, buf.glyph_positions)]
# HarfBuzz splits SARA AM (U+0E33) into NIKHAHIT + SARA AA so tone marks can sit above the nikhahit.
# One ToUnicode table cannot map that pair back to one character, so put the font's precomposed
# SARA AM glyph back where the SARA AA was and drop the NIKHAHIT. The tone mark keeps its raised position.
NIK, AA, AM = gid_of(0x0E4D), gid_of(0x0E32), gid_of(0x0E33)
clusters = sorted({g[4] for g in glyphs}) + [len(THAI_TEXT)]
for ci, cstart in enumerate(clusters[:-1]):
    if "\u0e33" in THAI_TEXT[cstart:clusters[ci + 1]]:
        cl = [g for g in glyphs if g[4] == cstart]
        nik = next(g for g in cl if g[0] == NIK); aa = next(g for g in cl if g[0] == AA)
        glyphs.remove(nik); aa[0] = AM
rev = {}
for cp, gname in cmap.items(): rev.setdefault(order.index(gname), cp)
gids = sorted({g[0] for g in glyphs})
# ToUnicode: each glyph maps to its own character; a glyph outside the cmap takes the cluster's leftover text
tounicode = {}
for ci, cstart in enumerate(clusters[:-1]):
    chars = THAI_TEXT[cstart:clusters[ci + 1]]
    gl = [g[0] for g in glyphs if g[4] == cstart]
    left = list(chars); assign = {}
    for g in gl:
        c = chr(rev[g]) if g in rev else None
        if c in left: assign[g] = c; left.remove(c)
    spare = [g for g in gl if g not in assign]
    if left:
        assert spare, f"cluster {chars!r} needs an ActualText span"
        assign[spare[0]] = "".join(left)
    for g, s in assign.items():
        assert tounicode.setdefault(g, s) == s, f"glyph {g} maps to two strings"
assert all(g in tounicode for g in gids)
opts = ftsubset.Options(); opts.retain_gids = True; opts.notdef_outline = True
opts.layout_features = []; opts.drop_tables += ["GSUB", "GPOS", "GDEF", "kern", "FFTM"]
opts.name_IDs = [1, 2, 4, 6]
sub = ftsubset.Subsetter(opts); sub.populate(gids=gids); sub_font = TTFont(THAI_FONT); sub.subset(sub_font)
bio = io.BytesIO(); sub_font.save(bio); ttf = bio.getvalue()
fontfile = pdf.stream(f"/Length1 {len(ttf)}", ttf, ["FlateDecode"])
head, hhea = tt["head"], tt["hhea"]
os2 = tt["OS/2"]
fdesc = pdf.add(f"<< /Type /FontDescriptor /FontName /PDFXRY+FreeSerif /Flags 6\n"
                f"   /FontBBox [{head.xMin} {head.yMin} {head.xMax} {head.yMax}] /ItalicAngle 0\n"
                f"   /Ascent {hhea.ascent} /Descent {hhea.descent} /CapHeight {getattr(os2, 'sCapHeight', 662) or 662}\n"
                f"   /StemV 80 /FontFile2 {fontfile} 0 R >>")
W = " ".join(f"{g} [{hmtx[order[g]][0]}]" for g in gids)
cmap_lines = "\n".join(f"<{g:04X}> <{tounicode[g].encode('utf-16-be').hex().upper()}>" for g in gids)
tu = pdf.stream("", "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n"
                "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n"
                "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n"
                "1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n"
                f"{len(gids)} beginbfchar\n{cmap_lines}\nendbfchar\n"
                "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n", ["FlateDecode"])
cidfont = pdf.add(f"<< /Type /Font /Subtype /CIDFontType2 /BaseFont /PDFXRY+FreeSerif\n"
                  f"   /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>\n"
                  f"   /FontDescriptor {fdesc} 0 R /CIDToGIDMap /Identity /DW 1000\n   /W [{W}] >>")
F["F7"] = pdf.add(f"<< /Type /Font /Subtype /Type0 /BaseFont /PDFXRY+FreeSerif /Encoding /Identity-H\n"
                  f"   /DescendantFonts [{cidfont} 0 R] /ToUnicode {tu} 0 R >>")

def thai_ops(size):
    """TJ arrays reproducing HarfBuzz positions; Ts carries vertical mark offsets."""
    ops, cur, pen, arr, cur_ts = [], 0, 0, [], 0
    def flush():
        if arr: ops.append("[" + " ".join(arr) + "] TJ")
    for g, x_adv, x_off, y_off, _ in glyphs:
        want_x, ts = pen + x_off, y_off * size / 1000
        if ts != cur_ts:
            flush(); arr = []; ops.append(f"{ts:g} Ts"); cur_ts = ts
        adj = want_x - cur
        if adj: arr.append(str(-adj))
        arr.append(f"<{g:04X}>")
        cur = want_x + hmtx[order[g]][0]; pen += x_adv
    flush()
    if cur_ts: ops.append("0 Ts")
    return "\n".join(ops), pen * size / 1000

# --- Type3 font: two glyphs drawn by their own content streams
st = star_pts(500, 450, 480, 200)
star_proc = pdf.stream("", "1000 0 0 -50 1000 950 d1\n% d1: uncoloured glyph, uses the text fill colour\n" + poly(st) + "f\n")
diamond_proc = pdf.stream("", "1000 0 50 -50 950 950 d1\n500 950 m 950 450 l 500 -50 l 50 450 l h\n"
                          "500 750 m 250 450 l 500 150 l 750 450 l h\nf*\n")
t3_tu = pdf.stream("", "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n"
                   "/CMapName /T3-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n"
                   "2 beginbfchar\n<61> <2605>\n<62> <25C6>\nendbfchar\nendcmap\n"
                   "CMapName currentdict /CMap defineresource pop\nend\nend\n")
F["F8"] = pdf.add(f"<< /Type /Font /Subtype /Type3 /FontBBox [0 -50 1000 950]\n"
                  f"   /FontMatrix [0.001 0 0 0.001 0 0]\n"
                  f"   /CharProcs << /star {star_proc} 0 R /diamond {diamond_proc} 0 R >>\n"
                  f"   /Encoding << /Type /Encoding /Differences [97 /star /diamond] >>\n"
                  f"   /FirstChar 97 /LastChar 98 /Widths [1000 1000] /Resources << >>\n"
                  f"   /ToUnicode {t3_tu} 0 R >>")

def fontres(*keys): return "/Font << " + " ".join(f"/{k} {F[k]} 0 R" for k in keys) + " >>"

# --------------------------------------------------------------------------- page objects (reserved early)
pages_num = pdf.reserve()
p1, p2, p3 = pdf.reserve(), pdf.reserve(), pdf.reserve()
FREE_OBJ = pdf.reserve()        # never written: becomes a free entry in the xref table

# =========================================================================== PAGE 1: text & fonts
c1 = ["% Page 1, part A (FlateDecode): text-state operators\n",
      heading(50, 790, "1. Text and fonts", 22),
      label(50, 770, "Each line uses one text operator. Hover a glyph to find its bytes."),
      "BT\n/F3 13 Tf\n24 TL\n50 735 Td\n",
      "(Tj: plain text shown in Times-Roman, a Standard-14 font) Tj\n",
      "T*\n(TJ kerning: ) Tj\n[(W) 80 (A) 60 (V) 50 (E) -250 (A) 100 (V) 90 (A) 90 (T) 70 (A) 40 (R)] TJ\n",
      "T*\n3 Tc (Tc 3: character spacing) Tj 0 Tc\n",
      "T*\n12 Tw (Tw 12: word spacing only stretches spaces) Tj 0 Tw\n",
      "T*\n160 Tz (Tz 160: horizontal scaling) Tj 100 Tz\n",
      "T*\n(Ts rise: E = mc) Tj /F3 8 Tf 6 Ts (2) Tj /F3 13 Tf 0 Ts (    and H) Tj /F3 8 Tf -3 Ts (2) Tj /F3 13 Tf 0 Ts (O) Tj\n",
      "(Line shown by the ' operator: move to next line, then show) '\n",
      "4 1 (Line shown by the \" operator: sets Tw 4 and Tc 1 first) \"\n",
      "0 0 (reset) \"\n" if False else "",
      "ET\n",
      "% literal string escapes and a hex string\n",
      "BT /F5 11 Tf 0 Tc 0 Tw 50 545 Td\n",
      "(Escapes: \\(paren\\) \\\\backslash \\101\\102\\103 = octal ABC) Tj\n",
      "0 -18 Td <48657820737472696E673A203C34383635373833453E> Tj\nET\n",
      "% text rendering modes\n",
      "BT /F2 30 Tf 50 480 Td 0.15 0.3 0.7 rg 0.85 0.1 0.1 RG 1 w\n",
      "0 Tr (Fill) Tj 95 0 Td 1 Tr (Stroke) Tj 130 0 Td 2 Tr (Both) Tj 0 Tr\nET\n",
      "% note: Td moves relative to the START of the current line, not the pen position\n",
      label(50, 465, "Tr 0 fill, Tr 1 stroke, Tr 2 fill + stroke"),
      "% rotated text through the CTM\n",
      "q 0.866 0.5 -0.5 0.866 390 470 cm\nBT /F4 15 Tf 0.6 0.1 0.5 rg 0 0 Td (Rotated 30\\260 via cm) Tj ET\nQ\n"]
note(1, "Standard-14 fonts (Helvetica, Helvetica-Bold, Times-Roman, Times-Italic, Courier)", "Type1, WinAnsiEncoding")
note(1, "Text operators Tj, TJ (kerning), ', \"", "content stream A")
note(1, "Text state Tc, Tw, Tz, Ts, TL, Tr 0/1/2", "content stream A")
note(1, "Literal string escapes \\( \\) \\\\ \\101 and a hex string <...>", "content stream A")
note(1, "Rotated text via cm", "content stream A")
c1a = pdf.stream("", "".join(c1), ["FlateDecode"])

thai, thai_w = thai_ops(22)
c1b_src = ("% Page 1, part B (ASCIIHexDecode): embedded fonts\n"
           + heading(50, 420, "Embedded Thai font: Type0 / Identity-H / CIDFontType2 + ToUnicode")
           + f"BT /F7 22 Tf 50 385 Td\n{thai}\nET\n"
           + label(50, 365, "Shaped with HarfBuzz. Mark positions use TJ adjustments and Ts. Copy/search works via ToUnicode.")
           + label(50, 353, "Font: FreeSerif subset (glyph IDs kept, so CIDToGIDMap /Identity).")
           + heading(50, 315, "Type3 font: each glyph is its own content stream (d1)")
           + "BT /F8 26 Tf 50 278 Td 0.9 0.6 0 rg (aa) Tj 0.2 0.4 0.8 rg (b) Tj 0.8 0.2 0.3 rg (ab) Tj ET\n"
           + label(50, 262, "Codes 'a' and 'b' map to /star and /diamond through /Differences. ToUnicode gives U+2605 and U+25C6.")
           + heading(50, 225, "Hidden text")
           + "BT /F3 12 Tf 1 1 1 rg 50 200 Td (White text on a white page: invisible but still in the text layer) Tj ET\n"
           + label(50, 188, "Select the empty area above: the line is white on white (rg 1 1 1).")
           + "% a bare comment line to test the lexer\n")
note(1, "Thai text in an embedded subset TrueType font (Type0, Identity-H, ToUnicode)", "content stream B")
note(1, "Type3 font with two glyph procedures (star, diamond)", "content stream B")
note(1, "White-on-white hidden text", "content stream B")
note(1, "Page /Contents is an ARRAY of two streams: Flate + ASCIIHex", "page 1")
c1b = pdf.stream("", c1b_src, ["ASCIIHexDecode"])
pdf.set(p1, f"<< /Type /Page /Parent {pages_num} 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}]\n"
            f"   /Resources << {fontres('F1', 'F2', 'F3', 'F4', 'F5', 'F7', 'F8')} >>\n"
            f"   /Contents [{c1a} 0 R {c1b} 0 R] >>")

# =========================================================================== PAGE 2: table, equation, images
# --- images
def rgb_bytes(img): return img.convert("RGB").tobytes()
photo = Image.new("RGB", (240, 150))
dr = ImageDraw.Draw(photo)
for y in range(150):
    dr.line([(0, y), (240, y)], fill=(int(60 + y * 0.9), int(120 + y * 0.6), int(220 - y * 0.4)))
dr.ellipse([170, 18, 210, 58], fill=(255, 214, 90))
dr.polygon([(0, 150), (70, 60), (130, 150)], fill=(70, 90, 110))
dr.polygon([(80, 150), (160, 45), (240, 150)], fill=(50, 70, 90))
dr.polygon([(145, 65), (160, 45), (175, 65), (160, 72)], fill=(240, 245, 250))
jb = io.BytesIO(); photo.save(jb, "JPEG", quality=82); jpeg = jb.getvalue()
im_jpeg = pdf.stream("/Type /XObject /Subtype /Image /Width 240 /Height 150 /ColorSpace /DeviceRGB "
                     "/BitsPerComponent 8 /Filter /DCTDecode".replace(" /Filter /DCTDecode", ""), b"", [])
# DCTDecode is not re-encoded by us: write the JPEG bytes as-is
pdf.set(im_jpeg, f"<< /Length {len(jpeg)} /Filter /DCTDecode /Type /XObject /Subtype /Image /Width 240 /Height 150\n"
                 f"   /ColorSpace /DeviceRGB /BitsPerComponent 8 >>\nstream\n".encode() + jpeg + b"\nendstream")

# RGB + soft mask, Flate with PNG predictors (rows alternate Sub and Up)
S = 64
icon_rgb, icon_a = bytearray(), bytearray()
for y in range(S):
    for x in range(S):
        dx, dy = x - 31.5, y - 31.5; r = math.hypot(dx, dy)
        icon_rgb += bytes([int(40 + 3 * x), int(160 - y), int(90 + 2 * y)])
        icon_a.append(max(0, min(255, int((30 - r) * 40))))
def png_predict(data, row, bpp):
    out, prev = bytearray(), bytes(row)
    for i in range(0, len(data), row):
        cur = data[i:i + row]; t = 1 if (i // row) % 2 == 0 else 2
        out.append(t)
        for j in range(row):
            left = cur[j - bpp] if j >= bpp else 0
            out.append((cur[j] - (left if t == 1 else prev[j])) & 0xFF)
        prev = cur
    return bytes(out)
smask = pdf.stream(f"/Type /XObject /Subtype /Image /Width {S} /Height {S} /ColorSpace /DeviceGray /BitsPerComponent 8",
                   bytes(icon_a), ["FlateDecode"])
icon_pred = png_predict(bytes(icon_rgb), S * 3, 3)
im_icon = pdf.num_icon = pdf.reserve()
pdf.set(im_icon, f"<< /Length {len(zlib.compress(icon_pred, 9))} /Filter /FlateDecode\n"
                 f"   /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns {S} >>\n"
                 f"   /Type /XObject /Subtype /Image /Width {S} /Height {S} /ColorSpace /DeviceRGB\n"
                 f"   /BitsPerComponent 8 /SMask {smask} 0 R >>\nstream\n".encode()
        + zlib.compress(icon_pred, 9) + b"\nendstream")

# Indexed colour, 2 bits per pixel, LZW
art = ["................", "....111111......", "...12222221.....", "..1222222221....",
       "..1232222321....", "..1222222221....", "..1222222221....", "..1223333221....",
       "..1222332221....", "...12222221.....", "....111111......", "......11........",
       ".....1221.......", "....122221......", "...12222221.....", "................"]
pal = {".": 0, "1": 1, "2": 2, "3": 3}
packed = bytearray()
for row in reversed(art[::-1]):           # PDF images are top row first
    bits = [pal[c] for c in row]
    for i in range(0, 16, 4):
        packed.append(bits[i] << 6 | bits[i + 1] << 4 | bits[i + 2] << 2 | bits[i + 3])
assert dec_lzw(enc_lzw(bytes(packed))) == bytes(packed)
im_idx = pdf.stream("/Type /XObject /Subtype /Image /Width 16 /Height 16 /BitsPerComponent 2 /Interpolate false\n"
                    "   /ColorSpace [/Indexed /DeviceRGB 3 <F4F1E6 1F2A44 F2B33D C8442F>]", bytes(packed), ["LZWDecode"])

# Stencil mask (1 bit), RunLength
H = 32
mask_rows = bytearray()
for y in range(H):
    bits = 0
    for x in range(H):
        u, v = (x - 15.5) / 13, (15.5 - y) / 13 + 0.25
        inside = (u * u + v * v - 1) ** 3 - u * u * v ** 3 <= 0
        bits = (bits << 1) | (0 if inside else 1)       # 0 = paint (default /Decode [0 1])
    mask_rows += bits.to_bytes(4, "big")
im_mask = pdf.stream(f"/Type /XObject /Subtype /Image /Width {H} /Height {H} /ImageMask true /BitsPerComponent 1",
                     bytes(mask_rows), ["RunLengthDecode"])
note(2, "JPEG image XObject (DCTDecode) with an invisible OCR text layer (Tr 3) on top", "/Im1")
note(2, "RGB image with soft mask (/SMask), FlateDecode + PNG predictors 15 (Sub/Up rows)", "/Im2")
note(2, "Indexed colour image, 2 bits per pixel, LZWDecode", "/Im3")
note(2, "Stencil image mask (/ImageMask true), RunLengthDecode, painted with the fill colour", "/Im4")
note(2, "Inline image BI ... ID ... EI with abbreviated keys and /AHx filter", "content stream")
note(2, "Image clipped by a circular path (W n)", "content stream")

# --- table
cols = [("Component", 120), ("Operators", 170), ("Example in a stream", 205)]
rows = [("Text show", "Tj  TJ  '  \"", "(Hello) Tj"),
        ("Path construction", "m  l  c  re  h", "20 20 m 80 20 l"),
        ("Path painting", "S  f  f*  B  n", "0 0 50 50 re f"),
        ("XObject / image", "Do   BI ID EI", "/Im1 Do")]
x0, ytop, rh = 50, 742, 22
tbl = ["% table: fills (re f), grid (re S / m l S) and cell text (Tj)\n",
       heading(50, 790, "2. Table, equations and images", 22),
       label(50, 770, "The table is ordinary paths and text: there is no 'table' object in PDF."),
       "q 0.13 0.2 0.33 rg " + f"{x0} {ytop - rh} 495 {rh} re f Q\n"]
for i in range(len(rows)):
    if i % 2 == 1:
        tbl.append(f"q 0.93 0.95 0.98 rg {x0} {ytop - rh * (i + 2)} 495 {rh} re f Q\n")
tbl.append(f"q 0.6 0.65 0.75 RG 0.6 w {x0} {ytop - rh * 5} 495 {rh * 5} re S\n")
for i in range(1, 5):
    tbl.append(f"{x0} {ytop - rh * i} m {x0 + 495} {ytop - rh * i} l S\n")
cx = x0
for _, w in cols[:-1]:
    cx += w; tbl.append(f"{cx} {ytop} m {cx} {ytop - rh * 5} l S\n")
tbl.append("Q\n")
cx = x0
for name, w in cols:
    tbl.append(f"BT /F2 10 Tf 1 1 1 rg {cx + 8} {ytop - 15} Td {pstr(name)} Tj ET\n"); cx += w
for r, row in enumerate(rows):
    cx = x0
    for c, (val, (_, w)) in enumerate(zip(row, cols)):
        font = "/F5 9.5" if c else "/F1 10"
        tbl.append(f"BT {font} Tf 0.1 0.1 0.15 rg {cx + 8} {ytop - rh * (r + 1) - 15} Td {pstr(val)} Tj ET\n"); cx += w
note(2, "Table built from filled rects, stroked grid lines and cell text", "content stream")

# --- equations, wrapped in marked content with /ActualText
def frac_layout(parts):
    """parts: list of (fontkey, size, text, rise). Returns (ops, width)."""
    ops, w = [], 0
    for fk, size, text, rise in parts:
        ops.append(f"/{fk} {size} Tf {rise} Ts {pstr(text)} Tj")
        w += symw(text, size) if fk == "F6" else (TIMESI if fk == "F4" else TIMES).w(text, size)
    return " ".join(ops) + " 0 Ts", w
ey = 562
num_ops, num_w = frac_layout([("F6", 15, "-", 0), ("F4", 15, "b", 0), ("F6", 15, " \xb1 ", 0)])
rad_x_rel = num_w
rad_ops, rad_w = frac_layout([("F6", 15, "\xd6", 0)])
in_ops, in_w = frac_layout([("F4", 15, "b", 0), ("F3", 9, "2", 6), ("F6", 15, " - ", 0), ("F3", 15, "4", 0), ("F4", 15, "ac", 0)])
total = num_w + rad_w + in_w
den_ops, den_w = frac_layout([("F3", 15, "2", 0), ("F4", 15, "a", 0)])
lhs_ops, lhs_w = frac_layout([("F4", 17, "x", 0), ("F3", 17, " = ", 0)])
fx = 70 + lhs_w
eq = ["% quadratic formula: text runs, a fraction bar (re f) and a radical overline (m l S)\n",
      heading(50, 605, "Equations"),
      f"/Span << /ActualText {utf16('x = (−b ± √(b² − 4ac)) / 2a')} >> BDC\n",
      f"BT 0.1 0.1 0.15 rg 70 {ey - 5} Td {lhs_ops} ET\n",
      f"BT {fx:.2f} {ey + 9} Td {num_ops} {rad_ops} {in_ops} ET\n",
      f"q 0.1 0.1 0.15 RG 0.7 w {fx + num_w + rad_w - 1:.2f} {ey + 24:.2f} m {fx + total + 1:.2f} {ey + 24:.2f} l S Q\n",
      f"q 0.1 0.1 0.15 rg {fx:.2f} {ey + 2:.2f} {total:.2f} 0.8 re f Q\n",
      f"BT {fx + (total - den_w) / 2:.2f} {ey - 16} Td {den_ops} ET\n",
      "EMC\n"]
sx = 340
sig_ops, sig_w = frac_layout([("F6", 30, "S", 0)])
eq += ["% sum with limits: Symbol font Sigma, small limits placed with Td\n",
       f"/Span << /ActualText {utf16('Σ_{i=1}^{n} i = n(n+1)/2')} >> BDC\n",
       f"BT 0.1 0.1 0.15 rg {sx} {ey - 8} Td {sig_ops} ET\n",
       f"BT /F4 10 Tf {sx + sig_w / 2 - 3:.2f} {ey + 22} Td (n) Tj ET\n",
       f"BT /F4 10 Tf {sx + sig_w / 2 - 9:.2f} {ey - 20} Td (i) Tj /F3 10 Tf (=1) Tj ET\n"]
r_ops, r_w = frac_layout([("F4", 17, "i", 0), ("F3", 17, " = ", 0)])
n_ops, n_w = frac_layout([("F4", 15, "n", 0), ("F3", 15, "(", 0), ("F4", 15, "n", 0), ("F3", 15, "+1)", 0)])
fx2 = sx + sig_w + 6 + r_w
eq += [f"BT {sx + sig_w + 6:.2f} {ey - 5} Td {r_ops} ET\n",
       f"BT {fx2:.2f} {ey + 9} Td {n_ops} ET\n",
       f"q 0.1 0.1 0.15 rg {fx2:.2f} {ey + 2:.2f} {n_w:.2f} 0.8 re f Q\n",
       f"BT /F3 15 Tf {fx2 + n_w / 2 - 4:.2f} {ey - 16} Td (2) Tj ET\n",
       "EMC\n",
       label(50, 522, "Symbol font for minus, plus-minus, radical and Sigma. /ActualText gives copy/paste a clean formula.")]
note(2, "Equations: Times-Italic + Symbol font, superscript via Ts, fraction bars and radical overline as paths", "content stream")
note(2, "Marked content /Span << /ActualText (UTF-16BE) >> BDC ... EMC", "content stream")

# --- image placements
im = ["% images\n", heading(50, 490, "Images")]
im.append("q 200 0 0 125 50 335 cm /Im1 Do Q\n")
im.append("BT /F1 11 Tf 3 Tr 60 380 Td (Mountain photo: invisible OCR text layer, Tr 3) Tj 0 Tr ET\n")
im.append(label(50, 320, "JPEG (DCTDecode) + hidden OCR text"))
im.append("q 80 0 0 80 275 360 cm /Im2 Do Q\n" + label(270, 320, "RGB + SMask, predictor"))
im.append("q 80 0 0 80 380 360 cm /Im3 Do Q\n" + label(375, 320, "Indexed, 2 bpc, LZW"))
im.append("q 0.85 0.15 0.25 rg 70 0 0 70 475 365 cm /Im4 Do Q\n" + label(470, 320, "Stencil mask, RunLength"))
checker = bytes((0x30 if (x + y) % 2 else 0xD0) for y in range(8) for x in range(8))
im.append("% inline image: abbreviated keys /W /H /CS /BPC /F, data after ID\n"
          "q 80 0 0 80 60 200 cm\nBI /W 8 /H 8 /CS /G /BPC 8 /F /AHx\nID " + checker.hex().upper() + ">\nEI\nQ\n")
im.append(label(50, 175, "Inline image (BI / ID / EI)"))
im.append("% the photo again, clipped to a circle\nq\n" + circle(250, 245, 55) + "W n\n176 0 0 110 162 190 cm /Im1 Do\nQ\n")
im.append(label(200, 175, "Same JPEG, clipped (W n)"))
im.append("q 0.25 0.3 0.4 RG 0.5 w [3 2] 0 d " + circle(250, 245, 55) + "S Q\n")
c2 = pdf.stream("", "% Page 2 (FlateDecode)\n" + "".join(tbl) + "".join(eq) + "".join(im), ["FlateDecode"])
pdf.set(p2, f"<< /Type /Page /Parent {pages_num} 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}]\n"
            f"   /Resources << {fontres('F1', 'F2', 'F3', 'F4', 'F5', 'F6')}\n"
            f"      /XObject << /Im1 {im_jpeg} 0 R /Im2 {im_icon} 0 R /Im3 {im_idx} 0 R /Im4 {im_mask} 0 R >> >>\n"
            f"   /Contents {c2} 0 R >>")

# =========================================================================== PAGE 3: graphics, forms, annotations, layers
gs1 = pdf.add("<< /Type /ExtGState /ca 0.55 /CA 0.55 /BM /Multiply >>")
gs2 = pdf.add("<< /Type /ExtGState /ca 0.12 >>")
shade = pdf.add("<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [50 0 290 0] /Extend [true true]\n"
                "   /Function << /FunctionType 2 /Domain [0 1] /C0 [0.1 0.45 0.9] /C1 [0.95 0.35 0.55] /N 1 >> >>")
ocg = pdf.add("<< /Type /OCG /Name (Watermark layer) >>")
dot = pdf.stream("/Type /XObject /Subtype /Form /BBox [0 0 20 20]",
                 "% nested form XObject: a dot\n0.95 0.75 0.2 rg\n" + circle(10, 10, 9) + "f\n", ["FlateDecode"])
badge = pdf.stream(f"/Type /XObject /Subtype /Form /BBox [0 0 130 50]\n"
                   f"   /Resources << /XObject << /Dot {dot} 0 R >> /Font << /F2 {F['F2']} 0 R >> >>",
                   "% form XObject: drawn once here, painted twice on the page with Do\n"
                   "0.13 0.2 0.33 rg\n8 0 m 122 0 l 126.4 0 130 3.6 130 8 c 130 42 l 130 46.4 126.4 50 122 50 c\n"
                   "8 50 l 3.6 50 0 46.4 0 42 c 0 8 l 0 3.6 3.6 0 8 0 c h f\n"
                   "BT /F2 15 Tf 1 1 1 rg 14 18 Td (FORM XOBJ) Tj ET\n"
                   "q 1 0 0 1 104 27 cm /Dot Do Q\n", ["LZWDecode"])
note(3, "Form XObject (LZWDecode) used twice, with a nested form XObject inside", "/Badge, /Dot")

g = ["% Page 3 (ASCII85Decode + FlateDecode): vector graphics\n",
     heading(50, 790, "3. Graphics, forms, annotations and layers", 22),
     heading(50, 755, "Curves, dashes, caps and joins", 11),
     "q 0.15 0.45 0.75 RG 2.5 w\n50 715 m 90 755 130 675 170 715 c 210 755 250 675 290 715 c S Q\n",
     label(50, 690, "Bezier curves (c)"),
     "q 0.2 0.2 0.25 RG 3 w\n[8 4] 0 d 330 740 m 540 740 l S\n[2 3] 0 d 330 728 m 540 728 l S\n[12 3 2 3] 0 d 330 716 m 540 716 l S\nQ\n",
     "q 0.85 0.3 0.2 RG 10 w 0 J 340 700 m 380 700 l S 1 J 420 700 m 460 700 l S 2 J 500 700 m 535 700 l S Q\n",
     label(330, 680, "Dash patterns (d), line caps 0 / 1 / 2 (J)"),
     heading(50, 650, "Fill rules and transparency", 11),
     "q 0.3 0.6 0.4 rg 0.1 0.25 0.15 RG 1 w\n" + poly(star_pts(100, 590, 45, 18, 5)).replace("h\n", "h\n", 1),
     "B Q\n",
     "q 0.3 0.6 0.4 rg 0.1 0.25 0.15 RG 1 w\n"]
# a self-overlapping pentagram shows the difference between f (nonzero) and f* (even-odd)
pent = [(200 + 45 * math.cos(math.pi / 2 + k * 4 * math.pi / 5), 590 + 45 * math.sin(math.pi / 2 + k * 4 * math.pi / 5)) for k in range(5)]
g.append(poly(pent) + "f\n" + poly([(x + 110, y) for x, y in pent]) + "f*\nQ\n")
g.append(label(55, 530, "Star (B)") + label(165, 530, "Pentagram f (nonzero)") + label(275, 530, "Same with f* (even-odd)"))
g.append("q /GS1 gs\n0.9 0.2 0.2 rg " + circle(440, 605, 32) + "f\n0.2 0.7 0.3 rg " + circle(475, 605, 32) + "f\n"
         "0.2 0.35 0.9 rg " + circle(457, 575, 32) + "f\nQ\n")
g.append(label(400, 530, "ExtGState: ca 0.55, BM Multiply"))
g.append(heading(50, 500, "Shading and form XObjects", 11))
g.append("q 50 445 240 40 re W n /Sh1 sh Q\n" + label(50, 432, "Axial shading (sh) clipped to a rectangle"))
g.append("q 1 0 0 1 330 445 cm /Badge Do Q\nq 0.8 0 0 0.8 470 449 cm /Badge Do Q\n")
g.append(label(330, 432, "One form XObject painted twice (Do), at 100% and 80%"))
g.append("% annotation labels: the annotations themselves live in /Annots, not in this stream\n")
g.append(heading(50, 395, "Annotations and form fields (in /Annots)", 11))
g.append(label(50, 368, "Link (URI):") + "BT /F1 11 Tf 0.1 0.3 0.8 rg 150 368 Td (https://example.com/pdf-xray) Tj ET\n")
g.append(label(50, 340, "Link (GoTo):") + "BT /F1 11 Tf 0.1 0.3 0.8 rg 150 340 Td (Jump to page 1) Tj ET\n")
g.append(label(50, 312, "Text annotation (sticky note):"))
g.append(label(50, 284, "Square annotation with /AP:"))
g.append(label(50, 250, "Text field (/FT /Tx):"))
g.append(label(50, 218, "Checkbox (/FT /Btn):"))
g.append("% optional content: everything between BDC and EMC belongs to the OCG 'Watermark layer'\n"
         "/OC /MC0 BDC\nq /GS2 gs 0.85 0.1 0.1 rg\nBT /F2 110 Tf 0.766 0.643 -0.643 0.766 150 120 Tm (DRAFT) Tj ET\nQ\nEMC\n")
g.append(label(50, 180, "Optional content (/OC BDC ... EMC): the DRAFT watermark is a layer you can hide."))
note(3, "Bezier curves, dash patterns, line caps and joins", "content stream")
note(3, "Fill rules: B, f (nonzero) vs f* (even-odd)", "content stream")
note(3, "Transparency: ExtGState with /ca /CA /BM Multiply", "/GS1")
note(3, "Axial shading (ShadingType 2, FunctionType 2) clipped with W n", "/Sh1")
note(3, "Optional content group (layer) via /OC BDC ... EMC and /OCProperties", "/MC0")
note(3, "Page content uses a filter chain [/ASCII85Decode /FlateDecode]", "page 3")
c3 = pdf.stream("", "".join(g), ["ASCII85Decode", "FlateDecode"])

# annotations
sq_ap = pdf.stream("/Type /XObject /Subtype /Form /BBox [0 0 90 22]",
                   "0.85 0.3 0.2 RG 1.5 w 0.75 0.75 88.5 20.5 re S\n")
tx_ap = pdf.stream(f"/Type /XObject /Subtype /Form /BBox [0 0 170 20] /Resources << /Font << /Helv {F['F1']} 0 R >> >>",
                   "0.97 0.97 1 rg 0 0 170 20 re f\n0.2 0.3 0.8 RG 1 w 0.5 0.5 169 19 re S\n"
                   "/Tx BMC\nq 1 1 168 18 re W n\nBT /Helv 11 Tf 0 g 4 5.5 Td (Sarun) Tj ET\nQ\nEMC\n")
cb_on = pdf.stream("/Type /XObject /Subtype /Form /BBox [0 0 16 16]",
                   "0.2 0.3 0.8 RG 1 w 0.5 0.5 15 15 re S\n% tick drawn as a path, so no ZapfDingbats glyph is needed\n"
                   "0.1 0.1 0.15 RG 2 w 1 J 1 j 3.5 8.5 m 6.5 5 l 12.5 12 l S\n")
cb_off = pdf.stream("/Type /XObject /Subtype /Form /BBox [0 0 16 16]", "0.2 0.3 0.8 RG 1 w 0.5 0.5 15 15 re S\n")
url_w = HELV.w("https://example.com/pdf-xray", 11)
a_uri = pdf.add(f"<< /Type /Annot /Subtype /Link /Rect [148 364 {150 + url_w + 2:.1f} 380] /Border [0 0 0]\n"
                f"   /A << /S /URI /URI (https://example.com/pdf-xray) >> >>")
a_goto = pdf.add(f"<< /Type /Annot /Subtype /Link /Rect [148 336 {150 + HELV.w('Jump to page 1', 11) + 2:.1f} 352] /Border [0 0 0]\n"
                 f"   /Dest [{p1} 0 R /XYZ 0 {PAGE_H} 0] >>")
a_note = pdf.add("<< /Type /Annot /Subtype /Text /Rect [200 306 220 326] /Name /Comment /C [1 0.85 0.2]\n"
                 "   /T (pdf-xray) /Contents (Sticky note: text annotations are not part of the page content stream.) >>")
a_sq = pdf.add(f"<< /Type /Annot /Subtype /Square /Rect [200 278 290 300] /C [0.85 0.3 0.2] /Border [0 0 1.5]\n"
               f"   /Contents (Square annotation) /AP << /N {sq_ap} 0 R >> >>")
fld_tx = pdf.reserve(); fld_cb = pdf.reserve()
pdf.set(fld_tx, f"<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (Sarun) /DA (/Helv 11 Tf 0 g)\n"
                f"   /Rect [200 244 370 264] /F 4 /MK << /BC [0.2 0.3 0.8] /BG [0.97 0.97 1] >>\n"
                f"   /AP << /N {tx_ap} 0 R >> /P {p3} 0 R >>")
pdf.set(fld_cb, f"<< /Type /Annot /Subtype /Widget /FT /Btn /T (agree) /V /Yes /AS /Yes\n"
                f"   /Rect [200 212 216 228] /F 4 /MK << /BC [0.2 0.3 0.8] /CA (4) >> /DA (/ZaDb 0 Tf 0 g)\n"
                f"   /AP << /N << /Yes {cb_on} 0 R /Off {cb_off} 0 R >> >> /P {p3} 0 R >>")
note(3, "Annotations: Link /URI, Link /Dest (GoTo), Text (sticky note), Square with /AP", "/Annots")
note(3, "Interactive form (AcroForm): text field and checkbox widgets with appearance streams", "/AcroForm")
pdf.set(p3, f"<< /Type /Page /Parent {pages_num} 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}]\n"
            f"   /Resources << {fontres('F1', 'F2')}\n"
            f"      /ExtGState << /GS1 {gs1} 0 R /GS2 {gs2} 0 R >> /Shading << /Sh1 {shade} 0 R >>\n"
            f"      /XObject << /Badge {badge} 0 R >> /Properties << /MC0 {ocg} 0 R >> >>\n"
            f"   /Annots [{a_uri} 0 R {a_goto} 0 R {a_note} 0 R {a_sq} 0 R {fld_tx} 0 R {fld_cb} 0 R]\n"
            f"   /Contents {c3} 0 R >>")

# =========================================================================== document level
pdf.set(pages_num, f"<< /Type /Pages /Kids [{p1} 0 R {p2} 0 R {p3} 0 R] /Count 3 >>")
outl = pdf.reserve(); o1, o2, o3 = pdf.reserve(), pdf.reserve(), pdf.reserve()
pdf.set(o1, f"<< /Title (1. Text and fonts) /Parent {outl} 0 R /Next {o2} 0 R /Dest [{p1} 0 R /Fit] >>")
pdf.set(o2, f"<< /Title {utf16('2. ตาราง สมการ และรูปภาพ')} /Parent {outl} 0 R /Prev {o1} 0 R /Next {o3} 0 R /Dest [{p2} 0 R /Fit] >>")
pdf.set(o3, f"<< /Title (3. Graphics, forms, annotations, layers) /Parent {outl} 0 R /Prev {o2} 0 R /Dest [{p3} 0 R /Fit] >>")
pdf.set(outl, f"<< /Type /Outlines /First {o1} 0 R /Last {o3} 0 R /Count 3 >>")
xmp = pdf.stream("/Type /Metadata /Subtype /XML",
                 '<?xpacket begin="\xef\xbb\xbf" id="W5M0MpCehiHzreSzNTczkc9d"?>\n'
                 '<x:xmpmeta xmlns:x="adobe:ns:meta/">\n <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n'
                 '  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">\n'
                 '   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">pdf-xray showcase</rdf:li></rdf:Alt></dc:title>\n'
                 '  </rdf:Description>\n </rdf:RDF>\n</x:xmpmeta>\n<?xpacket end="w"?>')
acro = pdf.add(f"<< /Fields [{fld_tx} 0 R {fld_cb} 0 R] /DA (/Helv 0 Tf 0 g)\n"
               f"   /DR << /Font << /Helv {F['F1']} 0 R /ZaDb {F['ZaDb']} 0 R >> >> >>")
catalog = pdf.add(f"<< /Type /Catalog /Pages {pages_num} 0 R /Outlines {outl} 0 R /PageMode /UseOutlines\n"
                  f"   /Metadata {xmp} 0 R /AcroForm {acro} 0 R\n"
                  f"   /OCProperties << /OCGs [{ocg} 0 R] /D << /Name (Default) /ON [{ocg} 0 R] /Order [{ocg} 0 R] >> >> >>")
info = pdf.add("<< /Title (pdf-xray showcase) /Subject (Fixture with many PDF component types)\n"
               "   /Producer (hand-written build_showcase.py) /CreationDate (D:20261217040000+07'00') >>")
note(0, "Document outline (bookmarks), one title in UTF-16BE Thai", "/Outlines")
note(0, "XMP metadata stream (uncompressed) and an /Info dictionary", "/Metadata, /Info")
note(0, f"Free xref entry: object {FREE_OBJ} is unused (gen 1), linked from entry 0", "xref")
note(0, "Binary comment on line 2 (%âãÏÓ) and a classic xref table", "header, xref")

offs, xref, size = pdf.write(OUT, catalog, info, free=[FREE_OBJ])
print(f"{OUT}: {size} bytes, {pdf.n} object numbers, xref at {xref}, catalog {catalog}, info {info}")
print(f"THAI_GLYPHS {len(gids)}  CONTENT p1={c1a},{c1b} p2={c2} p3={c3}")
import json
json.dump({"objects": {"catalog": catalog, "info": info, "pages": pages_num, "page1": p1, "page2": p2, "page3": p3,
                       "page1_contents": [c1a, c1b], "page2_contents": c2, "page3_contents": c3, "free": FREE_OBJ},
           "xref": xref, "size": size, "components": manifest},
          open(OUT.replace(".pdf", ".manifest.json"), "w"), indent=1, ensure_ascii=False)
