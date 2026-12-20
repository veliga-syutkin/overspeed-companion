#!/usr/bin/env python3
"""Store images, drawn like the toolbar icon (an amber lamp on a dark tile):
store/logo-300.png (Edge Store logo, 1:1), store/tile-440x280.png (small
promotional tile, Edge and Chrome Web Store), store/marquee-1400x560.png.
Usage: python3 tools/store_images.py   (needs Pillow)"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent.parent / 'store'
BG, AMBER, RIM = (16, 16, 20), (255, 170, 20), (255, 226, 150)

def lamp(img, cx, cy, r):
    glow = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((cx - r * 1.35, cy - r * 1.35, cx + r * 1.35, cy + r * 1.35), fill=AMBER + (120,))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(r * 0.35)))
    d = ImageDraw.Draw(img)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=AMBER, outline=RIM, width=max(2, r // 16))

def font(size, bold=True):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',):
        try: return ImageFont.truetype(p, size)
        except OSError: pass
    return ImageFont.load_default()

def tile(w, h, title_size):
    img = Image.new('RGBA', (w, h), BG + (255,))
    r = int(h * 0.22)
    cx = int(r * 1.9)
    lamp(img, cx, h // 2, r)
    d = ImageDraw.Draw(img)
    x = int(cx + r * 1.6)
    while d.textlength('COMPANION', font=font(title_size)) > w - x - h * 0.08:
        title_size -= 1
    d.text((x, h // 2 - title_size * 1.15), 'OVERSPEED', font=font(title_size), fill=(240, 240, 240))
    d.text((x, h // 2 - title_size * 0.05), 'COMPANION', font=font(title_size), fill=AMBER)
    d.text((x, h // 2 + title_size * 1.2), 'for U2Revived', font=font(int(title_size * 0.5), False), fill=(170, 170, 180))
    return img.convert('RGB')

OUT.mkdir(exist_ok=True)
logo = Image.new('RGBA', (300, 300), (0, 0, 0, 0))
ImageDraw.Draw(logo).rounded_rectangle((0, 0, 299, 299), radius=54, fill=BG + (255,))
lamp(logo, 150, 150, 78)
logo.save(OUT / 'logo-300.png')
tile(440, 280, 36).save(OUT / 'tile-440x280.png')
tile(1400, 560, 84).save(OUT / 'marquee-1400x560.png')
print('\n'.join(str(p.relative_to(OUT.parent)) for p in sorted(OUT.glob('*.png'))))
