#!/usr/bin/env python3
"""Generate Shiyuan's original, dependency-free placeholder artwork.

All output is procedural geometric art drawn by this script. The script does
not download, trace, sample or derive from third-party images, photos, fonts,
characters or trademarks. Outputs are licensed with the repository under
Apache-2.0.

Usage from the repository root:
    python frontend/scripts/generate-original-artwork.py

Requires Pillow for the raster cover images; the SVG avatars use only the
Python standard library.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

FRONTEND = Path(__file__).resolve().parents[1]
COVERS = FRONTEND / "public" / "covers"
AVATARS = FRONTEND / "public" / "avatars" / "builtin"


def mix(a: str, b: str, t: float) -> tuple[int, int, int]:
    a = a.lstrip("#")
    b = b.lstrip("#")
    ar, ag, ab = int(a[0:2], 16), int(a[2:4], 16), int(a[4:6], 16)
    br, bg, bb = int(b[0:2], 16), int(b[2:4], 16), int(b[4:6], 16)
    return (round(ar + (br - ar) * t), round(ag + (bg - ag) * t), round(ab + (bb - ab) * t))


def canvas(width: int, height: int, start: str, end: str) -> Image.Image:
    image = Image.new("RGB", (width, height), start)
    pixels = image.load()
    for y in range(height):
        for x in range(width):
            t = min(1.0, (x / max(1, width - 1)) * 0.55 + (y / max(1, height - 1)) * 0.45)
            pixels[x, y] = mix(start, end, t)
    return image


def layer() -> Image.Image:
    return Image.new("RGBA", (1200, 800), (0, 0, 0, 0))


def paste(base: Image.Image, overlay: Image.Image) -> None:
    base.paste(overlay, (0, 0), overlay)


def soft_shadow(image: Image.Image, box: tuple[int, int, int, int], radius: int, fill: str, blur: int = 24, offset: tuple[int, int] = (0, 20)) -> None:
    shadow = layer()
    draw = ImageDraw.Draw(shadow)
    x1, y1, x2, y2 = box
    draw.rounded_rectangle((x1 + offset[0], y1 + offset[1], x2 + offset[0], y2 + offset[1]), radius=radius, fill=fill)
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
    paste(image, shadow)


def outline(shape: Image.Image, draw_fn, width: int = 4, color: str = "#ffffff") -> None:
    mask = Image.new("L", shape.size, 0)
    draw_fn(ImageDraw.Draw(mask))
    edge = mask.filter(ImageFilter.FIND_EDGES)
    tint = Image.new("RGBA", shape.size, color)
    tint.putalpha(edge.point(lambda value: min(255, value * width)))
    paste(shape, tint)


def decorative_dots(image: Image.Image, points: list[tuple[int, int, int]], color: str) -> None:
    overlay = layer()
    draw = ImageDraw.Draw(overlay)
    for x, y, radius in points:
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)
    paste(image, overlay)


def draw_mobile() -> Image.Image:
    image = canvas(1200, 800, "#071426", "#0D4964")
    deco = layer()
    d = ImageDraw.Draw(deco)
    for x, y, r in [(150, 140, 120), (1060, 660, 190), (1030, 135, 42), (185, 660, 64)]:
        d.ellipse((x - r, y - r, x + r, y + r), outline="#56D9E8", width=4)
    for bx, by, s in [(170, 310, 26), (1000, 370, 18), (250, 590, 14), (920, 110, 12)]:
        d.rounded_rectangle((bx, by, bx + s, by + s), radius=s // 4, fill="#FFCB77")
    paste(image, deco)

    soft_shadow(image, (420, 85, 770, 720), 64, "#000000")
    phone = layer()
    p = ImageDraw.Draw(phone)
    p.rounded_rectangle((430, 95, 760, 710), radius=62, fill="#0A1420", outline="#79E6F2", width=7)
    p.rounded_rectangle((454, 132, 736, 665), radius=42, fill="#12466D")
    p.rounded_rectangle((458, 137, 732, 400), radius=37, fill="#1C6B8B")
    p.rounded_rectangle((540, 112, 650, 120), radius=4, fill="#79E6F2")
    # Original abstract game controls: a directional diamond and three circular actions.
    p.polygon([(512, 478), (552, 438), (592, 478), (552, 518)], fill="#FFCB77")
    p.rounded_rectangle((535, 470, 547, 526), radius=4, fill="#17364A")
    p.rounded_rectangle((522, 492, 562, 504), radius=4, fill="#17364A")
    for cx, cy, c in [(650, 548, "#FF7C7C"), (694, 496, "#8DE4D4"), (690, 580, "#FFE08A")]:
        p.ellipse((cx - 24, cy - 24, cx + 24, cy + 24), fill=c, outline="#17364A", width=4)
    p.rounded_rectangle((490, 610, 700, 632), radius=11, fill="#2B7AA0")
    p.ellipse((555, 680, 635, 692), fill="#79E6F2")
    paste(image, phone)
    # Orbit accents made from simple capsules.
    accent = layer()
    a = ImageDraw.Draw(accent)
    a.rounded_rectangle((128, 420, 356, 452), radius=16, fill="#8DE4D4")
    a.rounded_rectangle((820, 250, 1060, 282), radius=16, fill="#FFCB77")
    a.ellipse((276, 430, 330, 484), fill="#FF7C7C")
    a.ellipse((840, 258, 906, 324), fill="#56D9E8")
    paste(image, accent)
    return image


def draw_pc() -> Image.Image:
    image = canvas(1200, 800, "#11122B", "#41346A")
    deco = layer()
    d = ImageDraw.Draw(deco)
    d.polygon([(115, 630), (255, 515), (345, 640), (205, 750)], fill="#51457D")
    d.polygon([(935, 70), (1090, 135), (1020, 290), (865, 225)], fill="#2A2D59")
    for x, y in [(180, 160), (1010, 470), (275, 560), (900, 595)]:
        d.rounded_rectangle((x, y, x + 18, y + 18), radius=4, fill="#A895F8")
    paste(image, deco)
    soft_shadow(image, (275, 135, 885, 605), 30, "#05030A")
    monitor = layer()
    m = ImageDraw.Draw(monitor)
    m.rounded_rectangle((280, 145, 880, 605), radius=28, fill="#212444", outline="#8B7DF2", width=7)
    m.rounded_rectangle((306, 173, 854, 556), radius=15, fill="#13162E")
    # Terminal-like original line art.
    m.rounded_rectangle((342, 220, 620, 254), radius=10, fill="#6EE7D8")
    m.rounded_rectangle((342, 280, 740, 296), radius=8, fill="#8B7DF2")
    m.rounded_rectangle((368, 326, 612, 342), radius=8, fill="#F5C96B")
    m.rounded_rectangle((368, 366, 690, 382), radius=8, fill="#5664A6")
    m.rounded_rectangle((368, 406, 548, 422), radius=8, fill="#7C8AD1")
    m.polygon([(342, 500), (372, 462), (405, 500), (372, 538)], fill="#FF8C8C")
    m.rounded_rectangle((420, 486, 630, 514), radius=8, fill="#3D4D85")
    m.rounded_rectangle((510, 605, 650, 640), radius=12, fill="#4A427E")
    m.rounded_rectangle((405, 636, 755, 664), radius=14, fill="#2B2E59")
    m.rounded_rectangle((724, 160, 867, 615), radius=20, fill="#25284E", outline="#6EE7D8", width=5)
    for y, c in [(218, "#FF8C8C"), (264, "#F5C96B"), (310, "#6EE7D8"), (380, "#8B7DF2"), (470, "#6EE7D8")]:
        m.ellipse((756, y, 802, y + 46), fill="#14172F", outline=c, width=5)
    paste(image, monitor)
    return image


def draw_web() -> Image.Image:
    image = canvas(1200, 800, "#EFE4D3", "#D9B18E")
    deco = layer()
    d = ImageDraw.Draw(deco)
    d.ellipse((20, 510, 300, 790), fill="#C56D4E")
    d.ellipse((920, -110, 1290, 250), fill="#154D57")
    d.rounded_rectangle((110, 90, 290, 118), radius=14, fill="#154D57")
    d.rounded_rectangle((880, 690, 1100, 718), radius=14, fill="#154D57")
    paste(image, deco)
    soft_shadow(image, (205, 145, 995, 705), 36, "#5B342A")
    browser = layer()
    b = ImageDraw.Draw(browser)
    b.rounded_rectangle((205, 135, 995, 690), radius=36, fill="#FFFBF4", outline="#173D49", width=7)
    b.rounded_rectangle((205, 135, 995, 225), radius=36, fill="#173D49")
    b.rectangle((205, 190, 995, 225), fill="#173D49")
    for x, c in [(250, "#FF8378"), (292, "#FFD36E"), (334, "#7DDEC4")]:
        b.ellipse((x - 13, 167, x + 13, 193), fill=c)
    b.rounded_rectangle((397, 163, 820, 193), radius=15, fill="#2D5862")
    b.rounded_rectangle((250, 275, 495, 420), radius=20, fill="#F0B55D")
    b.rounded_rectangle((275, 305, 410, 327), radius=9, fill="#173D49")
    b.rounded_rectangle((275, 350, 448, 368), radius=9, fill="#A86B22")
    b.rounded_rectangle((530, 275, 925, 420), radius=20, fill="#DDEBE3")
    b.rounded_rectangle((560, 305, 760, 327), radius=9, fill="#2A7466")
    b.rounded_rectangle((560, 351, 864, 372), radius=9, fill="#7DAE9F")
    for x, color in [(250, "#C56D4E"), (485, "#173D49"), (720, "#2A7466")]:
        b.rounded_rectangle((x, 465, x + 190, 615), radius=22, fill="#F7EFE4", outline=color, width=6)
        b.ellipse((x + 55, 494, x + 135, 574), fill=color)
    # Original abstract code brackets.
    b.line([(300, 535), (266, 565), (300, 595)], fill="#F0B55D", width=10)
    b.line([(430, 535), (464, 565), (430, 595)], fill="#8DD5C7", width=10)
    b.line([(375, 525), (354, 605)], fill="#FF8378", width=10)
    paste(image, browser)
    return image


def draw_guide() -> Image.Image:
    image = canvas(1200, 800, "#0D302B", "#227366")
    deco = layer()
    d = ImageDraw.Draw(deco)
    for x, y, r in [(160, 160, 90), (1050, 610, 160), (1010, 145, 35)]:
        d.ellipse((x - r, y - r, x + r, y + r), outline="#A7E8C8", width=4)
    d.line([(155, 590), (280, 500), (360, 555), (480, 380)], fill="#F5CE7A", width=14, joint="curve")
    paste(image, deco)
    soft_shadow(image, (255, 190, 930, 650), 32, "#041411")
    book = layer()
    b = ImageDraw.Draw(book)
    b.rounded_rectangle((270, 190, 915, 635), radius=36, fill="#F8EBCB", outline="#A7E8C8", width=7)
    b.line([(592, 205), (592, 620)], fill="#C4A76B", width=12)
    b.rounded_rectangle((300, 225, 560, 265), radius=14, fill="#1C6658")
    b.rounded_rectangle((625, 225, 885, 265), radius=14, fill="#1C6658")
    for index, y in enumerate([320, 385, 450, 515]):
        c = ["#D46B57", "#E2A849", "#4D9B8C", "#6D78B8"][index]
        b.rounded_rectangle((325, y, 385, y + 45), radius=12, fill=c)
        b.line([(350, y + 10), (360, y + 23), (378, y + 5)], fill="#FFFBF4", width=5, joint="curve")
        b.rounded_rectangle((410, y + 9, 545, y + 26), radius=8, fill="#7E947D")
        b.rounded_rectangle((410, y + 34, 490, y + 44), radius=5, fill="#C7C2A4")
        b.rounded_rectangle((630, y + 8, 760, y + 27), radius=9, fill="#385F5A")
        b.rounded_rectangle((780, y + 8, 867, y + 27), radius=9, fill="#D7C9A5")
        b.rounded_rectangle((630, y + 35, 825, y + 45), radius=5, fill="#B8B89D")
    b.polygon([(790, 190), (860, 190), (860, 310), (825, 280), (790, 310)], fill="#E56D63")
    paste(image, book)
    return image


def draw_bundle() -> Image.Image:
    image = canvas(1200, 800, "#271421", "#8C2D3D")
    deco = layer()
    d = ImageDraw.Draw(deco)
    for x, y, r in [(160, 620, 115), (1030, 170, 150), (1050, 590, 35), (150, 150, 40)]:
        d.ellipse((x - r, y - r, x + r, y + r), fill="#5A2333")
    d.polygon([(90, 350), (225, 280), (270, 370), (135, 440)], fill="#D86B61")
    d.polygon([(930, 520), (1070, 420), (1130, 510), (990, 610)], fill="#E7AB66")
    paste(image, deco)
    card_l = layer()
    p = ImageDraw.Draw(card_l)
    p.rounded_rectangle((250, 260, 610, 585), radius=36, fill="#F5C36F")
    p.rounded_rectangle((300, 315, 505, 348), radius=12, fill="#82332E")
    p.rounded_rectangle((300, 375, 470, 397), radius=10, fill="#B5693C")
    p.ellipse((300, 475, 366, 541), fill="#D85C52")
    p.rounded_rectangle((500, 480, 560, 500), radius=10, fill="#82332E")
    card_r = card_l.rotate(-11, expand=False, resample=Image.Resampling.BICUBIC, center=(430, 420))
    paste(image, card_r)
    soft_shadow(image, (515, 205, 905, 585), 38, "#13070D")
    card2 = layer()
    q = ImageDraw.Draw(card2)
    q.rounded_rectangle((515, 205, 905, 585), radius=40, fill="#FFF3DD", outline="#F0B96B", width=7)
    q.rounded_rectangle((560, 255, 790, 290), radius=15, fill="#8C2D3D")
    q.rounded_rectangle((560, 320, 850, 338), radius=9, fill="#D7BAA4")
    q.rounded_rectangle((560, 355, 790, 373), radius=9, fill="#E3CBB8")
    q.ellipse((565, 430, 635, 500), fill="#E56D63")
    q.ellipse((665, 430, 735, 500), fill="#52A698")
    q.ellipse((765, 430, 835, 500), fill="#E7AD5C")
    # Ribbon wrapped around the bundle.
    q.rounded_rectangle((672, 205, 744, 585), radius=10, fill="#D95D5D")
    q.rounded_rectangle((515, 358, 905, 422), radius=10, fill="#D95D5D")
    paste(image, card2)
    ribbon = layer()
    r = ImageDraw.Draw(ribbon)
    r.ellipse((600, 145, 700, 235), outline="#F5C36F", width=14)
    r.ellipse((718, 145, 818, 235), outline="#F5C36F", width=14)
    r.polygon([(675, 222), (707, 222), (680, 300), (645, 300)], fill="#F5C36F")
    r.polygon([(707, 222), (739, 222), (778, 300), (742, 300)], fill="#F5C36F")
    paste(image, ribbon)
    return image


def draw_article_mvp() -> Image.Image:
    image = canvas(1200, 800, "#EBE2D2", "#BBA483")
    deco = layer()
    d = ImageDraw.Draw(deco)
    d.rectangle((0, 610, 1200, 800), fill="#233D4D")
    d.ellipse((940, 80, 1110, 250), fill="#D66D55")
    d.rounded_rectangle((100, 115, 290, 140), radius=12, fill="#233D4D")
    paste(image, deco)
    soft_shadow(image, (245, 125, 925, 665), 28, "#3E2A21")
    paper = layer()
    p = ImageDraw.Draw(paper)
    p.rounded_rectangle((255, 115, 905, 645), radius=24, fill="#FFF9EE", outline="#233D4D", width=6)
    p.rounded_rectangle((305, 175, 675, 220), radius=14, fill="#233D4D")
    p.rounded_rectangle((305, 250, 845, 270), radius=9, fill="#C9B797")
    p.rounded_rectangle((305, 290, 790, 310), radius=9, fill="#D9CCB5")
    for index, (x, y, c) in enumerate([(305, 380, "#D66D55"), (520, 380, "#3B8D83"), (735, 380, "#D9A344")]):
        p.rounded_rectangle((x, y, x + 160, y + 170), radius=24, fill="#F3E6D2", outline=c, width=7)
        p.ellipse((x + 45, y + 30, x + 115, y + 100), fill=c)
        p.rounded_rectangle((x + 30, y + 123, x + 130, y + 141), radius=8, fill="#797364")
        if index < 2:
            p.line([(x + 166, y + 85), (x + 205, y + 85)], fill="#233D4D", width=8)
            p.polygon([(x + 205, y + 68), (x + 230, y + 85), (x + 205, y + 102)], fill="#233D4D")
    p.rounded_rectangle((305, 580, 575, 602), radius=9, fill="#AAA18F")
    p.rounded_rectangle((610, 580, 765, 602), radius=9, fill="#D7C7AA")
    paste(image, paper)
    return image


def draw_vip() -> Image.Image:
    image = canvas(1200, 800, "#141526", "#302B58")
    deco = layer()
    d = ImageDraw.Draw(deco)
    for x, y, r in [(160, 170, 110), (1030, 620, 180)]:
        d.ellipse((x - r, y - r, x + r, y + r), outline="#D9AE57", width=4)
    for x, y in [(220, 610), (965, 220), (1030, 390), (180, 350)]:
        d.polygon([(x, y - 22), (x + 22, y), (x, y + 22), (x - 22, y)], fill="#D9AE57")
    paste(image, deco)
    soft_shadow(image, (300, 255, 900, 565), 42, "#070610")
    card = layer()
    c = ImageDraw.Draw(card)
    c.rounded_rectangle((300, 240, 900, 550), radius=42, fill="#252344", outline="#E6BC68", width=8)
    c.rounded_rectangle((300, 240, 900, 550), radius=42, outline="#FFE4A7", width=3)
    c.ellipse((355, 300, 455, 400), fill="#E6BC68")
    c.polygon([(385, 358), (405, 318), (425, 358), (412, 381), (398, 381)], fill="#252344")
    c.rounded_rectangle((500, 320, 800, 352), radius=12, fill="#F5D58F")
    c.rounded_rectangle((500, 390, 735, 410), radius=8, fill="#A79ED3")
    c.rounded_rectangle((500, 430, 680, 448), radius=8, fill="#7771A3")
    c.rounded_rectangle((500, 480, 665, 502), radius=10, fill="#E6BC68")
    c.rounded_rectangle((700, 470, 825, 490), radius=10, fill="#7771A3")
    paste(image, card)
    crown = layer()
    k = ImageDraw.Draw(crown)
    k.polygon([(505, 205), (555, 105), (615, 180), (675, 80), (735, 180), (805, 105), (845, 215), (790, 255), (560, 255)], fill="#F1C768", outline="#FFF0BD")
    k.rounded_rectangle((555, 208, 798, 232), radius=8, fill="#D49A3E")
    for x in [585, 675, 765]:
        k.ellipse((x - 12, 169, x + 12, 193), fill="#D95D5D")
    paste(image, crown)
    return image


def draw_growth() -> Image.Image:
    image = canvas(1200, 800, "#0E2A3A", "#1E6680")
    deco = layer()
    d = ImageDraw.Draw(deco)
    for x, y, r in [(170, 160, 80), (1050, 100, 205), (1100, 650, 75)]:
        d.ellipse((x - r, y - r, x + r, y + r), outline="#80D7D9", width=4)
    paste(image, deco)
    soft_shadow(image, (215, 215, 985, 675), 38, "#06121B")
    chart = layer()
    p = ImageDraw.Draw(chart)
    p.rounded_rectangle((215, 200, 985, 665), radius=38, fill="#FFF6E7", outline="#71CBCB", width=7)
    p.rounded_rectangle((265, 250, 560, 285), radius=13, fill="#1E544A")
    p.line([(305, 560), (785, 560)], fill="#C6D3CA", width=7)
    for x in [305, 465, 625, 785]:
        p.line([(x, 535), (x, 580)], fill="#A3B9B1", width=5)
    for x, top, c in [(322, 505, "#E18B64"), (482, 445, "#62B6A7"), (642, 365, "#E5BC64"), (802, 270, "#5F91CD")]:
        p.rounded_rectangle((x - 50, top, x + 50, 560), radius=18, fill=c)
    p.line([(322, 465), (482, 405), (642, 320), (802, 225)], fill="#173F4E", width=15, joint="curve")
    p.polygon([(792, 198), (854, 207), (814, 252)], fill="#173F4E")
    for x, y in [(370, 340), (720, 245), (880, 380)]:
        p.polygon([(x, y - 18), (x + 18, y), (x, y + 18), (x - 18, y)], fill="#E5BC64")
    paste(image, chart)
    return image


def draw_campaign() -> Image.Image:
    image = canvas(1200, 800, "#491820", "#D86A45")
    deco = layer()
    d = ImageDraw.Draw(deco)
    for x, y, r in [(160, 170, 80), (1030, 610, 165)]:
        d.ellipse((x - r, y - r, x + r, y + r), fill="#A83839")
    for x, y, s, c in [(180, 540, 28, "#FFE19B"), (955, 140, 34, "#FFE19B"), (1040, 300, 20, "#F8B5A4"), (245, 240, 20, "#F8B5A4")]:
        d.rectangle((x, y, x + s, y + s), fill=c)
    paste(image, deco)
    soft_shadow(image, (330, 210, 900, 610), 52, "#300A12")
    megaphone = layer()
    m = ImageDraw.Draw(megaphone)
    # Geometric megaphone drawn from an original polygon construction.
    m.polygon([(410, 360), (730, 235), (730, 585), (410, 460)], fill="#FFE19B", outline="#4D1B25")
    m.rounded_rectangle((350, 340, 455, 480), radius=34, fill="#253B55", outline="#4D1B25", width=7)
    m.rounded_rectangle((420, 465, 555, 610), radius=32, fill="#253B55", outline="#4D1B25", width=7)
    m.ellipse((650, 255, 860, 565), fill="#F7C56C", outline="#4D1B25", width=7)
    m.ellipse((710, 315, 900, 505), fill="#D65145", outline="#4D1B25", width=7)
    m.ellipse((760, 365, 850, 455), fill="#491820")
    paste(image, megaphone)
    waves = layer()
    w = ImageDraw.Draw(waves)
    for x, y, r, c in [(850, 220, 90, "#FFE19B"), (900, 150, 140, "#F8B5A4"), (965, 75, 190, "#FFF0C8")]:
        w.arc((x - r, y - r, x + r, y + r), start=292, end=68, fill=c, width=12)
    paste(image, waves)
    return image


def draw_og() -> Image.Image:
    image = canvas(1200, 630, "#15161D", "#29202D")
    deco = layer()
    d = ImageDraw.Draw(deco)
    for x, y, r in [(1080, 90, 160), (90, 580, 130)]:
        d.ellipse((x - r, y - r, x + r, y + r), outline="#E45245", width=5)
    paste(image, deco)
    soft_shadow(image, (255, 175, 830, 515), 45, "#06060A")
    stack = layer()
    s = ImageDraw.Draw(stack)
    s.rounded_rectangle((260, 200, 835, 530), radius=46, fill="#3F3340", outline="#E4B36B", width=5)
    s.rounded_rectangle((325, 170, 900, 500), radius=46, fill="#F6ECDD", outline="#E4B36B", width=5)
    s.rounded_rectangle((390, 140, 965, 470), radius=46, fill="#FFF9F0", outline="#E45245", width=6)
    s.rounded_rectangle((455, 225, 785, 263), radius=14, fill="#1F2D3B")
    s.rounded_rectangle((455, 300, 850, 320), radius=9, fill="#D2BFA7")
    s.rounded_rectangle((455, 340, 760, 360), radius=9, fill="#E0D0BC")
    for x, c in [(510, "#E45245"), (650, "#E4B36B"), (790, "#3C8C82")]:
        s.ellipse((x - 38, 385, x + 38, 461), fill=c)
    s.rounded_rectangle((520, 410, 570, 436), radius=8, fill="#FFF9F0")
    s.rounded_rectangle((680, 410, 742, 436), radius=8, fill="#1F2D3B")
    paste(image, stack)
    accent = layer()
    a = ImageDraw.Draw(accent)
    a.rounded_rectangle((740, 110, 1020, 152), radius=20, fill="#E4525E")
    a.rounded_rectangle((780, 120, 876, 142), radius=10, fill="#FFE4D1")
    paste(image, accent)
    return image


def save_cover(image: Image.Image, name: str, size: tuple[int, int] | None = None) -> None:
    if size is not None:
        image = image.resize(size, Image.Resampling.LANCZOS)
    image.convert("RGB").save(COVERS / name, format="JPEG", quality=88, optimize=True, progressive=True)


def pixel_avatar(name: str, bg: str, fg: str, accent: str) -> str:
    seed = hashlib.sha256(name.encode("utf-8")).digest()
    cells = 9
    cell = 20
    rects = []
    for row in range(cells):
        for col in range(cells // 2 + 1):
            bit = (seed[(row * 5 + col * 3) % len(seed)] >> ((row + col) % 8)) & 1
            if row in (0, 8) or col == 0:
                bit = 0
            if bit:
                color = accent if (row + col) % 4 == 0 else fg
                for mirror in ({col, cells - 1 - col}):
                    x, y = mirror * cell + 10, row * cell + 10
                    rects.append(f'<rect x="{x}" y="{y}" width="20" height="20" fill="{color}"/>')
    # Eyes in the background color create a friendly, non-character-specific motif.
    rects.append(f'<rect x="50" y="90" width="20" height="40" fill="{bg}"/><rect x="130" y="90" width="20" height="40" fill="{bg}"/>')
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img">'
        f'<rect width="200" height="200" rx="34" fill="{bg}"/>'
        + "".join(rects)
        + "</svg>\n"
    )


def geometric_avatar(name: str, bg_a: str, bg_b: str, primary: str, accent: str, motif: int) -> str:
    seed = hashlib.sha256(name.encode("utf-8")).digest()
    cx = 88 + seed[0] % 25
    cy = 90 + seed[1] % 16
    shape = seed[2] % 4
    if motif % 3 == 0:
        ears = f'<path d="M45 78 L58 25 L92 60 Z" fill="{primary}"/><path d="M155 78 L142 25 L108 60 Z" fill="{primary}"/>'
    elif motif % 3 == 1:
        ears = f'<circle cx="48" cy="58" r="24" fill="{primary}"/><circle cx="152" cy="58" r="24" fill="{primary}"/>'
    else:
        ears = f'<path d="M40 90 Q70 10 100 44 Q130 10 160 90" fill="none" stroke="{accent}" stroke-width="18" stroke-linecap="round"/>'
    if shape == 0:
        face = f'<ellipse cx="{cx}" cy="{cy}" rx="56" ry="58" fill="{primary}"/>'
    elif shape == 1:
        face = f'<rect x="{cx-56}" y="{cy-54}" width="112" height="112" rx="42" fill="{primary}"/>'
    elif shape == 2:
        face = f'<path d="M{cx} {cy-60} L{cx+58} {cy-5} L{cx+35} {cy+56} H{cx-35} L{cx-58} {cy-5} Z" fill="{primary}"/>'
    else:
        face = f'<circle cx="{cx}" cy="{cy}" r="55" fill="{primary}"/>'
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{bg_a}"/><stop offset="1" stop-color="{bg_b}"/></linearGradient></defs>'
        f'<rect width="200" height="200" rx="34" fill="url(#g)"/>'
        f'{ears}{face}'
        f'<circle cx="{cx-20}" cy="{cy-8}" r="6" fill="{accent}"/><circle cx="{cx+20}" cy="{cy-8}" r="6" fill="{accent}"/>'
        f'<path d="M{cx-14} {cy+20} Q{cx} {cy+33} {cx+14} {cy+20}" fill="none" stroke="{accent}" stroke-width="5" stroke-linecap="round"/>'
        f'<circle cx="36" cy="{150 + seed[3] % 18}" r="{7 + seed[4] % 6}" fill="{accent}"/>'
        f'<circle cx="164" cy="{50 + seed[5] % 24}" r="{6 + seed[6] % 6}" fill="{accent}"/>'
        "</svg>\n"
    )


def main() -> None:
    COVERS.mkdir(parents=True, exist_ok=True)
    AVATARS.mkdir(parents=True, exist_ok=True)
    covers = {
        "mobile.jpg": draw_mobile,
        "pc.jpg": draw_pc,
        "web.jpg": draw_web,
        "guide.jpg": draw_guide,
        "bundle.jpg": draw_bundle,
        "article-mvp.jpg": draw_article_mvp,
        "vip.jpg": draw_vip(),
        "growth-topic.jpg": draw_growth,
        "campaign.jpg": draw_campaign,
        "og-image.jpg": draw_og,
    }
    manifest: dict[str, object] = {
        "license": "Apache-2.0",
        "origin": "Generated procedurally for Shiyuan by frontend/scripts/generate-original-artwork.py; no third-party source imagery.",
        "files": {},
    }
    files: dict[str, str] = {}
    for name, factory in covers.items():
        image = factory() if not isinstance(factory, Image.Image) else factory
        save_cover(image, name, (1200, 630) if name == "og-image.jpg" else None)
        files[f"covers/{name}"] = hashlib.sha256((COVERS / name).read_bytes()).hexdigest()

    avatars: dict[str, str] = {}
    pixel_palettes = [
        ("#102A43", "#7CE0D3", "#F4C66A"), ("#2B1B40", "#FF9D8A", "#8CE0C8"),
        ("#143B35", "#F1C96D", "#F5F1E8"), ("#3A2216", "#FFB66E", "#91D7E8"),
    ]
    for index, name in enumerate(["pixel-cat", "pixel-dog", "pixel-panda", "pixel-penguin", "pixel-female-green", "pixel-female-pink", "pixel-male-blue", "pixel-male-red"]):
        bg, fg, accent = pixel_palettes[index % len(pixel_palettes)]
        if "green" in name:
            bg, fg, accent = "#143B35", "#70D7BE", "#F4C66A"
        elif "pink" in name:
            bg, fg, accent = "#4B2035", "#FF9FBA", "#FFE19B"
        elif "blue" in name:
            bg, fg, accent = "#162E4D", "#79B9FF", "#F4C66A"
        elif "red" in name:
            bg, fg, accent = "#471C24", "#FF817C", "#FFE19B"
        avatars[name] = pixel_avatar(name, bg, fg, accent)
    anime = [
        ("anime-cat", "#FFE8D2", "#F7B27D", "#B8553E", "#5D2C3A", 0),
        ("anime-dog", "#FFF1C8", "#E9B25A", "#B76B3F", "#5D3B2C", 1),
        ("anime-female-cool", "#D8F3ED", "#64C9B6", "#2D7E78", "#193E54", 2),
        ("anime-female-sweet", "#FFE1EB", "#F58CA7", "#C05072", "#642D50", 0),
        ("anime-fox", "#FFE4D1", "#F28B57", "#BE523E", "#5A2839", 1),
        ("anime-male-cool", "#DAE8FF", "#7597D6", "#3B5EA8", "#223453", 2),
        ("anime-male-gentle", "#E8E1F5", "#9D8BCE", "#6B55A2", "#382C5E", 0),
        ("anime-neutral", "#E8EDF0", "#9FB5C1", "#5B7889", "#2E4452", 1),
    ]
    for name, bg_a, bg_b, primary, accent, motif in anime:
        avatars[name] = geometric_avatar(name, bg_a, bg_b, primary, accent, motif)
    for name, svg in avatars.items():
        (AVATARS / f"{name}.svg").write_text(svg, encoding="utf-8", newline="\n")
        files[f"avatars/builtin/{name}.svg"] = hashlib.sha256(svg.encode("utf-8")).hexdigest()

    manifest["files"] = dict(sorted(files.items()))
    manifest_path = FRONTEND / "public" / "artwork-manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {len(covers)} covers, {len(avatars)} avatars and {manifest_path.name}")


if __name__ == "__main__":
    main()
