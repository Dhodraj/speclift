#!/usr/bin/env python3
"""Checks every artefact for AI-writing patterns, not only markdown.

Extracts the human-readable prose from each file type, then applies the
plain-writing checks to it: em dashes, Tier 1A and 1B vocabulary, hollow
intensifiers, filler, curly quotes, title-case headings.

    python3 tools/prose-audit.py [path ...]

Exits non-zero when anything is flagged, so it can gate a commit.
"""
import re, sys, os, glob

T1A = r"""delve|delving|landscape|tapestry|realm|paradigm|embark|beacon|testament to|robust|
comprehensive|cutting-edge|leverages?|leveraging|leveraged|pivotal|underscores?|meticulous(ly)?|
seamless(ly)?|game-chang\w+|watershed|nestled|vibrant|thriving|showcas\w+|deep dive|dive into|
unpack\w*|bustling|intricate|intricacies|complexities|ever-evolving|enduring|daunting|
holistic(ally)?|actionable|impactful|learnings|thought leader\w*|best practices|at its core|
synerg\w+|interplay|symphony|quintessential"""
T1B = r"""utili[sz]e[sd]?|in order to|due to the fact that|serves as|boasts|commence[sd]?|
ascertain|endeavor|endeavour"""
T2 = r"""harness\w*|navigat\w+|foster\w*|elevat\w+|unleash\w*|streamlin\w+|empower\w*|bolster\w*|
spearhead\w*|resonat\w+|revolutioni[sz]\w+|facilitat\w+|underpin\w*|nuanced|crucial|multifaceted|
ecosystem|myriad|plethora|encompass\w*|cataly[sz]\w+|reimagin\w+|galvani[sz]\w+|augment\w*|
cultivat\w+|illuminat\w+|elucidat\w+|juxtapos\w+|transformative|cornerstone|paramount|poised|
burgeoning|nascent|overarching"""
HOLLOW = r"""genuine(ly)?|truly|quite frankly|to be honest|let'?s be clear|it'?s worth noting|
it is worth noting"""
FILLER = r"""it is important to note|in terms of|the reality is|moreover|furthermore|additionally|
when it comes to|at the end of the day|that being said|in conclusion|in summary|
worth naming|that'?s not nothing|the punchline is|that'?s the whole point|
worth reading|worth a look|worth exploring|worth checking out|worth your time"""

def rx(s):
    return re.compile(r"\b(" + re.sub(r"\s+", "", s) + r")\b", re.I)

CHECKS = [("tier1a", rx(T1A)), ("tier1b", rx(T1B)), ("tier2", rx(T2)),
          ("hollow", rx(HOLLOW)), ("filler", rx(FILLER))]

# Same spelling, different word. "eval harness" is a test harness, not the verb;
# "leverage" as a noun means advantage, not the banned verb "to leverage".
EXEMPT = [
    re.compile(r"(eval|test|comparison|verification|parity|the)\s+harness", re.I),
    re.compile(r"(product|highest|more|less|financial|operating)[-\s]leverage", re.I),
    re.compile(r"order of leverage|in order of leverage", re.I),
]

def exempt(context, word):
    return any(p.search(context) for p in EXEMPT)

# em dash carve-out: a list item or numbered item opening with a bold lead term
EMDASH_OK = re.compile(r'^\s*([-*]|\d+\.)\s+\*\*[^*]+\*\*\s+—')
CURLY = re.compile(r"[‘’“”]")

def prose_md(t):
    # blank fenced code rather than deleting it, so line numbers still line up
    t = re.sub(r"```.*?```", lambda m: "\n" * m.group(0).count("\n"), t, flags=re.S)
    t = re.sub(r"`[^`\n]*`", "", t)                       # inline code, same line only
    return [(i + 1, l) for i, l in enumerate(t.split("\n"))]

def prose_svg(t):
    return [(t[:m.start()].count("\n") + 1, m.group(1))
            for m in re.finditer(r"<text[^>]*>([^<]*)</text>", t)]

def prose_puml(t):
    out = []
    for i, l in enumerate(t.split("\n"), 1):
        if l.lstrip().startswith("'"):                    # comment
            out.append((i, l.lstrip("' ")))
        else:
            for m in re.finditer(r'"([^"]{4,})"', l):     # labels
                out.append((i, m.group(1)))
            if not l.lstrip().startswith(("skinparam", "!", "@")) and '"' not in l:
                out.append((i, l))                        # note bodies, legend rows
    return out

def prose_code(t, marker="#"):
    out = []
    for m in re.finditer(r'"""(.*?)"""', t, re.S):        # docstrings
        base = t[:m.start()].count("\n") + 1
        out += [(base + j, l) for j, l in enumerate(m.group(1).split("\n"))]
    for i, l in enumerate(t.split("\n"), 1):
        s = l.strip()
        if s.startswith(marker):
            out.append((i, s.lstrip(marker + " ")))
    return out

EXTRACT = {".md": prose_md, ".svg": prose_svg, ".puml": prose_puml,
           ".py": prose_code, ".sh": lambda t: prose_code(t, "#")}

def audit(path):
    ext = os.path.splitext(path)[1]
    if ext not in EXTRACT:
        return []
    text = open(path, encoding="utf-8", errors="replace").read()
    raw = text.split("\n")
    hits = []
    for ln, line in EXTRACT[ext](text):
        if not line.strip():
            continue
        src = raw[ln - 1] if ln - 1 < len(raw) else line
        if "—" in line and not EMDASH_OK.match(src) and "[verify" not in src \
           and "Architectural Blueprints" not in src:
            hits.append((ln, "em-dash", line.strip()[:72]))
        if CURLY.search(line):
            hits.append((ln, "curly-quote", line.strip()[:72]))
        context = " ".join(raw[max(0, ln - 3):ln]) + " " + line
        for name, pat in CHECKS:
            for m in pat.finditer(line):
                if not exempt(context, m.group(1)):
                    hits.append((ln, name, m.group(1)))
    PROPER = {"Business", "Kruchten", "Thoughtworks", "TOGAF", "PlantUML", "Erlang",
              "Kubernetes", "Terraform", "Guard", "Unit", "Portfolio", "Loop", "Data",
              "Presentation", "Application"}
    if ext == ".md":
        for i, l in enumerate(raw, 1):
            if re.match(r"^#{2,}\s", l):
                body = re.sub(r"^#+\s*(\d+(\.\d+)*\.?\s*)?", "", l)
                # a word after a full stop is a sentence start, not title case
                body = re.sub(r"[.:?!]\s+\S+", " ", body)
                words = [w for w in re.findall(r"\b[A-Za-z][a-z]{3,}\b", body)
                         if w not in PROPER]
                caps = [w for w in words[1:] if w[0].isupper()]
                if len(words) > 2 and len(caps) > len(words) / 2:
                    hits.append((i, "title-case-heading", l.strip()[:72]))
    return hits

targets = sys.argv[1:] or ["docs", "diagrams", "tools", "commands",
                           "templates", "src", "test", "README.md"]
SELF = os.path.abspath(__file__)
files = sorted(f for t in targets for f in glob.glob(f"{t}/**/*", recursive=True)
               if os.path.isfile(f) and os.path.abspath(f) != SELF)
total = 0
for f in files:
    h = audit(f)
    if h:
        total += len(h)
        print(f"\n{f}")
        for ln, kind, what in h:
            print(f"  {ln:>5}  {kind:<18} {what}")
print(f"\n{total} flagged across {len(files)} files" if total else
      f"\nclean across {len(files)} files")
sys.exit(1 if total else 0)
