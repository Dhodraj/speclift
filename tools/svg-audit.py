#!/usr/bin/env python3
"""Geometry audit for the hand-generated SVG diagrams.

Checks what the eye catches but a coordinate review does not:

  floatEnd      a connector start or end that is not on a component boundary
  diagonal      a connector segment that is neither horizontal nor vertical
  labelOnLine   a label sitting on top of a connector
  labelOnCard   a label crossing a card edge instead of sitting inside it
  textOverText  two pieces of text occupying the same space
  offCanvas     text running past the edge of the viewBox

Non-zero exit means at least one of those is present. Run it after any change
to a diagram generator, then look at the rendered PNG as well: this catches
overlaps, not ugliness.
"""
import glob
import os
import re
import sys

# Approximate advance width and height per style class. Deliberately generous,
# so a near miss is reported rather than shipped.
CW = {"t": 7.4, "s": 6.2, "note": 6.6, "lbl": 6.6, "lblg": 6.6,
      "lblh": 6.6, "lblr": 6.6, "hd": 7.0}
CH = {"t": 14, "s": 12, "note": 13, "lbl": 11, "lblg": 11,
      "lblh": 11, "lblr": 11, "hd": 12}
TOL = 0.6

RE_VIEW = re.compile(r'viewBox="0 0 ([\d.]+) ([\d.]+)"')
RE_RECT = re.compile(r'<rect x="([-\d.]+)" y="([-\d.]+)" '
                     r'width="([\d.]+)" height="([\d.]+)"[^>]*class="(\w+)"')
RE_PATH = re.compile(r'<path d="(M[^"]+)" class="a[gruh]?"')
RE_TEXT = re.compile(r'<text x="([-\d.]+)" y="([-\d.]+)"'
                     r'(?: text-anchor="(\w+)")? class="(\w+)">([^<]*)</text>')
RE_CMD = re.compile(r'([MLHVCmlhvc])([-\d.,\s]*)')


def points(d):
    """Absolute points of a path, for the subset of commands these files use.

    Handles M/L/H/V/C and their relative forms. A curve contributes only its
    end point, which is what an endpoint check needs.
    """
    pts, x, y = [], 0.0, 0.0
    for cmd, raw in RE_CMD.findall(d):
        nums = [float(n) for n in re.findall(r'-?\d*\.?\d+', raw)]
        rel = cmd.islower()
        c = cmd.upper()
        if c in ("M", "L"):
            for i in range(0, len(nums) - 1, 2):
                x, y = (x + nums[i], y + nums[i + 1]) if rel else (nums[i], nums[i + 1])
                pts.append((x, y))
        elif c == "H":
            for n in nums:
                x = x + n if rel else n
                pts.append((x, y))
        elif c == "V":
            for n in nums:
                y = y + n if rel else n
                pts.append((x, y))
        elif c == "C":
            for i in range(0, len(nums) - 5, 6):
                x, y = ((x + nums[i + 4], y + nums[i + 5]) if rel
                        else (nums[i + 4], nums[i + 5]))
                pts.append((x, y))
    return pts


def boxes(text):
    out = []
    for m in RE_RECT.finditer(text):
        x, y, w, h = (float(m.group(i)) for i in (1, 2, 3, 4))
        out.append((x, y, w, h, m.group(5)))
    return out


def labels(text):
    out = []
    for m in RE_TEXT.finditer(text):
        x, y = float(m.group(1)), float(m.group(2))
        anchor, cls, body = m.group(3) or "start", m.group(4), m.group(5)
        if not body.strip():
            continue
        w, h = len(body) * CW.get(cls, 6.5), CH.get(cls, 12)
        x0 = x - w / 2 if anchor == "middle" else (x - w if anchor == "end" else x)
        out.append((x0, y - h * 0.8, x0 + w, y - h * 0.8 + h, body))
    return out


def audit(path):
    text = open(path).read()
    view = RE_VIEW.search(text)
    width, height = (float(v) for v in view.groups())
    rects = boxes(text)
    cards = [r for r in rects if not r[4].startswith("band")]

    def on_boundary(px, py):
        for x, y, w, h, _ in rects:
            if x - TOL <= px <= x + w + TOL and (abs(py - y) <= TOL or abs(py - (y + h)) <= TOL):
                return True
            if y - TOL <= py <= y + h + TOL and (abs(px - x) <= TOL or abs(px - (x + w)) <= TOL):
                return True
        return False

    segments, float_ends, diagonals = [], 0, 0
    for d in RE_PATH.findall(text):
        pts = points(d)
        if len(pts) < 2:
            continue
        float_ends += (not on_boundary(*pts[0])) + (not on_boundary(*pts[-1]))
        if "c" not in d and "C" not in d:
            for (ax, ay), (bx, by) in zip(pts, pts[1:]):
                if abs(ax - bx) > 0.5 and abs(ay - by) > 0.5:
                    diagonals += 1
        segments += list(zip(pts, pts[1:]))

    found = labels(text)
    on_line = on_card = off_canvas = 0
    for bb in found:
        if not (0 <= bb[0] and bb[2] <= width and 0 <= bb[1] and bb[3] <= height):
            off_canvas += 1
        if any(not (bb[2] < min(ax, bx) or bb[0] > max(ax, bx)
                    or bb[3] < min(ay, by) or bb[1] > max(ay, by))
               for (ax, ay), (bx, by) in segments):
            on_line += 1
        for rx, ry, rw, rh, _ in cards:
            inside = (bb[0] >= rx - 2 and bb[2] <= rx + rw + 2
                      and bb[1] >= ry - 2 and bb[3] <= ry + rh + 2)
            crosses = not (bb[2] < rx or bb[0] > rx + rw or bb[3] < ry or bb[1] > ry + rh)
            if crosses and not inside:
                on_card += 1
                break

    clashes = sum(
        1
        for i in range(len(found))
        for j in range(i + 1, len(found))
        if not (found[i][2] < found[j][0] or found[i][0] > found[j][2]
                or found[i][3] < found[j][1] or found[i][1] > found[j][3])
    )
    return dict(floatEnd=float_ends, diagonal=diagonals, labelOnLine=on_line,
                labelOnCard=on_card, textOverText=clashes, offCanvas=off_canvas)


def main():
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "diagrams")
    files = sorted(glob.glob(os.path.join(root, "**", "*.svg"), recursive=True))
    total = 0
    for f in files:
        r = audit(f)
        n = sum(r.values())
        total += n
        if n:
            detail = "  ".join(f"{k}={v}" for k, v in r.items() if v)
            print(f"{os.path.relpath(f, root):48s} {detail}")
    print(f"\n{len(files)} files checked, {total} geometry defects")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
