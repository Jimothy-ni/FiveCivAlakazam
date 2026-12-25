"""Read the DDS header of every texture in a Civilization V install, read-only.

Evidence for the per-kind art formats in src/core/art/artFormat.ts.

    python3 -I docs/reference/game-dds-headers.py "<path to Sid Meier's Civilization V>" [out.csv]

Walks every Resource/**/*.fpk (the archive's own directory: u32 version, "FPK_",
two bytes, u32 count, then per file u32 name length, the name, padding to 4
bytes, 8 bytes, u32 size, u32 offset) and every loose Assets/**/*.dds, reads
each file's 128-byte header, writes one CSV row per texture and prints, per kind
of picture 5CAM writes, how many are in each format. Opens nothing for writing
except the CSV.
"""

import collections
import csv
import glob
import os
import re
import struct
import sys


def header(b):
    if len(b) < 128 or b[:4] != b"DDS ":
        return None
    flags, h, w, pitch, _depth, mips = struct.unpack_from("<6I", b, 8)
    pf_flags, fourcc, bits = struct.unpack_from("<I4sI", b, 80)
    caps = struct.unpack_from("<I", b, 108)[0]
    return dict(flags=hex(flags), w=w, h=h, pitch=pitch, mips=mips, pf=hex(pf_flags),
                fourcc=fourcc.decode("latin1") if pf_flags & 4 else "", bits=bits, caps=hex(caps))


def scan(game):
    rows = []
    for f in sorted(glob.glob(os.path.join(game, "Resource", "**", "*.fpk"), recursive=True)):
        d = open(f, "rb").read()
        n = struct.unpack_from("<I", d, 10)[0]
        p = 14
        for _ in range(n):
            length = struct.unpack_from("<I", d, p)[0]
            p += 4
            name = d[p:p + length].decode("latin1")
            p += length + (4 - length % 4) % 4 + 8
            size, off = struct.unpack_from("<2I", d, p)
            p += 8
            if name.lower().endswith(".dds"):
                r = header(d[off:off + 128])
                if r:
                    rows.append(dict(src=os.path.relpath(f, game), name=name, size=size, **r))
    for f in sorted(glob.glob(os.path.join(game, "Assets", "**", "*.dds"), recursive=True)):
        with open(f, "rb") as fh:
            r = header(fh.read(128))
        if r:
            rows.append(dict(src="loose", name=os.path.relpath(f, game), size=os.path.getsize(f), **r))
    return rows


KINDS = {
    "icon atlases": r"(portraits|civsymbols?(color|_color)|technologyatlas)",
    "white civ symbols": r"civsymbols?_?white",
    "unit flags": r"unitflagatlas",
    "dawn of man": r"^dom_",
    "wonder pictures": r"^wonderconcept",
    "map pictures": r"^map[a-z_]+(512|360x410)",
}


def main():
    game = sys.argv[1]
    rows = scan(game)
    if len(sys.argv) > 2:
        with open(sys.argv[2], "w", newline="") as out:
            w = csv.DictWriter(out, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(rows)
    print(len(rows), "textures")
    rows = [r for r in rows if "DX9_Low" not in r["src"] and "-index" not in r["name"]]
    for kind, pattern in KINDS.items():
        count = collections.Counter()
        for r in rows:
            n = r["name"].replace("\\", "/").split("/")[-1].lower()
            if re.search(pattern, n) and not n.startswith("fx_"):
                count[(r["fourcc"] or "RGB%d" % r["bits"], "mips%d" % r["mips"])] += 1
        print(kind, dict(count))
    dxt = [r for r in rows if r["fourcc"].startswith("DXT")]
    print("DXT files with a side not a multiple of 4:", sum(1 for r in dxt if r["w"] % 4 or r["h"] % 4), "of", len(dxt))


if __name__ == "__main__":
    main()
