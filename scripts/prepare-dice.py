#!/usr/bin/env python3
"""Turns the Blender renders of the eight-sided die (scripts/render-dice.py) into the three sheets the game loads.

    python3 scripts/prepare-dice.py [.local-data/dice/raw]

Every render is cut to the same square around the die and its shadow, so the frames of a sheet lie on one another exactly, and
faded out toward the square's edge, where the soft shadow would otherwise end in a line. A sheet has two rows of twelve frames:
  row 0   the die at rest with 1, 2 ... 8 on top, then the die that has not been rolled
  row 1   the die in the air, twelve steps of one turn
It writes public/assets/dice/<colour>.webp and src/data/dice-sheet.json, which says where in a frame the die lies:
the game places and sizes the die by it (src/campaign/D8.tsx), and a test compares it with the files.
"""
import json, os, sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '.local-data', 'dice', 'raw'))
OUT, META = os.path.join(ROOT, 'public', 'assets', 'dice'), os.path.join(ROOT, 'src', 'data', 'dice-sheet.json')
COLOURS, FRAME, COLUMNS, SPIN = ['red', 'blue', 'green'], 160, 12, 12
REST = [f'{n}' for n in range(1, 9)] + ['ready']
# Room around the die for its shadow, which falls to the right and toward the viewer (shares of the box of all the dice), and how
# far from the edge of the frame the picture fades out.
ROOM, FADE = {'left': 0.07, 'top': 0.07, 'right': 0.2, 'bottom': 0.18}, 0.06

def load(colour, name): return Image.open(os.path.join(RAW, f'{colour}-{name}.png')).convert('RGBA')
def solid(image):
    """The box of the die itself: its pixels are fully opaque. (A few pixels of the shadow at its foot are too: a column or a
    row counts only with four of them.)"""
    opaque = np.asarray(image)[..., 3] == 255; xs, ys = np.where(opaque.sum(axis=0) >= 4)[0], np.where(opaque.sum(axis=1) >= 4)[0]
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1

names = REST + [f'spin-{k}' for k in range(SPIN)]
boxes = [solid(load(c, n)) for c in COLOURS for n in names]
x0, y0, x1, y1 = min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)
w, h = x1 - x0, y1 - y0
left, top, right, bottom = x0 - ROOM['left'] * w, y0 - ROOM['top'] * h, x1 + ROOM['right'] * w, y1 + ROOM['bottom'] * h
size = max(right - left, bottom - top)
# The square, with what one side has over the other shared between both of its ends.
left -= (size - (right - left)) / 2; top -= (size - (bottom - top)) / 2
crop = tuple(int(round(v)) for v in (left, top, left + size, top + size))
source = load(COLOURS[0], '1').size
assert crop[0] >= 0 and crop[1] >= 0 and crop[2] <= source[0] and crop[3] <= source[1], f'the die and its shadow need {crop}, the render is {source}: render with a wider camera'

# The fade toward the edge: full inside, nothing at the edge.
ramp = np.clip(np.minimum(np.arange(FRAME) + 0.5, FRAME - np.arange(FRAME) - 0.5) / (FADE * FRAME), 0, 1); ramp = ramp * ramp * (3 - 2 * ramp)
fade = np.minimum.outer(ramp, ramp)

def frame(colour, name):
    px = np.asarray(load(colour, name).crop(crop).resize((FRAME, FRAME), Image.LANCZOS)).astype(np.float64)
    px[..., 3] *= fade
    return Image.fromarray(px.round().clip(0, 255).astype(np.uint8), 'RGBA')

os.makedirs(OUT, exist_ok=True); total = 0
for colour in COLOURS:
    sheet = Image.new('RGBA', (COLUMNS * FRAME, 2 * FRAME), (0, 0, 0, 0))
    for i, name in enumerate(REST): sheet.paste(frame(colour, name), (i * FRAME, 0))
    for k in range(SPIN): sheet.paste(frame(colour, f'spin-{k}'), (k * FRAME, FRAME))
    path = os.path.join(OUT, f'{colour}.webp'); sheet.save(path, 'WEBP', quality=90, alpha_quality=95, method=6); total += os.path.getsize(path)
    print(f'{os.path.relpath(path, ROOT)}  {sheet.size[0]}x{sheet.size[1]}  {os.path.getsize(path) // 1024} KB')

# Where the die at rest lies in its frame: the same for every result and colour, since each lies on a face the same way.
rest = [solid(load(c, n)) for c in COLOURS for n in REST[:8]]
for i in range(4): assert max(b[i] for b in rest) - min(b[i] for b in rest) <= 3, 'the dice at rest do not lie alike'
bx0, by0, bx1, by1 = (sum(b[i] for b in rest) / len(rest) for i in range(4))
scale = 1 / size
meta = {
    'frame': FRAME, 'columns': COLUMNS, 'rows': 2, 'spin': SPIN, 'ready': REST.index('ready'),
    # Shares of the frame: the middle of the die at rest, and its width and height.
    'centre': [round(((bx0 + bx1) / 2 - crop[0]) * scale, 4), round(((by0 + by1) / 2 - crop[1]) * scale, 4)],
    'body': [round((bx1 - bx0) * scale, 4), round((by1 - by0) * scale, 4)],
}
with open(META, 'w', encoding='utf-8') as f: json.dump(meta, f, indent=1); f.write('\n')
print(f'{os.path.relpath(META, ROOT)}  {meta}'); print(f'{len(COLOURS)} sheets, {total // 1024} KB; cut {crop} of {source}')
