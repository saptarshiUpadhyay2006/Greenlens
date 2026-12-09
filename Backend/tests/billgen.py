"""Synthetic bill generator with known ground truth, used by tests and the OCR evaluation.

These are SYNTHETIC bills in four invented layouts. They exercise the extractor; they are not a
substitute for evaluation on real bills from real utilities.
"""
import io
import random

import fitz
from PIL import Image, ImageDraw, ImageFilter, ImageFont

LAYOUTS = ["colon", "table", "tariff", "dense"]


def truth(seed: int) -> dict:
    r = random.Random(seed)
    prev = r.randint(1000, 90000)
    units = r.choice([r.randint(60, 480), r.randint(480, 1400)])
    month = r.randint(1, 11)
    return {"customer_id": str(r.randint(10_000_000, 999_999_999)), "previous_reading": float(prev),
            "current_reading": float(prev + units), "units_consumed": float(units),
            "period_start": f"2026-{month:02d}-0{r.randint(1, 9)}",
            "period_end": f"2026-{month + 1:02d}-0{r.randint(1, 9)}",
            "billing_month": f"2026-{month + 1:02d}", "carpet_area": float(r.choice([650, 800, 950, 1100, 1450, 1800]))}


def _dmy(iso):
    y, m, d = iso.split("-")
    return f"{d}/{m}/{y}"


def _mon(iso):
    y, m, d = iso.split("-")
    return f"{d}-{['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][int(m) - 1]}-{y}"


def rows(t: dict, layout: str):
    """Return a list of rows; each row is a list of (x_fraction, text) cells."""
    u = f"{int(t['units_consumed'])}"
    area = f"{int(t['carpet_area'])}"
    if layout == "colon":
        return [[(0.05, "STATE ELECTRICITY BOARD")], [(0.05, f"Consumer No: {t['customer_id']}")],
                [(0.05, f"Billing Period: {_dmy(t['period_start'])} to {_dmy(t['period_end'])}")],
                [(0.05, f"Previous Reading: {int(t['previous_reading'])}")],
                [(0.05, f"Current Reading: {int(t['current_reading'])}")],
                [(0.05, f"Units Consumed: {u} kWh")], [(0.05, f"Carpet Area: {area} sq ft")],
                [(0.05, "Amount payable: Rs 2,340.00")]]
    if layout == "table":
        mon = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
               "November", "December"][int(t["billing_month"][5:]) - 1]
        return [[(0.05, "ELECTRICITY BILL")], [(0.05, f"Customer ID  {t['customer_id']}")],
                [(0.05, f"Bill Month: {mon} 2026")], [(0.05, f"Area: {area} sq ft")], [],
                [(0.05, "Previous Reading"), (0.38, "Current Reading"), (0.70, "Units Consumed")],
                [(0.07, f"{int(t['previous_reading'])}"), (0.42, f"{int(t['current_reading'])}"), (0.74, u)]]
    if layout == "tariff":
        return [[(0.05, "ELECTRICITY BILL")], [(0.05, "Name: R. Sen")],
                [(0.05, f"Account Number {t['customer_id']}")],
                [(0.05, f"Period {_mon(t['period_start'])} - {_mon(t['period_end'])}")],
                [(0.05, f"Prev. Reading: {int(t['previous_reading'])}")],
                [(0.05, f"Present Reading: {int(t['current_reading'])}")],
                [(0.05, "First 100 units @ Rs 3.50")], [(0.05, "Next 200 units @ Rs 5.00")],
                [(0.05, f"Total Units Consumed {u} kWh")], [(0.05, f"Carpet area {area} sqft")]]
    if layout == "dense":
        big = f"{int(t['units_consumed']):,}"
        return [[(0.05, "Consumer No. : " + t["customer_id"])],
                [(0.05, f"Billing Cycle {_dmy(t['period_start'])} - {_dmy(t['period_end'])}")],
                [(0.05, f"Opening Reading : {int(t['previous_reading']):,}")],
                [(0.05, f"Closing Reading : {int(t['current_reading']):,}")],
                [(0.05, f"Units Consumed (kWh) : {big}")],
                [(0.05, f"Built-up Area : {area} sq ft")]]
    raise ValueError(layout)


def make_pdf(t: dict, layout: str) -> bytes:
    d = fitz.open()
    p = d.new_page(width=595, height=842)
    y = 70
    for row in rows(t, layout):
        for xf, text in row:
            p.insert_text((595 * xf, y), text, fontsize=13)
        y += 26
    return d.tobytes()


def make_image(t: dict, layout: str, width: int = 1654, font_size: int = 34) -> Image.Image:
    img = Image.new("RGB", (width, 1100), "white")
    dr = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=font_size)
    y = 70
    for row in rows(t, layout):
        for xf, text in row:
            dr.text((width * xf, y), text, fill="black", font=font)
        y += int(font_size * 1.8)
    return img


def to_png(img: Image.Image) -> bytes:
    b = io.BytesIO(); img.save(b, "PNG"); return b.getvalue()


def to_jpeg(img: Image.Image, q: int = 90) -> bytes:
    b = io.BytesIO(); img.save(b, "JPEG", quality=q); return b.getvalue()


def scanned_pdf(img: Image.Image) -> bytes:
    d = fitz.open(); p = d.new_page(width=595, height=842)
    p.insert_image(fitz.Rect(0, 0, 595, 595 * img.height / img.width), stream=to_png(img))
    return d.tobytes()


def degrade(img: Image.Image, kind: str, seed: int = 0) -> Image.Image:
    r = random.Random(seed)
    if kind == "blur":
        return img.filter(ImageFilter.GaussianBlur(1.6))
    if kind == "rotate":
        return img.rotate(r.choice([-2.5, 2.5]), expand=True, fillcolor="white", resample=Image.BICUBIC)
    if kind == "lowres":
        return img.resize((img.width // 3, img.height // 3), Image.BILINEAR)
    if kind == "noise":
        px = img.convert("L").load(); w, h = img.size
        out = img.convert("L"); o = out.load()
        for _ in range(w * h // 12):
            x, yy = r.randrange(w), r.randrange(h); o[x, yy] = r.choice([0, 255, 128])
        return out.convert("RGB")
    raise ValueError(kind)


def printed_fields(layout: str) -> list:
    """Fields that are actually printed on a layout (ground truth only counts these)."""
    base = ["customer_id", "previous_reading", "current_reading", "units_consumed", "billing_month", "carpet_area"]
    if layout == "table":
        return [f for f in base if f not in ("billing_month",)] + ["billing_month"]
    return base + ["period_start", "period_end"]
