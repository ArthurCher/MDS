#!/usr/bin/env python3
"""Download a small OpenStreetMap window and an earth texture for map reels."""

from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAP_DIR = ROOT / "public" / "maps"
TILE_DIR = MAP_DIR / "tiles"

# GeoNames: Lijiang, Yunnan
LAT = 26.86879
LON = 100.22072
ZOOM = 13
TILE = 256
COLS = 5
ROWS = 8
UA = "china-reels-kit/1.0 (local reel demo)"
EARTH_URL = (
    "https://upload.wikimedia.org/wikipedia/commons/thumb/2/23/"
    "Blue_Marble_2002.png/1280px-Blue_Marble_2002.png"
)
EARTH_FILE = "earth.png"


def lonlat_to_tile(lon: float, lat: float, zoom: int) -> tuple[float, float]:
    n = 2**zoom
    x = (lon + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    y = (1.0 - math.log(math.tan(lat_rad) + 1.0 / math.cos(lat_rad)) / math.pi) / 2.0 * n
    return x, y


def fetch(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as response:
        dest.write_bytes(response.read())


def main() -> None:
    MAP_DIR.mkdir(parents=True, exist_ok=True)
    TILE_DIR.mkdir(parents=True, exist_ok=True)

    tile_x, tile_y = lonlat_to_tile(LON, LAT, ZOOM)
    origin_x = int(tile_x) - COLS // 2
    origin_y = int(tile_y) - ROWS // 2

    tiles = []
    for row in range(ROWS):
        for col in range(COLS):
            x = origin_x + col
            y = origin_y + row
            name = f"{ZOOM}-{x}-{y}.png"
            dest = TILE_DIR / name
            if not dest.exists() or dest.stat().st_size < 100:
                fetch(f"https://tile.openstreetmap.org/{ZOOM}/{x}/{y}.png", dest)
            tiles.append({"file": name, "col": col, "row": row})

    earth = MAP_DIR / EARTH_FILE
    if not earth.exists() or earth.stat().st_size < 1000:
        fetch(EARTH_URL, earth)

    pin_x = (tile_x - origin_x) * TILE
    pin_y = (tile_y - origin_y) * TILE
    manifest = {
        "place": "Лицзян",
        "region": "Юньнань, Китай",
        "lat": LAT,
        "lon": LON,
        "zoom": ZOOM,
        "tileSize": TILE,
        "cols": COLS,
        "rows": ROWS,
        "pinX": pin_x,
        "pinY": pin_y,
        "attribution": "© OpenStreetMap",
        "tiles": tiles,
    }
    (MAP_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"map tiles: {len(tiles)}")
    print(f"pin: {pin_x:.1f}, {pin_y:.1f}")


if __name__ == "__main__":
    main()
