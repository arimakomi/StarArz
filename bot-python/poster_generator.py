"""
poster_generator.py — رندر پوستر قیمت لحظه‌ای ارز با Pillow (PIL)، فونت فارسی راست‌چین و لوگوی شفاف StarArz
پشتیبانی هوشمند از HarfBuzz/Raqm (بدون معکوس شدن حروف فارسی!) + قرارگیری خودکار لوگوی بدون بک‌گراند.
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

import arabic_reshaper
import jdatetime
from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps, features

PERSIAN_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
HAS_RAQM = bool(features.check("raqm"))

DEFAULT_WIDTH = 1200
DEFAULT_HEIGHT = 675
DEFAULT_CHANNEL_HANDLE = "@StarArzBot"
POSTER_HEADER_TITLE = "نرخ لحظه‌ای بازار آزاد"
DEFAULT_FONT_BOLD = "fonts/Vazirmatn-Bold.ttf"
DEFAULT_FONT_REGULAR = "fonts/Vazirmatn-Regular.ttf"
DEFAULT_LOGO_PATH = "assets/stararz_logo.png"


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


def draw_persian_text(
    draw: ImageDraw.ImageDraw,
    xy: Tuple[int, int],
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    fill: Tuple[int, int, int, int] | str,
    anchor: str = "ra",
) -> None:
    """
    رندر صحیح و راست‌به‌چپ متن فارسی:
    - اگر libraqm/HarfBuzz در Pillow فعال باشد، متن یونیکد اصلی با direction="rtl" رندر می‌شود.
    - در غیر این صورت، با arabic_reshaper و python-bidi حروف‌چینی می‌شود.
    """
    if HAS_RAQM:
        draw.text(xy, text, font=font, fill=fill, anchor=anchor, direction="rtl", language="fa")
    else:
        reshaped = get_display(arabic_reshaper.reshape(text))
        draw.text(xy, reshaped, font=font, fill=fill, anchor=anchor)


def hex_to_rgba(hex_color: str, alpha: int = 255) -> Tuple[int, int, int, int]:
    cleaned = hex_color.lstrip("#")
    if len(cleaned) == 6:
        return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16), alpha)
    return (52, 211, 153, alpha)


def load_font(font_path: str | Path, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = Path(font_path)
    if path.exists():
        return ImageFont.truetype(str(path), size=size)
    for candidate in [
        Path(__file__).resolve().parent / "fonts" / Path(font_path).name,
        Path("/usr/share/fonts/truetype/vazirmatn/Vazirmatn-Bold.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ]:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size=size)
    return ImageFont.load_default()


def resolve_logo_file(logo_path: Optional[str | Path]) -> Optional[Path]:
    candidates = []
    if logo_path:
        candidates.append(Path(logo_path))
    script_dir = Path(__file__).resolve().parent
    candidates.extend([
        script_dir / "assets" / "stararz_logo.png",
        script_dir.parent / "src" / "assets" / "images" / "stararz_logo.png",
    ])
    for cand in candidates:
        if cand.exists():
            return cand
    return None


def prepare_base_poster(
    base_image_path: Optional[str | Path],
    size: Tuple[int, int] = (DEFAULT_WIDTH, DEFAULT_HEIGHT),
    accent_hex: str = "#34D399",
) -> Image.Image:
    """بارگذاری پوستر پایه و تنظیم دقیق ابعاد بدون کشیدگی تصویر."""
    width, height = size
    if base_image_path and Path(base_image_path).exists():
        raw = Image.open(base_image_path).convert("RGBA")
        canvas = ImageOps.fit(raw, (width, height), method=Image.Resampling.LANCZOS)
        return ImageEnhance.Brightness(canvas).enhance(0.82)

    canvas = Image.new("RGBA", (width, height), (10, 15, 26, 255))
    draw = ImageDraw.Draw(canvas)
    ar, ag, ab, _ = hex_to_rgba(accent_hex, 255)
    for y in range(height):
        ratio = y / max(height - 1, 1)
        r = int(10 + 10 * ratio + (ar * 0.04) * (1 - ratio))
        g = int(16 + 14 * ratio + (ag * 0.05) * (1 - ratio))
        b = int(28 + 18 * ratio + (ab * 0.05) * (1 - ratio))
        draw.line([(0, y), (width, y)], fill=(min(r, 255), min(g, 255), min(b, 255), 255))
    return canvas


def composite_brand_logo(
    overlay: Image.Image,
    logo_file: Path,
    pad_x: int,
    price_y: int,
    scale: float,
    is_vertical: bool,
) -> int:
    """قرارگیری لوگوی شفاف StarArz روی پوستر با هاله نرم پشت حلقه سرمه‌ای؛ عرض رزرو شده را برمی‌گرداند."""
    logo = Image.open(logo_file).convert("RGBA")
    target_w = int((148 if is_vertical else 196) * scale)
    aspect = logo.width / max(1, logo.height)
    target_h = max(1, int(round(target_w / aspect)))
    logo_resized = logo.resize((target_w, target_h), Image.Resampling.LANCZOS)

    logo_x = pad_x
    logo_y = int(price_y - target_h // 2 + 8 * scale)

    # هاله بسیار ظریف و نرم زیر لوگو (بدون کادر) تا حلقه سرمه‌ای روی پس‌زمینه تیره شفاف بماند
    glow_size = int(target_w * 1.45)
    glow = Image.new("RGBA", (glow_size, glow_size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse(
        [(int(glow_size * 0.2), int(glow_size * 0.2)), (int(glow_size * 0.8), int(glow_size * 0.8))],
        fill=(226, 232, 240, 34),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(8, int(26 * scale))))
    gx = logo_x + target_w // 2 - glow_size // 2
    gy = logo_y + target_h // 2 - glow_size // 2
    overlay.alpha_composite(glow, dest=(max(0, gx), max(0, gy)))

    # سایه نرم زیر لوگو
    shadow_alpha = logo_resized.getchannel("A")
    shadow = Image.new("RGBA", logo_resized.size, (0, 0, 0, 110))
    shadow.putalpha(shadow_alpha.point(lambda a: int(a * 0.45)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=max(2, int(6 * scale))))
    overlay.alpha_composite(shadow, dest=(logo_x, logo_y + int(5 * scale)))

    # ترکیب نهایی لوگوی شفاف
    overlay.alpha_composite(logo_resized, dest=(logo_x, logo_y))
    return target_w + int(36 * scale)


def render_currency_poster(
    data: CurrencyPosterData,
    base_image_path: Optional[str | Path] = None,
    output_path: Optional[str | Path] = None,
    size: Tuple[int, int] = (DEFAULT_WIDTH, DEFAULT_HEIGHT),
    font_bold_path: str | Path = DEFAULT_FONT_BOLD,
    font_regular_path: str | Path = DEFAULT_FONT_REGULAR,
    channel_handle: str = DEFAULT_CHANNEL_HANDLE,
    image_format: str = "JPEG",
    logo_path: Optional[str | Path] = DEFAULT_LOGO_PATH,
    show_logo: bool = True,
) -> bytes:
    """
    پوستر پایه را با ابعاد مشخص دریافت کرده، لوگوی شفاف StarArz و قیمت لحظه‌ای ارز را با فونت فارسی راست‌چین
    روی آن رندر می‌کند و خروجی سریع (JPEG بهینه یا PNG) برای ارسال فوری در تلگرام تولید می‌کند.
    """
    width, height = size
    scale = min(width / 1200.0, height / 675.0)
    pad_x = int(width * 0.068)
    pad_y = int(height * 0.082)
    is_vertical = height >= width

    img = prepare_base_poster(base_image_path, size=size, accent_hex=data.accent_hex)
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    accent_rgba = hex_to_rgba(data.accent_hex, 255)
    accent_soft = hex_to_rgba(data.accent_hex, 42)

    draw.rectangle([(0, 0), (width, height)], fill=(6, 10, 18, 96))
    inset = int(24 * scale)
    draw.rounded_rectangle(
        [(inset, inset), (width - inset, height - inset)],
        radius=int(24 * scale),
        outline=(255, 255, 255, 44),
        width=max(1, int(2 * scale)),
    )
    draw.line(
        [(width - pad_x, inset), (width - pad_x - int(150 * scale), inset)],
        fill=accent_rgba,
        width=max(2, int(4 * scale)),
    )

    font_kicker = load_font(font_regular_path, max(18, int(24 * scale)))
    font_title = load_font(font_bold_path, max(34, int(56 * scale)))
    font_code = load_font(font_bold_path, max(20, int(26 * scale)))
    font_unit = load_font(font_regular_path, max(22, int(34 * scale)))
    font_meta = load_font(font_regular_path, max(18, int(24 * scale)))
    font_meta_bold = load_font(font_bold_path, max(20, int(28 * scale)))

    # هدر بالا: راست (عنوان مرجع فارسی) | چپ (کد و نام انگلیسی)
    draw_persian_text(
        draw,
        (width - pad_x, pad_y),
        POSTER_HEADER_TITLE,
        font=font_kicker,
        fill=(203, 213, 225, 232),
        anchor="ra",
    )
    draw.text(
        (pad_x, pad_y + int(2 * scale)),
        f"{data.code}  /  {data.name_en}",
        font=font_code,
        fill=(148, 163, 184, 235),
        anchor="la",
    )

    # ردیف عنوان فارسی ارز (راست) + نشانگر درصد تغییر (چپ)
    title_y = int(height * (0.19 if is_vertical else 0.20))
    draw_persian_text(
        draw,
        (width - pad_x, title_y),
        data.name_fa,
        font=font_title,
        fill=(248, 250, 252, 255),
        anchor="ra",
    )

    is_up = data.change_percent >= 0
    change_color = (52, 211, 153, 255) if is_up else (248, 113, 113, 255)
    tri_x = pad_x
    tri_cy = title_y + int(30 * scale)
    tri_s = int(9 * scale)
    if is_up:
        draw.polygon([(tri_x, tri_cy + tri_s), (tri_x + tri_s * 2, tri_cy + tri_s), (tri_x + tri_s, tri_cy - tri_s)], fill=change_color)
    else:
        draw.polygon([(tri_x, tri_cy - tri_s), (tri_x + tri_s * 2, tri_cy - tri_s), (tri_x + tri_s, tri_cy + tri_s)], fill=change_color)

    sign = "+" if data.change_percent > 0 else ("-" if data.change_percent < 0 else "")
    change_str = f"{sign}{to_persian_digits(f'{abs(data.change_percent):.2f}')}%"
    draw.text(
        (tri_x + int(28 * scale), title_y + int(14 * scale)),
        change_str,
        font=font_meta_bold,
        fill=change_color,
        anchor="la",
    )

    # لوگوی شفاف StarArz در سمت چپ (مقابل قیمت اصلی)
    price_y = int(height * (0.44 if is_vertical else 0.48))
    resolved_logo = resolve_logo_file(logo_path) if show_logo else None
    if resolved_logo:
        reserved_left = composite_brand_logo(overlay, resolved_logo, pad_x, price_y, scale, is_vertical)
        draw = ImageDraw.Draw(overlay)
    else:
        badge_w = int(170 * scale)
        badge_h = int(74 * scale)
        badge_y = price_y - badge_h // 2
        draw.rounded_rectangle(
            [(pad_x, badge_y), (pad_x + badge_w, badge_y + badge_h)],
            radius=int(14 * scale),
            fill=accent_soft,
            outline=hex_to_rgba(data.accent_hex, 120),
            width=max(1, int(1.5 * scale)),
        )
        draw.text(
            (pad_x + badge_w // 2, price_y),
            data.code,
            font=font_meta_bold,
            fill=(248, 250, 252, 240),
            anchor="mm",
        )
        reserved_left = badge_w + int(32 * scale)

    # قیمت اصلی با تنظیم خودکار اندازه فونت تا هرگز با لوگوی سمت چپ تداخل نکند
    price_text = format_toman(data.price_toman)
    base_price_size = 72 if len(price_text) >= 12 else (86 if len(price_text) >= 10 else (100 if len(price_text) >= 8 else 116))
    price_font_px = max(40, int(base_price_size * scale))
    max_price_width = max(220, width - pad_x * 2 - reserved_left)
    font_price = load_font(font_bold_path, price_font_px)
    bbox = draw.textbbox((0, 0), price_text, font=font_price)
    text_w = bbox[2] - bbox[0]
    if text_w > max_price_width and text_w > 0:
        price_font_px = max(34, int(price_font_px * (max_price_width / text_w)))
        font_price = load_font(font_bold_path, price_font_px)

    draw.text(
        (width - pad_x + int(3 * scale), price_y + int(4 * scale)),
        price_text,
        font=font_price,
        fill=(0, 0, 0, 150),
        anchor="rm",
    )
    draw.text(
        (width - pad_x, price_y),
        price_text,
        font=font_price,
        fill=(255, 255, 255, 255),
        anchor="rm",
    )
    draw_persian_text(
        draw,
        (width - pad_x, price_y + int(price_font_px * 0.58)),
        data.unit_label_fa,
        font=font_unit,
        fill=accent_rgba,
        anchor="ra",
    )

    # خط جداکننده افقی
    divider_y = int(height * (0.72 if is_vertical else 0.73))
    draw.line(
        [(pad_x, divider_y), (width - pad_x, divider_y)],
        fill=(255, 255, 255, 42),
        width=max(1, int(1.5 * scale)),
    )

    stats_y = int(height * 0.775)
    buy_sell_text = f"خرید: {format_toman(data.buy_toman)}   |   فروش: {format_toman(data.sell_toman)}"
    range_text = f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}"

    draw_persian_text(
        draw,
        (width - pad_x, stats_y),
        buy_sell_text,
        font=font_meta,
        fill=(226, 232, 240, 245),
        anchor="ra",
    )
    draw_persian_text(
        draw,
        (width - pad_x if is_vertical else pad_x, stats_y + int(44 * scale) if is_vertical else stats_y),
        range_text,
        font=font_meta,
        fill=(148, 163, 184, 238),
        anchor="ra" if is_vertical else "la",
    )

    footer_y = height - pad_y
    now_jalali = jdatetime.datetime.now()
    jalali_stamp = to_persian_digits(now_jalali.strftime("%Y/%m/%d  ·  ساعت %H:%M"))
    draw_persian_text(
        draw,
        (width - pad_x, footer_y),
        f"بروزرسانی: {jalali_stamp}",
        font=font_meta,
        fill=(148, 163, 184, 228),
        anchor="rd",
    )
    draw.text(
        (pad_x, footer_y),
        channel_handle,
        font=font_meta_bold,
        fill=accent_rgba,
        anchor="ld",
    )

    final_img = Image.alpha_composite(img, overlay).convert("RGB")
    buffer = io.BytesIO()

    out_fmt = image_format.upper()
    if output_path and str(output_path).lower().endswith(".png"):
        out_fmt = "PNG"

    if out_fmt == "JPEG":
        final_img.save(buffer, format="JPEG", quality=92, optimize=True, progressive=True)
    else:
        final_img.save(buffer, format="PNG", optimize=True)

    img_bytes = buffer.getvalue()
    if output_path:
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(img_bytes)

    return img_bytes


if __name__ == "__main__":
    sample = CurrencyPosterData(
        code="USD",
        name_fa="دلار آمریکا",
        name_en="US Dollar",
        price_toman=295000,
        buy_toman=293800,
        sell_toman=296200,
        change_percent=-1.35,
        high_24h=300000,
        low_24h=295000,
    )
    render_currency_poster(
        sample,
        base_image_path="assets/base_poster_usd.jpg",
        output_path="output/usd_poster.png",
        image_format="PNG",
    )
    print(f"پوستر تست با لوگوی StarArz در output/usd_poster.png ذخیره شد (raqm={HAS_RAQM}).")
