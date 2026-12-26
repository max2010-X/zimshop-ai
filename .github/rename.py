"""One-off helper: rename the app from ZimShop AI to Kaen Zw.

Run from the repository root. It rewrites text files, rebuilds the brand
images and removes the old logo files.
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import urllib.request

ROOT = pathlib.Path(".")
SKIP_DIRS = {".git", "node_modules", "dist", ".venv", ".github"}
PUBLIC = ROOT / "public"


def brand_text(text: str) -> str:
    # protect the running backend URL
    text = text.replace("zimshop-ai.onrender.com", "\x00ONRENDER\x00")
    text = text.replace("ZimShop-sticker.png", "kaen-zw-sticker.png")
    text = text.replace("zimshop-logo-192.png", "kaen-zw-logo-192.png")
    text = text.replace("zimshop-logo-512.png", "kaen-zw-logo-512.png")
    text = text.replace("ZimShop.png", "kaen-zw.png")
    # headers before brand-name rewrite (no spaces allowed)
    text = text.replace("X-ZimShop-Client", "X-KaenZw-Client").replace("x-zimshop-client", "x-kaenzw-client")
    # hashtags before brand-name rewrite
    text = text.replace("#ZimShopAI", "#KaenZw").replace("#ZimShop", "#KaenZw")
    # domain
    text = text.replace("zimshopai.co.zw", "kaenzw.co.zw")
    # env var
    text = text.replace("ZIMSHOP_CUSTOM_TERMS", "KAENZW_CUSTOM_TERMS")
    # brand names
    text = re.sub(r"ZimShop AI", "Kaen Zw", text)
    text = re.sub(r"Zimshop AI", "Kaen Zw", text)
    text = re.sub(r"ZimShop", "Kaen Zw", text)
    text = re.sub(r"Zimshop", "Kaen Zw", text)
    text = re.sub(r"ZIMSHOP", "KAENZW", text)
    # lowercase ids: storage keys, events, docker, db, header fallbacks
    text = text.replace('"zimshop"', '"kaenzw"')
    text = re.sub(r"zimshop", "kaenzw", text)
    text = text.replace("\x00ONRENDER\x00", "zimshop-ai.onrender.com")
    return text


def edit(path: str, old: str, new: str) -> None:
    file = ROOT / path
    text = file.read_text(encoding="utf-8")
    if old not in text:
        raise SystemExit(f"Missing expected text in {path}: {old[:60]!r}")
    file.write_text(text.replace(old, new), encoding="utf-8")


def rename_texts() -> None:
    for path in sorted(ROOT.rglob("*")):
        if not path.is_file() or any(part in SKIP_DIRS for part in path.parts):
            continue
        try:
            raw = path.read_bytes()
        except OSError:
            continue
        if b"\x00" in raw[:4096]:
            continue
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            continue
        new = brand_text(text)
        if new != text:
            path.write_text(new, encoding="utf-8")

    # package names
    edit("package.json", '"name": "kaenzw-ai"', '"name": "kaen-zw"')
    lock = ROOT / "package-lock.json"
    lock.write_text(lock.read_text(encoding="utf-8").replace('"name": "kaenzw-ai"', '"name": "kaen-zw"'), encoding="utf-8")

    # small "K" mark on the product page
    edit("backend/app/product_page.py", '<span class="mark">Z</span>', '<span class="mark">K</span>')

    # keep guest data and login sessions across the rename
    edit(
        "src/workspace/api.ts",
        'const CLIENT_KEY = "kaenzw.client.v1";\nconst TOKEN_KEY = "kaenzw.token.v1";\n\nexport function clientId(): string {\n  try {\n    const saved = localStorage.getItem(CLIENT_KEY);\n    if (saved) return saved;',
        'const CLIENT_KEY = "kaenzw.client.v1";\nconst OLD_CLIENT_KEY = "zimshop.client.v1";\nconst TOKEN_KEY = "kaenzw.token.v1";\nconst OLD_TOKEN_KEY = "zimshop.token.v1";\n\nexport function clientId(): string {\n  try {\n    // Keep the browser id from before the rename so guest shops and orders stay linked.\n    const saved = localStorage.getItem(CLIENT_KEY) || localStorage.getItem(OLD_CLIENT_KEY);\n    if (saved) {\n      localStorage.setItem(CLIENT_KEY, saved);\n      return saved;\n    }',
    )
    edit(
        "src/workspace/api.ts",
        "    return localStorage.getItem(TOKEN_KEY);\n  } catch {",
        "    return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(OLD_TOKEN_KEY);\n  } catch {",
    )
    edit(
        "src/workspace/api.ts",
        "    if (value) localStorage.setItem(TOKEN_KEY, value);\n    else localStorage.removeItem(TOKEN_KEY);",
        "    if (value) {\n      localStorage.setItem(TOKEN_KEY, value);\n      localStorage.removeItem(OLD_TOKEN_KEY);\n    } else {\n      localStorage.removeItem(TOKEN_KEY);\n      localStorage.removeItem(OLD_TOKEN_KEY);\n    }",
    )
    edit(
        "backend/app/accounts.py",
        '    raw = request.headers.get("x-kaenzw-client") or request.query_params.get("client") or "guest"',
        '    # The old header name stays accepted so open tabs keep working after the rename.\n    raw = (\n        request.headers.get("x-kaenzw-client")\n        or request.headers.get("x-zimshop-client")\n        or request.query_params.get("client")\n        or "guest"\n    )',
    )
    edit(
        "backend/app/product_page.py",
        '    const saved = localStorage.getItem("kaenzw.client.v1");\n    if (saved) return saved;',
        '    const saved = localStorage.getItem("kaenzw.client.v1") || localStorage.getItem("zimshop.client.v1");\n    if (saved) {{ localStorage.setItem("kaenzw.client.v1", saved); return saved; }}',
    )
    edit(
        "backend/app/main.py",
        'SITE_ORIGINS = ("https://kaenzw.co.zw", "https://www.kaenzw.co.zw")',
        'SITE_ORIGINS = (\n    "https://kaenzw.co.zw",\n    "https://www.kaenzw.co.zw",\n    # Old address kept until the domain move is finished. Remove after that.\n    "https://zimshopai.co.zw",\n    "https://www.zimshopai.co.zw",\n)',
    )


def rename_images() -> None:
    from PIL import Image, ImageDraw, ImageFont

    font_file = pathlib.Path("/tmp/poppins-bold.ttf")
    if not font_file.exists():
        url = "https://github.com/google/fonts/raw/main/ofl/poppins/Poppins-Bold.ttf"
        urllib.request.urlretrieve(url, font_file)

    lime = (201, 247, 63, 255)
    black = (10, 10, 10, 255)
    white = (255, 255, 255, 255)

    def rounded_icon(size=512, bg=lime, fg=black, radius_ratio=0.24):
        im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        r = int(size * radius_ratio)
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=bg)
        font = ImageFont.truetype(str(font_file), int(size * 0.62))
        d.text((size / 2, size / 2), "K", font=font, fill=fg, anchor="mm")
        return im

    def full_logo(size=512, bg=white, text_fill=black):
        im = Image.new("RGBA", (size, size), bg)
        d = ImageDraw.Draw(im)
        icon_size = int(size * 0.34)
        icon = rounded_icon(icon_size)
        im.paste(icon, ((size - icon_size) // 2, int(size * 0.14)), icon)
        font = ImageFont.truetype(str(font_file), int(size * 0.165))
        d.text((size / 2, int(size * 0.66)), "Kaen Zw", font=font, fill=text_fill, anchor="mm")
        return im

    logo512 = full_logo(512)
    logo512.save(PUBLIC / "kaen-zw-logo-512.png")
    logo512.resize((192, 192), Image.LANCZOS).save(PUBLIC / "kaen-zw-logo-192.png")

    sticker = full_logo(1024, bg=(0, 0, 0, 0)).resize((370, 370), Image.LANCZOS)
    canvas = Image.new("RGBA", (370, 356), (0, 0, 0, 0))
    canvas.paste(sticker, (0, -7), sticker)
    canvas.save(PUBLIC / "kaen-zw-sticker.png")

    share = Image.new("RGBA", (1200, 630), white)
    big = full_logo(1024).resize((630, 630), Image.LANCZOS)
    share.paste(big, ((1200 - 630) // 2, 0), big)
    share.convert("RGB").save(PUBLIC / "kaen-zw.png", optimize=True)

    icon = rounded_icon(512)
    icon.save(PUBLIC / "favicon-512.png", optimize=True)
    icon.resize((192, 192), Image.LANCZOS).save(PUBLIC / "favicon-192.png", optimize=True)
    icon.resize((48, 48), Image.LANCZOS).save(PUBLIC / "favicon-48.png", optimize=True)
    icon.resize((32, 32), Image.LANCZOS).save(PUBLIC / "favicon-32.png", optimize=True)
    icon.resize((16, 16), Image.LANCZOS).save(PUBLIC / "favicon-16.png", optimize=True)
    icon.resize((180, 180), Image.LANCZOS).save(PUBLIC / "apple-touch-icon.png", optimize=True)
    icon.save(PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

    # shrink the flat brand images
    flat = [
        "kaen-zw.png", "kaen-zw-logo-512.png", "kaen-zw-logo-192.png", "kaen-zw-sticker.png",
        "favicon-512.png", "favicon-192.png", "favicon-48.png", "favicon-32.png",
        "favicon-16.png", "apple-touch-icon.png",
    ]
    for name in flat:
        path = PUBLIC / name
        im = Image.open(path).convert("RGBA")
        alpha = im.getchannel("A")
        rgb = im.convert("RGB").quantize(colors=64, method=Image.Quantize.MEDIANCUT).convert("RGBA")
        rgb.putalpha(alpha)
        rgb.save(path, optimize=True)
    fav = Image.open(PUBLIC / "favicon-512.png")
    fav.save(PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

    for old in ("ZimShop.png", "ZimShop-sticker.png", "zimshop-logo-192.png", "zimshop-logo-512.png"):
        target = PUBLIC / old
        if target.exists():
            subprocess.run(["git", "rm", "-q", "--", f"public/{old}"], check=True)


if __name__ == "__main__":
    rename_texts()
    rename_images()
    print("Rename complete.")
