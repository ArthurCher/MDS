#!/usr/bin/env python3
"""Download a large OFL font bank with Cyrillic support for China reels."""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT / "public" / "fonts"
SYSTEM_DIR = Path.home() / ".local" / "share" / "fonts" / "china-reels"
MANIFEST = FONT_DIR / "manifest.json"
CLONE_DIR = Path("/tmp/google-fonts-china-reels")

FAMILIES = [
    "Inter",
    "Manrope",
    "Montserrat",
    "Oswald",
    "Unbounded",
    "Caveat",
    "Playfair Display",
    "Rubik",
    "Nunito",
    "Nunito Sans",
    "Raleway",
    "PT Sans",
    "PT Serif",
    "PT Mono",
    "Roboto",
    "Roboto Condensed",
    "Roboto Flex",
    "Open Sans",
    "Source Sans 3",
    "Source Serif 4",
    "IBM Plex Sans",
    "IBM Plex Serif",
    "IBM Plex Mono",
    "Golos Text",
    "Onest",
    "Geologica",
    "Commissioner",
    "Jost",
    "Outfit",
    "Figtree",
    "Plus Jakarta Sans",
    "DM Sans",
    "DM Serif Display",
    "Literata",
    "Merriweather",
    "Lora",
    "Cormorant Garamond",
    "Oranienbaum",
    "Prata",
    "Yeseva One",
    "Marck Script",
    "Bad Script",
    "Neucha",
    "Pangolin",
    "Kelly Slab",
    "Russo One",
    "Tektur",
    "Sofia Sans",
    "Sofia Sans Condensed",
    "Alumni Sans",
    "Fira Sans",
    "Fira Sans Condensed",
    "Ubuntu",
    "Noto Sans",
    "Noto Serif",
    "Comfortaa",
    "Philosopher",
    "Forum",
    "Tenor Sans",
    "Poiret One",
    "Marmelad",
    "Alegreya",
    "Alegreya Sans",
    "Cuprum",
    "Didact Gothic",
    "Jura",
    "Kurale",
    "Prosto One",
    "Ysabeau",
    "Wix Madefor Display",
    "Wix Madefor Text",
    "Spectral",
    "Cormorant",
    "Old Standard TT",
    "Alice",
    "Podkova",
    "Rubik Mono One",
    "Press Start 2P",
    "Handjet",
    "Shantell Sans",
    "Roboto Slab",
    "Noto Sans Display",
    "Cormorant Infant",
    "Sofia Sans Extra Condensed",
    "Advent Pro",
    "Anonymous Pro",
    "Bellota",
    "Bellota Text",
    "Didact Gothic",
    "EB Garamond",
    "Gabriela",
    "Istok Web",
    "Jura",
    "Kurale",
    "Ledger",
    "Lobster",
    "Marck Script",
    "Neucha",
    "Oswald",
    "Pacifico",
    "Rubik",
    "Seymour One",
    "Stalinist One",
    "Underdog",
    "Viaoda Libre",
    "Yanone Kaffeesatz",
]


def folder_name(family: str) -> str:
    return family.replace(" ", "").lower()


def ensure_clone(folders: list[str]) -> None:
    if CLONE_DIR.exists():
        shutil.rmtree(CLONE_DIR)
    subprocess.run(
        [
            "git",
            "clone",
            "--depth",
            "1",
            "--filter=blob:none",
            "--sparse",
            "https://github.com/google/fonts.git",
            str(CLONE_DIR),
        ],
        check=True,
    )
    sparse = []
    for folder in folders:
        sparse.extend([f"ofl/{folder}", f"apache/{folder}", f"ufl/{folder}"])
    subprocess.run(
        ["git", "-C", str(CLONE_DIR), "sparse-checkout", "set", "--no-cone", *sparse],
        check=True,
    )


def find_family_dir(folder: str) -> Path | None:
    for license_dir in ("ofl", "apache", "ufl"):
        path = CLONE_DIR / license_dir / folder
        if path.is_dir():
            return path
    return None


def copy_fonts(src_dir: Path) -> list[str]:
    saved: list[str] = []
    for path in sorted(src_dir.iterdir()):
        if path.suffix.lower() not in {".ttf", ".otf"}:
            continue
        dest_name = path.name.replace("[", "-").replace("]", "")
        dest = FONT_DIR / dest_name
        shutil.copy2(path, dest)
        shutil.copy2(path, SYSTEM_DIR / dest_name)
        saved.append(dest_name)
    return saved


def main() -> None:
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    SYSTEM_DIR.mkdir(parents=True, exist_ok=True)

    families: list[str] = []
    seen: set[str] = set()
    for name in FAMILIES:
        if name not in seen:
            seen.add(name)
            families.append(name)

    folders = [folder_name(name) for name in families]
    ensure_clone(folders)

    report: dict = {"families": {}, "failed": []}
    for name in families:
        src = find_family_dir(folder_name(name))
        if src is None:
            report["failed"].append({"family": name, "error": "folder not found"})
            print(f"FAIL {name}: folder not found")
            continue
        files = copy_fonts(src)
        if not files:
            report["failed"].append({"family": name, "error": "no font files"})
            print(f"FAIL {name}: no font files")
            continue
        report["families"][name] = files
        print(f"OK {name}: {len(files)} files")

    MANIFEST.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    total = sum(len(v) for v in report["families"].values())
    print(f"Saved {total} font files from {len(report['families'])} families")
    if report["failed"]:
        print(f"Failed families: {len(report['failed'])}")


if __name__ == "__main__":
    main()
