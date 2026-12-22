#!/usr/bin/env python3
"""Make a 1080x1920 reel cover from a video frame."""

from __future__ import annotations

import argparse
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
FONT_DIR = ROOT / "public" / "fonts"


def pick_font(size: int) -> ImageFont.FreeTypeFont:
    candidates = [
        FONT_DIR / "Unbounded-wght.ttf",
        FONT_DIR / "Unbounded-Bold.ttf",
        FONT_DIR / "Manrope-wght.ttf",
        FONT_DIR / "Montserrat-wght.ttf",
        Path("/usr/share/fonts/truetype/macos/Inter-Bold.ttf"),
    ]
    for path in candidates:
        if path.exists():
            return ImageFont.truetype(str(path), size=size)
    return ImageFont.load_default()


def grab_frame(video: str, at: str, dest: Path) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-ss",
            at,
            "-i",
            video,
            "-frames:v",
            "1",
            str(dest),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def cover_crop(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    target_w, target_h = size
    src_w, src_h = im.size
    scale = max(target_w / src_w, target_h / src_h)
    resized = im.resize((int(src_w * scale), int(src_h * scale)), Image.Resampling.LANCZOS)
    left = (resized.width - target_w) // 2
    top = (resized.height - target_h) // 2
    return resized.crop((left, top, left + target_w, top + target_h))


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a reel cover image")
    parser.add_argument("input")
    parser.add_argument("--at", default="00:00:01")
    parser.add_argument("--title", required=True)
    parser.add_argument("--subtitle", default="")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    with tempfile.TemporaryDirectory() as tmp:
        frame_path = Path(tmp) / "frame.jpg"
        grab_frame(args.input, args.at, frame_path)
        frame = Image.open(frame_path).convert("RGB")

    canvas = cover_crop(frame, (1080, 1920))
    canvas = ImageEnhance.Contrast(canvas).enhance(1.08)
    canvas = ImageEnhance.Color(canvas).enhance(0.92)

    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    for y in range(980, 1920):
        alpha = int(210 * ((y - 980) / 940))
        draw.line([(0, y), (1080, y)], fill=(8, 10, 14, alpha))

    title_font = pick_font(92)
    sub_font = pick_font(36)
    text = args.title.upper()
    bbox = draw.textbbox((0, 0), text, font=title_font)
    text_w = bbox[2] - bbox[0]
    x = (1080 - text_w) // 2
    y = 1480
    draw.text((x + 3, y + 3), text, font=title_font, fill=(0, 0, 0, 140))
    draw.text((x, y), text, font=title_font, fill=(244, 241, 234, 255))
    if args.subtitle:
        sub = args.subtitle
        sb = draw.textbbox((0, 0), sub, font=sub_font)
        sx = (1080 - (sb[2] - sb[0])) // 2
        draw.text((sx, y + 120), sub, font=sub_font, fill=(214, 255, 92, 255))

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    Image.alpha_composite(canvas.convert("RGBA"), overlay).convert("RGB").save(out, quality=92)
    print(out)


if __name__ == "__main__":
    main()
