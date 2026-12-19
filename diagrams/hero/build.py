#!/usr/bin/env python3
# Embeds Geist into each SVG in src/, because an SVG shown through <img> on
# GitHub cannot load a web font. Run it after editing anything in src/.
import base64, os

HERE = os.path.dirname(os.path.abspath(__file__))
FACES = [("Geist", 400, "geist-latin-400-normal"), ("Geist", 600, "geist-latin-600-normal"),
         ("Geist", 800, "geist-latin-800-normal"), ("Geist Mono", 500, "geist-mono-latin-500-normal")]

def css():
    out = []
    for family, weight, name in FACES:
        with open(os.path.join(HERE, "fonts", name + ".woff2"), "rb") as f:
            data = base64.b64encode(f.read()).decode()
        out.append(f"@font-face{{font-family:'{family}';font-weight:{weight};"
                   f"src:url(data:font/woff2;base64,{data}) format('woff2')}}")
    return "\n  ".join(out)

faces = css()
for name in sorted(os.listdir(os.path.join(HERE, "src"))):
    if not name.endswith(".svg"):
        continue
    with open(os.path.join(HERE, "src", name)) as f:
        svg = f.read()
    assert "/*FONTS*/" in svg, f"{name} has no /*FONTS*/ marker"
    with open(os.path.join(HERE, name), "w") as f:
        f.write(svg.replace("/*FONTS*/", faces, 1))
    print(name, os.path.getsize(os.path.join(HERE, name)), "bytes")
