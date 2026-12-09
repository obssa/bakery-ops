#!/usr/bin/env python3
"""Turns the Help's pictures made on CI into the files the guides show (ADR 0034).

CI's capture specs (apps/web/e2e/p6/screens-guide-*.spec.ts) write PNGs to test-results/screens/guide/<locale>/<guide>/<id>.png and upload
them in the "screens" artifact; the pipeline never commits (ADR 0006). The owner runs this, looks at every picture, and commits them:

    python scripts/guide_shots.py --run <run id>      # download that run's "screens" artifact, then convert
    python scripts/guide_shots.py --from <folder>     # convert a folder already downloaded (holding guide/<locale>/...)

Each PNG becomes apps/web/public/help/<locale>/<guide>/<id>.webp (quality 80, the size it was taken at). A file over 250 KB is
reported, as screens-help-logic refuses it. Needs Pillow with WebP, and gh for --run.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "apps" / "web" / "public" / "help"
LIMIT = 250 * 1024


def download(run: str, into: Path) -> Path:
    subprocess.run(["gh", "run", "download", run, "--name", "screens", "--dir", str(into)], check=True)
    found = sorted(into.rglob("guide"))
    if not found:
        sys.exit(f"the screens artifact of run {run} holds no guide/ folder")
    return found[0]


def convert(guide_root: Path) -> int:
    count, too_big = 0, []
    for png in sorted(guide_root.rglob("*.png")):
        rel = png.relative_to(guide_root)  # <locale>/<guide>/<id>.png
        if len(rel.parts) != 3:
            continue
        target = OUT / rel.with_suffix(".webp")
        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(png) as image:
            image.convert("RGB").save(target, "WEBP", quality=80, method=6)
        size = target.stat().st_size
        if size > LIMIT:
            too_big.append(f"{target.relative_to(ROOT)} ({size // 1024} KB)")
        count += 1
    print(f"guide_shots: wrote {count} pictures under {OUT.relative_to(ROOT)}")
    for line in too_big:
        print(f"guide_shots: over 250 KB: {line}")
    return 1 if too_big else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--run", help="a GitHub Actions run id whose screens artifact holds the pictures")
    source.add_argument("--from", dest="folder", type=Path, help="a folder holding guide/<locale>/<guide>/<id>.png, or the guide/ folder itself")
    args = parser.parse_args()
    if args.run:
        with tempfile.TemporaryDirectory() as tmp:
            return convert(download(args.run, Path(tmp)))
    folder: Path = args.folder
    guide_root = folder if folder.name == "guide" else folder / "guide"
    if not guide_root.is_dir():
        found = sorted(folder.rglob("guide"))
        if not found:
            sys.exit(f"{folder} holds no guide/ folder")
        guide_root = found[0]
    return convert(guide_root)


if __name__ == "__main__":
    sys.exit(main())
