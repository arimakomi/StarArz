"""
poster_generator.py — رندر پوستر قیمت لحظه‌ای ارز با Pillow (PIL) و فونت فارسی
پشتیبانی کامل از حروف‌چینی راست‌به‌چپ فارسی (arabic-reshaper + python-bidi) و ابعاد دلخواه پوستر پایه.
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

import arabic_reshaper
import jdatetime
from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

PERSIAN_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")

DEFAULT_WIDTH = 1200
DEFAULT_HEIGHT = 675
CHANNEL_HANDLE = "@ArzNegarBot"
POSTER_HEADER_TITLE = "نرخ لحظه‌ای بازار آزاد"
DEFAULT_FONT_BOLD = "fonts/Vazirmatn-Bold.ttf"
DEFAULT_FONT_REGULAR = "fonts/Vazirmatn-Regular.ttf"


@dataclass
class CurrencyPosterData:
    code: str
    name_fa: str
    name_en: str
    price_toman: int
    buy_toman: int
    sell_toman: int
    change_percent: float
    high_24h: int
    low_24h: int
    unit_label_fa: str = "تومان"
    accent_hex: str = "#34D399"


def to_persian_digits(value: str | int | float) -> str:
    return str(value).translate(PERSIAN_DIGITS)


def format_toman(amount: int) -> str:
    return to_persian_digits(f"{int(round(amount)):,}")


def shape_persian(text: str) -> str:
    """اتصال صحیح حروف فارسی و اعمال الگوریتم BiDi برای رندر بی‌نقص در Pillow."""
    reshaped = arabic_reshaper.reshape(text)
    return get_display(reshaped)


def load_font(font_path: str | Path, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = Path(font_path)
    if path.exists():
        return ImageFont.truetype(str(path), size=size)
    for candidate in [
        "/usr/share/fonts/truetype/vazirmatn/Vazirmatn-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]:
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size=size)
    return ImageFont.load_default()


def prepare_base_poster(
    base_image_path: Optional[str | Path],
    size: Tuple[int, int] = (DEFAULT_WIDTH, DEFAULT_HEIGHT),
) -> Image.Image:
    """بارگذاری پوستر پایه و تنظیم دقیق ابعاد بدون کشیدگی تصویر."""
    width, height = size
    if base_image_path and Path(base_image_path).exists():
        raw = Image.open(base_image_path).convert("RGBA")
        canvas = ImageOps.fit(raw, (width, height), method=Image.Resampling.LANCZOS)
        enhancer = ImageEnhance.Brightness(canvas)
        canvas = enhancer.enhance(0.84)
    else:
        canvas = Image.new("RGBA", (width, height), (12, 18, 28, 255))
        draw = ImageDraw.Draw(canvas)
        for y in range(height):
            ratio = y / max(height - 1, 1)
            r = int(10 + 14 * ratio)
            g = int(17 + 22 * ratio)
            b = int(28 + 26 * ratio)
            draw.line([(0, y), (width, y)], fill=(r, g, b, 255))
    return canvas


def render_currency_poster(
    data: CurrencyPosterData,
    base_image_path: Optional[str | Path] = None,
    output_path: Optional[str | Path] = None,
    size: Tuple[int, int] = (DEFAULT_WIDTH, DEFAULT_HEIGHT),
    font_bold_path: str | Path = DEFAULT_FONT_BOLD,
    font_regular_path: str | Path = DEFAULT_FONT_REGULAR,
) -> bytes:
    """پوستر پایه را دریافت کرده، قیمت لحظه‌ای ارز را با فونت فارسی روی آن رندر و خروجی PNG تولید می‌کند."""
    width, height = size
    scale = min(width / 1200.0, height / 675.0)
    pad_x = int(width * 0.065)
    pad_y = int(height * 0.08)

    img = prepare_base_poster(base_image_path, size=size)
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    draw.rectangle([(0, 0), (width, height)], fill=(6, 10, 18, 92))
    draw.rounded_rectangle(
        [(int(24 * scale), int(24 * scale)), (width - int(24 * scale), height - int(24 * scale))],
        radius=int(24 * scale),
        outline=(255, 255, 255, 42),
        width=max(1, int(2 * scale)),
    )

    font_kicker = load_font(font_regular_path, max(18, int(24 * scale)))
    font_title = load_font(font_bold_path, max(32, int(54 * scale)))
    font_code = load_font(font_bold_path, max(20, int(28 * scale)))
    font_price = load_font(font_bold_path, max(54, int(112 * scale)))
    font_unit = load_font(font_regular_path, max(22, int(34 * scale)))
    font_meta = load_font(font_regular_path, max(18, int(25 * scale)))
    font_meta_bold = load_font(font_bold_path, max(20, int(29 * scale)))

    draw.text((width - pad_x, pad_y), shape_persian(POSTER_HEADER_TITLE), font=font_kicker, fill=(203, 213, 225, 230), anchor="ra")
    draw.text((pad_x, pad_y), f"{data.code}  /  {data.name_en}", font=font_code, fill=(148, 163, 184, 235), anchor="la")

    title_y = int(height * 0.21)
    draw.text((width - pad_x, title_y), shape_persian(data.name_fa), font=font_title, fill=(248, 250, 252, 255), anchor="ra")

    is_up = data.change_percent >= 0
    change_color = (52, 211, 153, 255) if is_up else (248, 113, 113, 255)
    arrow = "▲" if is_up else "▼"
    sign = "+" if data.change_percent > 0 else ("-" if data.change_percent < 0 else "")
    change_str = f"{arrow} {sign}{to_persian_digits(f'{abs(data.change_percent):.2f}')}٪"
    draw.text((pad_x, title_y + int(10 * scale)), shape_persian(change_str), font=font_meta_bold, fill=change_color, anchor="la")

    price_y = int(height * 0.48)
    price_text = format_toman(data.price_toman)
    draw.text((width - pad_x + 3, price_y + 4), price_text, font=font_price, fill=(0, 0, 0, 145), anchor="rm")
    draw.text((width - pad_x, price_y), price_text, font=font_price, fill=(255, 255, 255, 255), anchor="rm")
    draw.text((width - pad_x, price_y + int(72 * scale)), shape_persian(data.unit_label_fa), font=font_unit, fill=data.accent_hex, anchor="ra")

    divider_y = int(height * 0.74)
    draw.line([(pad_x, divider_y), (width - pad_x, divider_y)], fill=(255, 255, 255, 38), width=max(1, int(1.5 * scale)))

    stats_y = int(height * 0.79)
    draw.text((width - pad_x, stats_y), shape_persian(f"خرید: {format_toman(data.buy_toman)}   |   فروش: {format_toman(data.sell_toman)}"), font=font_meta, fill=(226, 232, 240, 240), anchor="ra")
    draw.text((pad_x, stats_y), shape_persian(f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}"), font=font_meta, fill=(148, 163, 184, 235), anchor="la")

    footer_y = height - pad_y
    now_jalali = jdatetime.datetime.now()
    jalali_stamp = to_persian_digits(now_jalali.strftime("%Y/%m/%d — %H:%M"))
    draw.text((width - pad_x, footer_y), shape_persian(f"بروزرسانی: {jalali_stamp}"), font=font_meta, fill=(148, 163, 184, 225), anchor="rd")
    draw.text((pad_x, footer_y), CHANNEL_HANDLE, font=font_meta_bold, fill=data.accent_hex, anchor="ld")

    final_img = Image.alpha_composite(img, overlay).convert("RGB")
    buffer = io.BytesIO()
    final_img.save(buffer, format="PNG", optimize=True)
    png_bytes = buffer.getvalue()

    if output_path:
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(png_bytes)

    return png_bytes


if __name__ == "__main__":
    sample = CurrencyPosterData(
        code="USD",
        name_fa="دلار آمریکا",
        name_en="US Dollar",
        price_toman=82450,
        buy_toman=82100,
        sell_toman=82650,
        change_percent=1.24,
        high_24h=82800,
        low_24h=81350,
    )
    render_currency_poster(sample, output_path="output/usd_poster.png")
    print("پوستر با موفقیت تولید شد.")
