# China reels kit

Use this folder to edit China travel reels.

## Setup

```bash
bash china-reels/scripts/setup.sh
```

## Cut a clip

```bash
python3 china-reels/scripts/cut.py input.mp4 --start 00:00:02 --end 00:00:08 --out out/clip.mp4 --vertical
```

## Make a cover

```bash
python3 china-reels/scripts/cover.py input.mp4 --at 00:00:01.5 --title "КИТАЙ" --subtitle "маршрут" --out out/cover.jpg
```

## Render motion graphics

```bash
cd china-reels
npx remotion render InfographicReel out/infographic-reel.mp4
npx remotion render TransitionsReel out/transitions-reel.mp4
npx remotion render MapFindReel out/map-find-reel.mp4
```

Map and globe assets: `python3 china-reels/scripts/download_maps.py`.
Learned reel techniques are listed in `LEARNED.md`.

Source videos come from the Google Drive folder named Китай.
