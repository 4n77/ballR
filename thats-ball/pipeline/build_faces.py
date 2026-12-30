"""Turns free Wikimedia Commons photos into card portraits for the pack mode.

Usage: python3 -I pipeline/build_faces.py <work dir> preview
The work dir holds meta.json (file, author, licence), boxes.json (where the faces are) and cut/<id>.png (photo with its
background removed). Writes the portraits to preview/faces/<hash>.webp, ten to a sheet, and preview/data/faces.json,
which says which sheet and place each one has and who to credit.
Faces are only cropped and scaled, never altered. A photo is skipped, and the card shows a drawn player instead, when
its licence or author is missing, the face is too small, or it isn't clear who the photo is of.
"""
import hashlib
import io
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, OUT = Path(sys.argv[1]), Path(sys.argv[2])
# Photos looked at and turned down, one Commons file name a line
SKIP = set((Path(__file__).parent / "faces_skip.txt").read_text().splitlines())
meta, boxes = json.load(open(W / "meta.json")), json.load(open(W / "boxes.json"))
keep = {str(p[0]) for p in json.load(open(OUT / "data/five.json"))["players"]}
(W / "out").mkdir(exist_ok=True)
(OUT / "faces").mkdir(exist_ok=True)
credit, why = {}, {}
w, h = 268, 339
for i, m in meta.items():
    if i not in keep:
        continue
    b, f, out = boxes.get(i), W / f"cut/{i}.png", W / f"out/{i}.webp"
    by = re.sub(r"\s+", " ", re.sub(r"^(File:)?\S+\.(jpe?g|png)\s*:\s*|\(\s*talk\s*\)|derivative work:.*|, U\.?S\.?.*", "", m["by"], flags=re.I)).strip(" :,/")
    free = re.match(r"CC BY|CC0|Public domain|Attribution", m["lic"] or "")
    if m["file"] in SKIP:
        why[i] = "skip list"
    elif not free or (not by and not re.match("CC0|Public", m["lic"])):
        why[i] = "licence or author"
    elif not b or not b.get("f"):
        why[i] = "no face"
    elif not f.exists():
        why[i] = "no cut-out"
    if i in why:
        continue
    F = sorted([x for x in b["f"] if x[4] > .4] or b["f"], key=lambda x: -x[2] * x[3])
    x, y, fw, fh, _ = F[0]
    if fh < 40:
        why[i] = "small face"
        continue
    # A second clear face of similar size, still there without the background: hard to know which one is the player
    others = [o for o in F[1:] if o[4] > .75 and o[3] > .62 * fh]
    if others:
        cut = np.array(Image.open(f).convert("RGBA").resize((b["w"], b["h"])))[..., 3]
        if any(cut[max(0, int(o[1])) : int(o[1] + o[3]), max(0, int(o[0])) : int(o[0] + o[2])].mean() > 90 for o in others):
            why[i] = "two people"
            continue
    credit[i] = [by[:80] or "Unknown", m["lic"], (m["url"] or "").replace("http://", "https://"), m["file"]]
    if out.exists() and "--all" not in sys.argv:
        continue
    im = Image.open(f).convert("RGBA")
    if im.width != b["w"]:
        im = im.resize((b["w"], b["h"]))
    # Keep only the person the face belongs to
    a = np.array(im)
    small = (max(1, im.width // 5), max(1, im.height // 5))
    mask = Image.fromarray(((a[..., 3] > 60) * 255).astype("uint8")).resize(small, Image.BOX).point(lambda v: 255 if v > 110 else 0)
    cx, cy = int(min(max(x + fw / 2, 0), im.width - 1)) // 5, int(min(max(y + fh / 2, 0), im.height - 1)) // 5
    cx, cy = min(cx, small[0] - 1), min(cy, small[1] - 1)
    if mask.getpixel((cx, cy)) == 0:
        why[i] = "face cut away"
        del credit[i]
        continue
    ImageDraw.floodfill(mask, (cx, cy), 128)
    body = np.array(mask.point(lambda v: 255 if v == 128 else 0).filter(ImageFilter.MaxFilter(3)).resize(im.size, Image.BILINEAR)) > 100
    a[..., 3] = np.where(body, a[..., 3], 0)
    wide = body.sum(1)
    rows = np.where(wide > .3 * wide.max())[0]
    s = .33 * h / fh
    # If the photo was cropped through a shoulder, zoom in until that edge is off the card
    need = 1.0
    if body[:, :3].any():
        need = max(need, w / 2 / max(1, x + fw / 2) / s)
    if body[:, -3:].any():
        need = max(need, w / 2 / max(1, im.width - x - fw / 2) / s)
    s *= min(need, 1.4)
    left, top = x + fw / 2 - w / 2 / s, y + fh / 2 - .43 * h / s
    # A tight photo that ends above the name is moved down until it reaches it
    top = min(top, rows[-1] - .8 * h / s)
    # Hair and headbands stay in the frame
    top = min(top, max(np.argmax(wide > 0), y - .75 * fh) - .02 * h / s)
    # A head with no shoulders looks odd on a card
    line = int(min(max(top + .74 * h / s, 0), im.height - 1))
    if wide[line] * s < .42 * w:
        why[i] = "no shoulders"
        del credit[i]
        continue
    im = Image.fromarray(a).transform((w, h), Image.AFFINE, (1 / s, 0, left, 0, 1 / s, top), Image.BICUBIC)
    im.save(out, quality=92, method=1)
for f in (OUT / "faces").iterdir():
    f.unlink()
order = sorted(credit, key=int)
for n in range(0, len(order), 10):
    sheet = Image.new("RGBA", (w * 5, h * 2))
    for k, i in enumerate(order[n : n + 10]):
        sheet.paste(Image.open(W / f"out/{i}.webp"), (k % 5 * w, k // 5 * h))
    buf = io.BytesIO()
    sheet.save(buf, "WEBP", quality=78, method=4)
    # Named by content, so a saved copy of an older sheet can never put the wrong face on a card
    name = hashlib.sha256(buf.getvalue()).hexdigest()[:8]
    (OUT / f"faces/{name}.webp").write_bytes(buf.getvalue())
    for k, i in enumerate(order[n : n + 10]):
        credit[i] += [name, k]
(OUT / "data/faces.json").write_text(json.dumps(credit, ensure_ascii=False, separators=(",", ":")))
print(len(credit), "portraits", sum(f.stat().st_size for f in (OUT / "faces").iterdir()) // 1024, "KB in", len(list((OUT / "faces").iterdir())), "files")
for k in sorted(set(why.values())):
    print(" ", k, sum(v == k for v in why.values()), [i for i, v in why.items() if v == k][:12])
