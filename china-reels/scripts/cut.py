#!/usr/bin/env python3
"""Trim a video and write a vertical reel-ready clip."""

from __future__ import annotations

import argparse
import subprocess
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description="Cut a video fragment with ffmpeg")
    parser.add_argument("input")
    parser.add_argument("--start", required=True, help="Start time, e.g. 00:00:02.0")
    parser.add_argument("--end", required=True, help="End time, e.g. 00:00:08.5")
    parser.add_argument("--out", required=True)
    parser.add_argument("--vertical", action="store_true", help="Crop to 1080x1920")
    args = parser.parse_args()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)

    vf = []
    if args.vertical:
        vf.append("scale=1080:1920:force_original_aspect_ratio=increase")
        vf.append("crop=1080:1920")

    cmd = [
        "ffmpeg",
        "-y",
        "-ss",
        args.start,
        "-to",
        args.end,
        "-i",
        args.input,
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "18",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
    ]
    if vf:
        cmd.extend(["-vf", ",".join(vf)])
    cmd.append(str(out))
    subprocess.run(cmd, check=True)
    print(out)


if __name__ == "__main__":
    main()
