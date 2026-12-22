#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

python3 -m pip install --user 'pillow==11.3.0'
npm install
python3 scripts/download_fonts.py
python3 scripts/download_maps.py
fc-cache -f >/dev/null 2>&1 || true

echo "china-reels setup done"
python3 -c "import PIL; print('pillow', PIL.__version__)"
npx remotion versions
echo "fonts:" $(find public/fonts -type f \( -name '*.ttf' -o -name '*.otf' \) | wc -l)
