#!/usr/bin/env python3
# Five small pictures for the migration process. One question each.
# The two large C4 diagrams tried to answer all of them at once and could not.

import os

OUT = os.path.dirname(os.path.abspath(__file__))

STYLE = """<style>
  .box{fill:#FFFFFF;stroke:#1B2A38;stroke-width:2}
  .boxg{fill:#FFFFFF;stroke:#1C6B5A;stroke-width:2}
  .boxh{fill:#FFFFFF;stroke:#B07A18;stroke-width:2}
  .boxb{fill:#FFFFFF;stroke:#33546B;stroke-width:2}
  .gate{fill:#FFFFFF;stroke:#C4342E;stroke-width:2.5}
  .band{fill:none;stroke:#C3D0DA;stroke-width:1;stroke-dasharray:4 4}
  .bandg{fill:none;stroke:#1C6B5A;stroke-width:1.2;stroke-dasharray:5 4}
  .bandh{fill:none;stroke:#B07A18;stroke-width:1.2;stroke-dasharray:5 4}
  .t{font:600 14px 'Helvetica Neue',Arial,sans-serif;fill:#1B2A38}
  .s{font:400 12px 'Helvetica Neue',Arial,sans-serif;fill:#5C7186}
  .lbl{font:700 11px 'Helvetica Neue',Arial,sans-serif;fill:#1B2A38;letter-spacing:.09em}
  .lblg{font:700 11px 'Helvetica Neue',Arial,sans-serif;fill:#1C6B5A;letter-spacing:.09em}
  .lblh{font:700 11px 'Helvetica Neue',Arial,sans-serif;fill:#B07A18;letter-spacing:.09em}
  .lblr{font:700 11px 'Helvetica Neue',Arial,sans-serif;fill:#C4342E;letter-spacing:.09em}
  .hd{font:700 12px 'Helvetica Neue',Arial,sans-serif;fill:#1B2A38;letter-spacing:.09em}
  .note{font:italic 400 13px Georgia,serif;fill:#5C7186}
  .a{stroke:#5C7186;stroke-width:1.6;fill:none}
  .ag{stroke:#1C6B5A;stroke-width:1.6;fill:none}
  .ah{stroke:#B07A18;stroke-width:1.6;fill:none}
  .ar{stroke:#C4342E;stroke-width:1.8;fill:none}
  .rule{stroke:#C3D0DA;stroke-width:1}
  @media (prefers-color-scheme: dark){
    .box{fill:#16232E;stroke:#E4EBF1}.boxg{fill:#16232E;stroke:#58B49C}
    .boxh{fill:#16232E;stroke:#E0AE55}.boxb{fill:#16232E;stroke:#8FB0C6}
    .gate{fill:#16232E;stroke:#F08079}
    .band{stroke:#3A4C5C}.bandg{stroke:#58B49C}.bandh{stroke:#E0AE55}
    .t{fill:#E4EBF1}.s{fill:#93A6B7}.lbl{fill:#E4EBF1}.lblg{fill:#58B49C}
    .lblh{fill:#E0AE55}.lblr{fill:#F08079}.hd{fill:#E4EBF1}.note{fill:#93A6B7}
    .a{stroke:#93A6B7}.ag{stroke:#58B49C}.ah{stroke:#E0AE55}.ar{stroke:#F08079}
    .rule{stroke:#3A4C5C}
  }
</style>
<defs>
  <marker id="t1" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#5C7186"/></marker>
  <marker id="t2" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#1C6B5A"/></marker>
  <marker id="t3" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#B07A18"/></marker>
  <marker id="t4" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="#C4342E"/></marker>
</defs>
"""

MARK = {"a": "t1", "ag": "t2", "ah": "t3", "ar": "t4"}

# Every box is registered, and every connector endpoint is derived from a box
# edge. No hand-typed arrow coordinates, so nothing can drift out of contact.
BOXES = {}


def reset():
    BOXES.clear()


def B(name, x, y, w, h, title, sub=None, cls="box", r=6):
    BOXES[name] = (x, y, w, h)
    return box(x, y, w, h, title, sub, cls, r)


def P(name, side, along=0.0):
    x, y, w, h = BOXES[name]
    cx, cy = x + w / 2.0, y + h / 2.0
    if side in ("top", "bottom"):
        lim = w / 2.0 - 10
        px = cx + max(-lim, min(lim, along))
        return (round(px, 1), y if side == "top" else y + h)
    lim = h / 2.0 - 10
    py = cy + max(-lim, min(lim, along))
    return (x if side == "left" else x + w, round(py, 1))


def Bd(name, x, y, w, h, label, sub=None, cls="band", lcls="lbl"):
    BOXES[name] = (x, y, w, h)
    return band(x, y, w, h, label, sub, cls, lcls)


def conn(a, sa, b, sb, cls="a", aa=0.0, ab=0.0, via=None):
    x1, y1 = P(a, sa, aa)
    x2, y2 = P(b, sb, ab)
    pts = [(x1, y1)] + [tuple(v) for v in (via or [])] + [(x2, y2)]
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        if abs(ax - bx) > 0.5 and abs(ay - by) > 0.5:
            raise AssertionError(
                f"{a}.{sa} -> {b}.{sb}: segment ({ax},{ay})->({bx},{by}) is diagonal. "
                "Add a turn derived from a port, not a typed coordinate.")
    return arrow("M" + " L".join(f"{px} {py}" for px, py in pts), cls)


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def box(x, y, w, h, title, sub=None, cls="box", r=6):
    o = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" class="{cls}"/>']
    cx = x + w / 2
    if sub:
        o.append(f'<text x="{cx}" y="{y+h/2-3}" text-anchor="middle" class="t">{esc(title)}</text>')
        o.append(f'<text x="{cx}" y="{y+h/2+15}" text-anchor="middle" class="s">{esc(sub)}</text>')
    else:
        o.append(f'<text x="{cx}" y="{y+h/2+5}" text-anchor="middle" class="t">{esc(title)}</text>')
    return "".join(o)


def band(x, y, w, h, label, sub=None, cls="band", lcls="lbl"):
    o = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" class="{cls}"/>',
         f'<text x="{x+14}" y="{y+19}" class="{lcls}">{esc(label)}</text>']
    if sub:
        o.append(f'<text x="{x+14}" y="{y+36}" class="s">{esc(sub)}</text>')
    return "".join(o)


def arrow(d, cls="a"):
    return f'<path d="{d}" class="{cls}" marker-end="url(#{MARK[cls]})"/>'


def txt(x, y, s, cls="s", anchor="middle"):
    return f'<text x="{x}" y="{y}" text-anchor="{anchor}" class="{cls}">{esc(s)}</text>'


def svg(name, w, h, aria, body):
    doc = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" '
           f'width="{w}" height="{h}" role="img" aria-label="{esc(aria)}">\n'
           + STYLE + body + "\n</svg>\n")
    with open(os.path.join(OUT, name), "w") as f:
        f.write(doc)
    return name


def listbox(x, y, w, h, title, lines, cls="boxb"):
    o = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" class="{cls}"/>',
         f'<text x="{x+w/2}" y="{y+24}" text-anchor="middle" class="t">{esc(title)}</text>']
    for i, ln in enumerate(lines):
        o.append(f'<text x="{x+16}" y="{y+48+i*19}" class="s">{esc(ln)}</text>')
    return "".join(o)


# ── 0 · what this is ─────────────────────────────────────────────────
def zero():
    reset()
    o = [txt(450, 28, "What this is: spec-driven development, with the spec discovered instead of written", "hd")]
    o.append(txt(40, 66, "THE USUAL WAY", "lbl", "start"))
    o.append(B("a1", 40, 80, 176, 56, "People write the spec", "before anything is built", "boxb"))
    o.append(B("a2", 296, 80, 156, 56, "An agent builds", None, "box"))
    o.append(B("a3", 532, 80, 186, 56, "Check against the spec", None, "boxg"))
    o.append(conn("a1", "right", "a2", "left"))
    o.append(conn("a2", "right", "a3", "left"))
    o.append(txt(40, 168, "The spec is finished before the work starts, and it does not change much.", "note", "start"))
    o.append('<line x1="40" y1="192" x2="860" y2="192" class="rule"/>')

    o.append(txt(40, 224, "HERE", "lblh", "start"))
    o.append(B("src", 24, 275, 152, 70, "A running system", "that nobody wrote down", "box"))
    o.append(listbox(206, 230, 252, 160, "The specification", [
        "what it must do", "what it must never do", "how it must be built",
        "what it does that nobody wrote down", "", "it only ever grows"]))
    BOXES["spec"] = (206, 230, 252, 160)
    o.append(B("agent", 500, 275, 152, 70, "An agent builds", "one contract", "box"))
    o.append(B("checks", 700, 275, 164, 70, "Three checks", "all three, not any one", "boxg"))
    o.append(conn("src", "right", "spec", "left"))
    o.append(conn("spec", "right", "agent", "left"))
    o.append(conn("agent", "right", "checks", "left"))
    o.append(conn("checks", "bottom", "spec", "bottom", "ar", via=[(782, 428), (332, 428)]))
    o.append(txt(557, 420, "every failure joins the specification, permanently", "lblr"))
    o.append(txt(100, 366, "mined, once", "s"))
    o.append(txt(479, 262, "brief", "s"))
    o.append(txt(40, 464, "The specification is the main thing this work produces. The ported code is the easy half.", "note", "start"))
    o.append(txt(40, 486, "That is why a failed attempt is never wasted: it makes the specification bigger.", "note", "start"))
    return svg("0-spec-driven.svg", 900, 508,
               "Normal spec-driven development compared with this, where the spec is mined and grows on every failure",
               "\n".join(o))


# ── 1 · the shape ────────────────────────────────────────────────────
def one():
    reset()
    o = [txt(440, 30, "The shape of the whole thing", "hd")]
    o.append(B("setup", 30, 123, 130, 74, "Setup", "runs once", "boxb"))
    o.append(Bd("l1", 196, 62, 448, 196, "LOOP 1 \u00b7 CAPABILITY", "optional. One, then the next", "bandh", "lblh"))
    o.append(band(222, 104, 396, 130, "LOOP 2 \u00b7 CONTRACT", "one contract, many at once", "band", "lbl"))
    o.append(band(248, 146, 344, 70, "LOOP 3 \u00b7 GUARD", "every change, in seconds", "bandg", "lblg"))
    o.append(txt(420, 246, "each loop runs many times inside the one outside it", "s"))
    o.append(B("gate", 680, 123, 168, 74, "The gate", "once, and no way back", "gate"))
    o.append(conn("setup", "right", "l1", "left"))
    o.append(conn("l1", "right", "gate", "left"))
    o.append(txt(440, 300, "Nothing on the inside starts until the loop outside it has chosen it.", "note"))
    o.append(txt(440, 322, "Nothing reaches the gate until every loop has finished.", "note"))
    return svg("1-the-shape.svg", 880, 350,
               "Setup, then three nested loops, then the gate", "\n".join(o))


# ── 2 · loop 1 ───────────────────────────────────────────────────────
def two():
    reset()
    o = [txt(440, 28, "LOOP 1 \u00b7 CAPABILITY", "lblh"),
         txt(440, 48, "One capability at a time. It runs again when the last one closed, never on a clock.", "s")]
    o.append(B("pick", 60, 92, 190, 66, "Pick one capability", "the only way in", "boxh"))
    o.append(B("seam", 340, 92, 190, 66, "Can it be cut?", "clean, or needs a seam", "boxh"))
    o.append(B("cut", 620, 92, 200, 66, "Cut it into contracts", "in dependency order", "boxh"))
    o.append(band(596, 200, 248, 112, "LOOP 2 runs, once per contract", "independent ones at once"))
    o.append(B("allc", 620, 248, 200, 44, "every contract closed", None, "box"))
    o.append(B("rate", 340, 336, 190, 66, "Measure the rate", "closed, per capability", "boxh"))
    o.append(B("worth", 60, 336, 190, 66, "Still worth doing?", "the business may have moved", "boxh"))
    o.append(conn("pick", "right", "seam", "left", "ah"))
    o.append(conn("seam", "right", "cut", "left", "ah"))
    ay = P("allc", "right")[1]            # turn onto the port, never onto a guess
    o.append(conn("cut", "bottom", "allc", "right", "ah",
                  via=[(P("cut", "bottom")[0], 180), (830, 180), (830, ay)]))
    o.append(conn("allc", "left", "rate", "top", "ah",
                  via=[(P("rate", "top")[0], P("allc", "left")[1])]))
    o.append(conn("rate", "left", "worth", "right", "ah"))
    o.append(conn("worth", "top", "pick", "bottom", "ah"))
    o.append(txt(165, 256, "and round again", "note", "start"))
    o.append(txt(295, 112, "yes", "s"))
    o.append(txt(292, 362, "then", "s"))
    return svg("2-loop-1-capability.svg", 880, 436,
               "The capability loop, from picking one to measuring the rate", "\n".join(o))


# ── 3 · loop 2 ───────────────────────────────────────────────────────
def three():
    reset()
    o = [txt(440, 28, "LOOP 2 \u00b7 CONTRACT", "lbl"),
         txt(440, 48, "One contract. Three attempts, then it stops and a person looks at it.", "s")]
    o.append(B("contract", 40, 96, 170, 60, "The contract", "one named boundary", "boxb"))
    o.append(B("brief", 250, 96, 170, 60, "The brief", "contract, behaviour, shape", "boxb"))
    o.append(B("agent", 460, 96, 170, 60, "Porting agent", "builds it, changes nothing", "box"))
    o.append(B("tgt", 670, 96, 170, 60, "Target code", "the contract, built", "box"))
    o.append(band(236, 214, 618, 118, "THE THREE CHECKS", "all three, not any one", "bandg", "lblg"))
    o.append(B("guard", 250, 264, 170, 56, "Guard", "structure, in seconds", "boxg"))
    o.append(B("conf", 460, 264, 170, 56, "Conformance", "did it follow the template", "boxg"))
    o.append(B("behav", 670, 264, 170, 56, "Behaviour", "does it still do the same", "boxg"))
    o.append(B("closed", 460, 374, 170, 56, "Contract closed", "and kept in the archive", "boxg"))
    o.append(conn("contract", "right", "brief", "left"))
    o.append(conn("brief", "right", "agent", "left"))
    o.append(conn("agent", "right", "tgt", "left"))
    o.append(conn("tgt", "bottom", "behav", "top", via=[(755, 264)]))
    o.append(conn("guard", "bottom", "closed", "top", "ag", ab=-55, via=[(335, 344), (490, 344)]))
    o.append(conn("conf", "bottom", "closed", "top", "ag", ab=0))
    o.append(conn("behav", "bottom", "closed", "top", "ag", ab=55, via=[(755, 344), (600, 344)]))
    o.append(conn("behav", "top", "brief", "bottom", "ar", aa=70, via=[(825, 186), (335, 186)]))
    o.append(txt(575, 178, "failed, and the attempt budget is not spent", "lblr"))
    o.append(txt(440, 366, "all three passed", "s"))
    o.append(txt(440, 456, "Attempts 1 and 2 rebuild from clean, and the counterexample joins the specification.", "note"))
    o.append(txt(440, 478, "After the third, the work is reverted and a person is asked.", "note"))
    return svg("3-loop-2-contract.svg", 880, 500,
               "The contract loop, from brief to closed, with the failure path", "\n".join(o))


# ── 4 · loop 3 ───────────────────────────────────────────────────────
def four():
    reset()
    o = [txt(440, 28, "LOOP 3 \u00b7 GUARD", "lblg"),
         txt(440, 48, "Every change, in seconds, with nobody watching. It never scores. It only rejects.", "s")]
    o.append(B("chg", 80, 96, 190, 64, "An agent changes", "the target code", "box"))
    o.append(B("inv", 360, 96, 190, 64, "Structural invariants", "a fixed list of rules", "boxg"))
    o.append(B("ok", 640, 96, 170, 64, "Accepted", "carry on", "boxg"))
    o.append(B("no", 360, 226, 190, 56, "Rejected", "no discussion, no score", "gate"))
    o.append(conn("chg", "right", "inv", "left"))
    o.append(conn("inv", "right", "ok", "left", "ag"))
    o.append(conn("inv", "bottom", "no", "top", "ar"))
    o.append(conn("no", "left", "chg", "bottom", "ar", via=[(175, 254)]))
    o.append(txt(595, 116, "no rule broken", "s"))
    o.append(txt(520, 200, "a rule broken", "s"))
    o.append(txt(185, 196, "built again", "note", "start"))
    o.append(txt(440, 330, "A rule example: only the loans module writes to the loans table, and the web layer never builds SQL.", "note"))
    o.append(txt(440, 352, "A rule is true or false. That is why this loop runs in seconds and needs no judgement.", "note"))
    return svg("4-loop-3-guard.svg", 880, 382,
               "The guard loop, which accepts or rejects every change in seconds", "\n".join(o))


# ── 5 · the life of one contract ─────────────────────────────────────
def five():
    reset()
    o = [txt(440, 28, "The life of one contract", "hd"),
         txt(440, 48, "A straight line, with three ways off it.", "s")]
    names = [("chosen", "Chosen", "Loop 1 cut it"), ("briefed", "Briefed", "one markdown file"),
             ("built", "Built", "by one agent"), ("checked", "Checked", "all three checks"),
             ("closed", "Closed", "kept, never deleted")]
    for i, (k, t, sub) in enumerate(names):
        o.append(B(k, 30 + i * 172, 104, 132, 62, t, sub, "boxg" if i == 4 else "boxb"))
    for a, b in zip(names, names[1:]):
        o.append(conn(a[0], "right", b[0], "left"))
    o.append(B("rebuilt", 374, 248, 132, 52, "Rebuilt", "attempts 2 and 3", "box"))
    o.append(B("person", 196, 348, 300, 52, "A person looks at it", "attempt 3 spent", "boxh"))
    o.append(B("grew", 640, 248, 210, 52, "The spec grew", "the failure is now a test", "boxg"))
    o.append(conn("checked", "bottom", "rebuilt", "right", "ar", aa=30, via=[(642, 274)]))
    o.append(conn("rebuilt", "top", "built", "bottom"))
    o.append(conn("checked", "bottom", "person", "right", "ar", aa=-40, via=[(572, 374)]))
    o.append(conn("closed", "bottom", "grew", "top", "ag", aa=0, ab=39))
    o.append(txt(580, 236, "failed", "lblr", "start"))
    o.append(txt(432, 216, "try again", "s", "end"))
    o.append(txt(580, 340, "out of attempts", "s", "start"))
    o.append(txt(440, 434, "Every failure makes the specification bigger, whether the contract recovers or not.", "note"))
    o.append(txt(440, 456, "That is the only thing a failed attempt is guaranteed to produce.", "note"))
    return svg("5-life-of-a-contract.svg", 880, 480,
               "One contract from chosen to closed, and the three ways it can leave that line", "\n".join(o))


# ── the whole process on one page ────────────────────────────────────
def master():
    reset()
    o = [txt(620, 30, "SpecLift: the whole process on one page", "hd"),
         txt(620, 48, "Spec-driven development, where the specification is mined from a running system and grows on every failure", "s")]

    # the specification, across the top, because everything depends on it
    o.append(Bd("spec", 40, 66, 1160, 106, "THE SPECIFICATION",
                "mined once, then it only ever grows, and it is never cut down", "bandg", "lblg"))
    chips = [("Capability master", "what the product promises"),
             ("Seam class", "what can be cut, and how"),
             ("Templates", "how it must be built"),
             ("Parity tests", "tuned; held-out slice if used"),
             ("Undocumented", "what nobody wrote down")]
    for i, (t, sub) in enumerate(chips):
        o.append(B(f"c{i}", 60 + i * 220, 112, 200, 48, t, sub, "boxg"))

    # 1 · setup
    o.append(Bd("setup", 40, 218, 220, 396, "1 \u00b7 SETUP \u00b7 ASSESS, DECLARE", "runs once, identity first", "band", "lbl"))
    o.append(B("ident", 56, 266, 188, 50, "Source identity", "is this the deployed code", "gate"))
    o.append(B("src", 56, 324, 188, 46, "Source code", "frozen, still serving", "boxb"))
    o.append(B("evid", 56, 378, 188, 46, "Evidence", "the best of twenty sources", "boxb"))
    o.append('<line x1="56" y1="436" x2="244" y2="436" class="rule"/>')
    o.append(B("charact", 56, 450, 188, 44, "Characterization", "agents read the code", "box"))
    o.append(B("tplgen", 56, 502, 188, 44, "Template generation", "from the target architecture", "box"))
    o.append(B("detcal", 56, 554, 188, 44, "Detector calibration", "every check, tested first", "boxg"))

    # 2 · loop 1, with loop 2 and loop 3 nested inside it
    o.append(Bd("l1", 290, 218, 660, 396, "2 \u00b7 LOOP 1 \u00b7 CAPABILITY \u00b7 PORT",
                "one at a time, when the last one closed", "bandh", "lblh"))
    o.append(B("pick", 312, 266, 190, 54, "Pick one capability", "or one contract", "boxh"))
    o.append(B("seam", 524, 266, 190, 54, "Can it be cut?", "clean, or add a seam", "boxh"))
    o.append(B("cut", 736, 266, 190, 54, "Cut into contracts", "in dependency order", "boxh"))

    o.append(Bd("l2", 316, 386, 608, 130, "3 \u00b7 LOOP 2 \u00b7 CONTRACT \u00b7 PORT",
                "one contract, three attempts", "band", "lbl"))
    o.append(B("brief", 328, 430, 100, 52, "Brief", "one file", "boxb"))
    o.append(B("agent", 440, 430, 100, 52, "Agent", "builds it", "box"))
    o.append(Bd("l3", 552, 408, 136, 96, "4 \u00b7 LOOP 3", None, "bandg", "lblg"))
    o.append(B("guard", 564, 432, 112, 48, "Guard", "true or false", "boxg"))
    o.append(B("checks", 700, 430, 100, 52, "Checks", "the other two", "boxg"))
    o.append(B("closed", 812, 430, 100, 52, "Closed", "archived", "boxg"))

    o.append(B("worth", 312, 542, 190, 48, "Still worth doing?", "the business moves on", "boxh"))
    o.append(B("rate", 524, 542, 190, 48, "Measure the rate", "closed, per capability", "boxh"))

    # 5 · the gate
    o.append(Bd("gt", 980, 218, 220, 300, "5 \u00b7 THE GATE", "once, and no way back", "band", "lblr"))
    o.append(B("gate", 996, 258, 188, 60, "Gate decision", "held-out slice opened, if any", "gate"))
    o.append(B("cutover", 996, 348, 188, 50, "Cut over", "one client at a time", "gate"))
    o.append(B("done", 996, 420, 188, 50, "Done", "the source can retire", "gate"))

    # the two arrows that carry the whole idea
    o.append(conn("charact", "left", "spec", "left", "a",
                  via=[(26, P("charact", "left")[1]), (26, P("spec", "left")[1])]))
    o.append(txt(34, 210, "mined, once", "s", "start"))
    o.append(conn("spec", "bottom", "l1", "top", "ag"))
    o.append(txt(628, 200, "drives every step", "lblg", "start"))
    o.append(conn("checks", "bottom", "spec", "right", "ar", via=[(750, 648), (1222, 648), (1222, 119)]))
    o.append(txt(986, 636, "every failure joins the specification, permanently", "lblr", "middle"))

    # setup into the loops
    o.append(conn("detcal", "right", "pick", "left", "a",
                  via=[(272, P("detcal", "right")[1]), (272, P("pick", "left")[1])]))

    # inside loop 1
    o.append(conn("pick", "right", "seam", "left", "ah"))
    o.append(conn("seam", "right", "cut", "left", "ah"))
    o.append(conn("cut", "bottom", "brief", "left", "ah", via=[(831, 352), (322, 352), (322, 456)]))
    o.append(conn("brief", "right", "agent", "left"))
    o.append(conn("agent", "right", "guard", "left"))
    o.append(conn("guard", "right", "checks", "left", "ag"))
    o.append(conn("checks", "right", "closed", "left", "ag"))
    o.append(conn("closed", "bottom", "rate", "top", "ah", via=[(862, 528), (619, 528)]))
    o.append(conn("rate", "left", "worth", "right", "ah"))
    o.append(conn("worth", "left", "pick", "left", "ah", via=[(302, 566), (302, 293)]))
    o.append(txt(306, 534, "and round again", "note", "start"))

    # loops to the gate
    o.append(conn("l1", "right", "gate", "left", "ar", aa=170, via=[(973, 586), (973, 288)]))
    o.append(txt(946, 578, "every capability closed", "s", "end"))
    o.append(conn("gate", "bottom", "cutover", "top", "ar"))
    o.append(conn("cutover", "bottom", "done", "top", "ar"))

    o.append(txt(40, 686, "Read it in one line: mine the specification, let it drive the loops, and send every failure back into it.", "note", "start"))
    o.append(txt(40, 706, "A person is needed in four places only: which contract is next, a new check, an escalation, and the gate.", "note", "start"))
    return svg("master-the-whole-process.svg", 1240, 724,
               "The whole migration process on one page, with the specification above and the loops below",
               "\n".join(o))


if __name__ == "__main__":
    for f in (master, zero, one, two, three, four, five):
        print("  ", f())
