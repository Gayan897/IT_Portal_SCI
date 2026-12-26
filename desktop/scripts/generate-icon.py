"""Generate the SCI ITSM desktop app source icon (1024x1024 transparent PNG)."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

SIZE = 1024
SS = 2  # supersampling for smooth edges
S = SIZE * SS
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "app-icon.png"


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def gradient(size: int, start: tuple[int, int, int], end: tuple[int, int, int]) -> Image.Image:
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = min(1.0, max(0.0, (x * 0.62 + y * 0.38) / (size - 1)))
            px[x, y] = tuple(round(start[i] + (end[i] - start[i]) * t) for i in range(3))
    return img


def main() -> None:
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # Base rounded square with a deep navy -> enterprise blue diagonal gradient.
    base = gradient(S, (7, 17, 34), (18, 86, 196)).convert("RGBA")
    canvas.paste(base, (0, 0), rounded_mask(S, 224 * SS))

    # Cyan ambient glow in the upper-right corner.
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for radius, alpha in ((520 * SS, 18), (380 * SS, 24), (250 * SS, 34)):
        cx, cy = int(S * 0.78), int(S * 0.22)
        gd.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(56, 189, 248, alpha))
    glow = glow.filter(ImageFilter.GaussianBlur(52 * SS))
    canvas = Image.alpha_composite(canvas, Image.composite(glow, Image.new("RGBA", (S, S), (0, 0, 0, 0)), rounded_mask(S, 224 * SS)))

    # Fine inner highlight border.
    border = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(border).rounded_rectangle(
        (10 * SS, 10 * SS, S - 11 * SS, S - 11 * SS),
        radius=216 * SS,
        outline=(255, 255, 255, 42),
        width=5 * SS,
    )
    canvas = Image.alpha_composite(canvas, border)

    # Subtle network arc motif behind the wordmark.
    motif = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    md = ImageDraw.Draw(motif)
    md.arc((120 * SS, 96 * SS, 904 * SS, 880 * SS), start=196, end=320, fill=(125, 211, 252, 70), width=10 * SS)
    md.arc((162 * SS, 138 * SS, 862 * SS, 838 * SS), start=200, end=286, fill=(255, 255, 255, 34), width=6 * SS)
    canvas = Image.alpha_composite(canvas, motif)

    # Wordmark.
    font_path = Path(r"C:\Windows\Fonts\seguibl.ttf")
    if not font_path.exists():
        font_path = Path(r"C:\Windows\Fonts\segoeuib.ttf")
    font = ImageFont.truetype(str(font_path), 342 * SS)
    draw = ImageDraw.Draw(canvas)
    text = "SCI"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (S - tw) // 2 - bbox[0]
    ty = int(S * 0.46) - th // 2 - bbox[1]

    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((tx, ty + 14 * SS), text, font=font, fill=(2, 10, 28, 110))
    shadow = shadow.filter(ImageFilter.GaussianBlur(10 * SS))
    canvas = Image.alpha_composite(canvas, shadow)
    ImageDraw.Draw(canvas).text((tx, ty), text, font=font, fill=(255, 255, 255, 255))

    # Signal underline and status dot.
    accent = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ad = ImageDraw.Draw(accent)
    line_y = int(S * 0.675)
    ad.rounded_rectangle((284 * SS, line_y, 676 * SS, line_y + 26 * SS), radius=13 * SS, fill=(56, 189, 248, 255))
    ad.ellipse((704 * SS, line_y - 7 * SS, 756 * SS, line_y + 45 * SS), fill=(125, 252, 211, 255))
    accent_glow = accent.filter(ImageFilter.GaussianBlur(12 * SS))
    canvas = Image.alpha_composite(canvas, accent_glow)
    canvas = Image.alpha_composite(canvas, accent)

    final = canvas.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    final.save(OUT)
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
