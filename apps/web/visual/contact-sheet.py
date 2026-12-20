"""Create compact review sheets from actual Playwright viewport captures."""
from pathlib import Path
from PIL import Image, ImageDraw
import sys

root = Path(sys.argv[1])
output = Path(sys.argv[2])
output.mkdir(parents=True, exist_ok=True)
files = sorted(root.rglob("viewport.png"))
for offset in range(0, len(files), 12):
    batch = files[offset:offset + 12]
    sheet = Image.new("RGB", (1200, 320 * ((len(batch) + 3) // 4)), "#e5e5e5")
    draw = ImageDraw.Draw(sheet)
    for i, path in enumerate(batch):
        x, y = (i % 4) * 300, (i // 4) * 320
        with Image.open(path) as source:
            thumb = source.convert("RGB")
            thumb.thumbnail((288, 260))
            sheet.paste(thumb, (x + (300 - thumb.width) // 2, y + 4))
        label = path.parent.name
        for line in range(3):
            draw.text((x + 6, y + 270 + line * 14), label[line * 42:(line + 1) * 42], fill="black")
    sheet.save(output / f"sheet-{offset // 12 + 1:03}.jpg", quality=85)
print(f"Captured {len(files)} screenshots in {(len(files) + 11) // 12} sheets")
