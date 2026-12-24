"""One frame per second in a grid.  contact_sheet.py VIDEO OUT.jpg"""
import sys
from PIL import Image, ImageDraw
from ff import frames
if len(sys.argv) != 3: sys.exit(__doc__)
W, H, C = 162, 288, 10
ims = [Image.fromarray(f) for f in frames(sys.argv[1], W, H, fps=1)]
if not ims: sys.exit("No frames")
sheet = Image.new("RGB", (C * W, -(-len(ims) // C) * (H + 16)), (30, 25, 27)); d = ImageDraw.Draw(sheet)
for k, im in enumerate(ims): x, y = k % C * W, k // C * (H + 16); sheet.paste(im, (x, y)); d.text((x + 4, y + H + 2), f"{k}s", fill=(246, 200, 122))
sheet.save(sys.argv[2], quality=88); print(f"{len(ims)} frames -> {sys.argv[2]}")
