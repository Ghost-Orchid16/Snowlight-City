"""Chunky block letters for shop signs, built from a 5x7 pixel font (generic words only, no brands).

Letters stand on a sign board in facade-local space (x along the wall, z up, outside is -y).
Pixels are merged into rectangles, so a word stays cheap: about 50 triangles a letter.
"""

from . import shapes
from .shapes import box_between as cube

# 5 columns x 7 rows, top row first; '#' = filled.
GLYPHS = {
    "A": (".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"),
    "B": ("####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."),
    "C": (".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."),
    "D": ("####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."),
    "E": ("#####", "#....", "#....", "####.", "#....", "#....", "#####"),
    "F": ("#####", "#....", "#....", "####.", "#....", "#....", "#...."),
    "G": (".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".####"),
    "H": ("#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"),
    "I": ("#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"),
    "J": ("..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."),
    "K": ("#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"),
    "L": ("#....", "#....", "#....", "#....", "#....", "#....", "#####"),
    "M": ("#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"),
    "N": ("#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"),
    "O": (".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."),
    "P": ("####.", "#...#", "#...#", "####.", "#....", "#....", "#...."),
    "Q": (".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"),
    "R": ("####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"),
    "S": (".####", "#....", "#....", ".###.", "....#", "....#", "####."),
    "T": ("#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."),
    "U": ("#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."),
    "V": ("#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."),
    "W": ("#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"),
    "X": ("#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"),
    "Y": ("#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."),
    "Z": ("#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"),
    "0": (".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."),
    "1": ("..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."),
    "2": (".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"),
    "3": ("####.", "....#", "....#", ".###.", "....#", "....#", "####."),
    "4": ("...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."),
    "5": ("#####", "#....", "####.", "....#", "....#", "#...#", ".###."),
    "6": (".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."),
    "7": ("#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."),
    "8": (".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."),
    "9": (".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."),
    "&": (".##..", "#..#.", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"),
    "'": ("..#..", "..#..", ".#...", ".....", ".....", ".....", "....."),
    "-": (".....", ".....", ".....", ".###.", ".....", ".....", "....."),
    ".": (".....", ".....", ".....", ".....", ".....", ".##..", ".##.."),
    " ": (".....", ".....", ".....", ".....", ".....", ".....", "....."),
}
ADVANCE = 6  # pixel columns per letter, gap included
LEFT_OUT = ((), ("-x", "+x", "-z"), ("-x", "+x", "-z", "+z"))  # sides that no longer count from afar; the tops do, seen from above


def _rectangles(rows):
    """Greedy rectangle cover of a glyph: horizontal runs, merged downwards when identical."""
    runs = []
    for r, row in enumerate(rows):
        c = 0
        while c < len(row):
            if row[c] == "#":
                start = c
                while c < len(row) and row[c] == "#":
                    c += 1
                runs.append([r, r, start, c - 1])
            else:
                c += 1
    merged = []
    for run in runs:
        for m in merged:
            if m[1] == run[0] - 1 and m[2] == run[2] and m[3] == run[3]:
                m[1] = run[0]
                break
        else:
            merged.append(run)
    return merged


def text_width(text, height):
    pixel = height / 7.0
    return (len(text) * ADVANCE - 1) * pixel


def text_pieces(text, x_centre, z_base, height, depth=0.04, y_face=0.0, back=False):
    """Pieces for `text` centred on x_centre, letters `height` tall standing out `depth` from y_face.
    back: also draw their backs, for letters that stand free instead of on a board."""
    pixel = height / 7.0
    wide, y = text_width(text, height), y_face - depth
    x = x_centre - wide / 2.0
    if shapes.COARSE == 2 and height < 1.0:  # too small to read: a streak that is as light or dark as the word
        low, high = z_base + 0.28 * height, z_base + 0.72 * height
        return [shapes.quad((x, y, low), (x + wide, y, low), (x + wide, y, high), (x, y, high))]
    pieces = []
    for ch in text.upper():
        rows = GLYPHS.get(ch, GLYPHS[" "])
        for r0, r1, c0, c1 in _rectangles(rows):
            lo = (x + c0 * pixel, y_face - depth, z_base + (6 - r1) * pixel)
            hi = (x + (c1 + 1) * pixel, y_face, z_base + (7 - r0) * pixel)
            sides = () if back else ("+y",)
            pieces.append(cube(lo, hi, 0.0, sides + LEFT_OUT[shapes.COARSE]))
        x += ADVANCE * pixel
    if shapes.COARSE == 1 and height > 0.25:  # large enough to read: one piece, or its short strokes would be left out (mesh.SMALLEST)
        for stroke in pieces[1:]:
            pieces[0].extend(stroke)
        return pieces[:1]
    return pieces
