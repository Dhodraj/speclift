#!/usr/bin/env bash
# Regenerates every diagram that has a source.
#
#   ./diagrams/render-all.sh
#
# Generated diagrams (*.py) write their own SVG. These exist where graphviz
# cannot produce the layout: a layered diagram needs equal-width bands stacked
# in order, and graphviz sizes a cluster to its contents.
set -euo pipefail
cd "$(dirname "$0")"

shopt -s nullglob
for src in */*.py; do
  ( cd "$(dirname "$src")" && python3 "$(basename "$src")" >/dev/null )
  echo "  ${src%.py}  (generated)"
done
echo "done."
