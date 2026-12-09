import { CurrencyRate, GroupBotSettings, PosterConfig } from './currencyData';

export const STARARZ_REPO_URL = 'https://github.com/arimakomi/StarArz';
export const STARARZ_QUICK_INSTALL_CMD =
  'bash <(curl -Ls https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh)';
export const STARARZ_QUICK_UPDATE_CMD =
  'bash <(curl -4Ls --http1.1 https://raw.githubusercontent.com/arimakomi/StarArz/main/update.sh)';

export function generatePosterPythonScript(config: PosterConfig): string {
  const safeHandle = config.channelHandle.replace(/["'\\]/g, '');
  const safeTitle = config.botTitle.replace(/["'\\]/g, '');
  const safeFont = config.fontFamilyName.replace(/["'\\]/g, '') || 'Vazirmatn-Bold.ttf';

  return `"""
poster_generator.py — رندر فوق‌سریع پوستر قیمت لحظه‌ای ارز با Pillow (PIL) و کش قالب آماده در حافظه
تشخیص هوشمند libraqm/HarfBuzz + کش فونت و قالب پایه + ذخیره سریع JPEG برای ارسال آنی در تلگرام.
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Dict, Iterable, Optional, Tuple

import arabic_reshaper
import jdatetime
from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps, features

PERSIAN_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
HAS_RAQM = bool(features.check("raqm"))

DEFAULT_WIDTH = ${config.width}
DEFAULT_HEIGHT = ${config.height}
DEFAULT_CHANNEL_HANDLE = "${safeHandle}"
POSTER_HEADER_TITLE = "${safeTitle}"
DEFAULT_FONT_BOLD = "fonts/${safeFont}"
DEFAULT_FONT_REGULAR = "fonts/Vazirmatn-Regular.ttf"
DEFAULT_LOGO_PATH = "assets/stararz_logo.png"
SHOW_BRAND_LOGO = ${config.showBrandLogo ? 'True' : 'False'}

# کش حافظه‌ای قالب پایه آماده (پس‌زمینه + کادر + لوگوی شفاف) برای حذف پردازش تکراری در هر درخواست
_BASE_TEMPLATE_CACHE: Dict[Tuple[str, Tuple[int, int], str, str, bool], Tuple[Image.Image, int]] = {}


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
    fill: Tuple[int, int, int] | Tuple[int, int, int, int] | str,
    anchor: str = "ra",
) -> None:
    """در حضور libraqm متن یونیکد با direction="rtl" رندر می‌شود تا حروف دوباره معکوس نشوند."""
    if HAS_RAQM:
        draw.text(xy, text, font=font, fill=fill, anchor=anchor, direction="rtl", language="fa")
    else:
        reshaped = get_display(arabic_reshaper.reshape(text))
        draw.text(xy, reshaped, font=font, fill=fill, anchor=anchor)


def hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    cleaned = hex_color.lstrip("#")
    if len(cleaned) == 6:
        return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
    return (52, 211, 153)


@lru_cache(maxsize=64)
def _load_font_cached(resolved_path: str, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = Path(resolved_path)
    if path.exists():
        return ImageFont.truetype(str(path), size=size)
    for candidate in [
        Path(__file__).resolve().parent / "fonts" / path.name,
        Path("/usr/share/fonts/truetype/vazirmatn/Vazirmatn-Bold.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ]:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size=size)
    return ImageFont.load_default()


def load_font(font_path: str | Path, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    return _load_font_cached(str(font_path), int(size))


def _build_fast_gradient(width: int, height: int, accent_hex: str) -> Image.Image:
    ar, ag, ab = hex_to_rgb(accent_hex)
    strip_h = 256
    strip = Image.new("RGB", (1, strip_h))
    px = []
    for y in range(strip_h):
        ratio = y / (strip_h - 1)
        r = min(255, int(10 + 10 * ratio + (ar * 0.04) * (1 - ratio)))
        g = min(255, int(16 + 14 * ratio + (ag * 0.05) * (1 - ratio)))
        b = min(255, int(28 + 18 * ratio + (ab * 0.05) * (1 - ratio)))
        px.append((r, g, b))
    strip.putdata(px)
    return strip.resize((width, height), resample=Image.Resampling.BILINEAR)


def get_cached_base_template(
    base_image_path: Optional[str | Path],
    size: Tuple[int, int],
    accent_hex: str,
    logo_path: str | Path = DEFAULT_LOGO_PATH,
    show_logo: bool = SHOW_BRAND_LOGO,
) -> Tuple[Image.Image, int]:
    key = (str(base_image_path or ""), size, accent_hex.upper(), str(logo_path), bool(show_logo))
    cached = _BASE_TEMPLATE_CACHE.get(key)
    if cached is not None:
        return cached

    width, height = size
    scale = min(width / 1200.0, height / 675.0)
    pad_x = int(width * 0.068)
    inset = int(24 * scale)
    price_y = int(height * 0.48)
    ar, ag, ab = hex_to_rgb(accent_hex)

    if base_image_path and Path(base_image_path).exists():
        raw = Image.open(base_image_path).convert("RGB")
        bg = ImageOps.fit(raw, (width, height), method=Image.Resampling.LANCZOS)
        bg = ImageEnhance.Brightness(bg).enhance(0.82)
    else:
        bg = _build_fast_gradient(width, height, accent_hex)

    canvas = bg.convert("RGBA")
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    odraw.rectangle([(0, 0), (width, height)], fill=(6, 10, 18, 96))
    odraw.rounded_rectangle(
        [(inset, inset), (width - inset, height - inset)],
        radius=int(24 * scale),
        outline=(255, 255, 255, 44),
        width=max(1, int(2 * scale)),
    )
    odraw.line(
        [(width - pad_x, inset), (width - pad_x - int(150 * scale), inset)],
        fill=(ar, ag, ab, 255),
        width=max(2, int(4 * scale)),
    )
    divider_y = int(height * 0.73)
    odraw.line([(pad_x, divider_y), (width - pad_x, divider_y)], fill=(255, 255, 255, 42), width=max(1, int(1.5 * scale)))

    reserved_left = int(110 * scale)
    logo_file = Path(logo_path)
    if not logo_file.exists():
        logo_file = Path(__file__).resolve().parent / "assets" / "stararz_logo.png"
    if show_logo and logo_file.exists():
        logo = Image.open(logo_file).convert("RGBA")
        logo_w = int(196 * scale)
        logo_h = max(1, int(round(logo_w / (logo.width / max(1, logo.height)))))
        logo_resized = logo.resize((logo_w, logo_h), Image.Resampling.LANCZOS)
        logo_x, logo_y = pad_x, int(price_y - logo_h // 2 + 8 * scale)
        halo = Image.new("RGBA", (logo_w + 56, logo_h + 56), (0, 0, 0, 0))
        hdraw = ImageDraw.Draw(halo)
        hdraw.ellipse([(14, 14), (logo_w + 42, logo_h + 42)], fill=(ar, ag, ab, 36))
        halo = halo.filter(ImageFilter.GaussianBlur(radius=18))
        overlay.alpha_composite(halo, dest=(max(0, logo_x - 28), max(0, logo_y - 28)))
        overlay.alpha_composite(logo_resized, dest=(logo_x, logo_y))
        reserved_left = logo_w + int(36 * scale)

    baked_rgb = Image.alpha_composite(canvas, overlay).convert("RGB")
    _BASE_TEMPLATE_CACHE[key] = (baked_rgb, reserved_left)
    return baked_rgb, reserved_left


def prewarm_poster_templates(
    themes: Iterable[Tuple[Optional[str | Path], str]] = ((None, "#34D399"), (None, "#38BDF8"), (None, "#F59E0B"), (None, "#A78BFA")),
    size: Tuple[int, int] = (DEFAULT_WIDTH, DEFAULT_HEIGHT),
    font_bold_path: str | Path = DEFAULT_FONT_BOLD,
    font_regular_path: str | Path = DEFAULT_FONT_REGULAR,
) -> None:
    """پیش‌گرم کردن کش قالب‌ها و فونت‌ها هنگام شروع ربات برای رندر زیر ۵۰ میلی‌ثانیه."""
    scale = min(size[0] / 1200.0, size[1] / 675.0)
    for base_path, accent in themes:
        get_cached_base_template(base_path, size=size, accent_hex=accent)
    for fsize in (24, 26, 28, 34, 56, 78, 94, 116):
        load_font(font_bold_path, max(18, int(fsize * scale)))
        load_font(font_regular_path, max(18, int(fsize * scale)))


def render_currency_poster(
    data: CurrencyPosterData,
    base_image_path: Optional[str | Path] = None,
    output_path: Optional[str | Path] = None,
    size: Tuple[int, int] = (DEFAULT_WIDTH, DEFAULT_HEIGHT),
    font_bold_path: str | Path = DEFAULT_FONT_BOLD,
    font_regular_path: str | Path = DEFAULT_FONT_REGULAR,
    channel_handle: str = DEFAULT_CHANNEL_HANDLE,
    image_format: str = "JPEG",
) -> bytes:
    width, height = size
    scale = min(width / 1200.0, height / 675.0)
    pad_x = int(width * 0.068)
    pad_y = int(height * 0.082)
    accent_rgb = hex_to_rgb(data.accent_hex)

    # کپی فوری از قالب آماده در رم (بدون باز کردن مجدد تصویر پس‌زمینه، لوگو یا Blur)
    base_rgb, reserved_left = get_cached_base_template(base_image_path, size=size, accent_hex=data.accent_hex)
    final_img = base_rgb.copy()
    draw = ImageDraw.Draw(final_img)

    font_kicker = load_font(font_regular_path, max(18, int(24 * scale)))
    font_title = load_font(font_bold_path, max(34, int(56 * scale)))
    font_code = load_font(font_bold_path, max(20, int(26 * scale)))
    font_unit = load_font(font_regular_path, max(22, int(34 * scale)))
    font_meta = load_font(font_regular_path, max(18, int(24 * scale)))
    font_meta_bold = load_font(font_bold_path, max(20, int(28 * scale)))

    price_text = format_toman(data.price_toman)
    base_price_size = 78 if len(price_text) >= 11 else (94 if len(price_text) >= 9 else 116)
    font_price = load_font(font_bold_path, max(46, int(base_price_size * scale)))

    draw_persian_text(draw, (width - pad_x, pad_y), POSTER_HEADER_TITLE, font=font_kicker, fill=(203, 213, 225), anchor="ra")
    draw.text((pad_x, pad_y + int(2 * scale)), f"{data.code}  /  {data.name_en}", font=font_code, fill=(148, 163, 184), anchor="la")

    title_y = int(height * 0.20)
    draw_persian_text(draw, (width - pad_x, title_y), data.name_fa, font=font_title, fill=(248, 250, 252), anchor="ra")

    is_up = data.change_percent >= 0
    change_color = (52, 211, 153) if is_up else (248, 113, 113)
    tri_x, tri_cy, tri_s = pad_x, title_y + int(30 * scale), int(9 * scale)
    if is_up:
        draw.polygon([(tri_x, tri_cy + tri_s), (tri_x + tri_s * 2, tri_cy + tri_s), (tri_x + tri_s, tri_cy - tri_s)], fill=change_color)
    else:
        draw.polygon([(tri_x, tri_cy - tri_s), (tri_x + tri_s * 2, tri_cy - tri_s), (tri_x + tri_s, tri_cy + tri_s)], fill=change_color)

    sign = "+" if data.change_percent > 0 else ("-" if data.change_percent < 0 else "")
    draw.text((tri_x + int(28 * scale), title_y + int(14 * scale)), f"{sign}{to_persian_digits(f'{abs(data.change_percent):.2f}')}%", font=font_meta_bold, fill=change_color, anchor="la")

    price_y = int(height * 0.48)
    max_price_w = max(220, width - pad_x * 2 - reserved_left)
    bbox = draw.textbbox((0, 0), price_text, font=font_price)
    if (bbox[2] - bbox[0]) > max_price_w and (bbox[2] - bbox[0]) > 0:
        fitted = max(34, int(int(base_price_size * scale) * (max_price_w / (bbox[2] - bbox[0]))))
        font_price = load_font(font_bold_path, fitted)

    draw.text((width - pad_x + int(3 * scale), price_y + int(4 * scale)), price_text, font=font_price, fill=(6, 10, 18), anchor="rm")
    draw.text((width - pad_x, price_y), price_text, font=font_price, fill=(255, 255, 255), anchor="rm")
    draw_persian_text(draw, (width - pad_x, price_y + int(base_price_size * 0.58 * scale)), data.unit_label_fa, font=font_unit, fill=accent_rgb, anchor="ra")

    stats_y = int(height * 0.775)
    ${
      config.showBuySell
        ? `draw_persian_text(draw, (width - pad_x, stats_y), f"خرید: {format_toman(data.buy_toman)}   |   فروش: {format_toman(data.sell_toman)}", font=font_meta, fill=(226, 232, 240), anchor="ra")`
        : `# نمایش خرید/فروش غیرفعال است`
    }
    ${
      config.showHighLow
        ? `draw_persian_text(draw, (pad_x, stats_y), f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}", font=font_meta, fill=(148, 163, 184), anchor="la")`
        : `# نمایش بازه روزانه غیرفعال است`
    }

    footer_y = height - pad_y
    now_jalali = jdatetime.datetime.now()
    jalali_stamp = to_persian_digits(now_jalali.strftime("%Y/%m/%d  ·  ساعت %H:%M"))
    ${
      config.showJalaliTime
        ? `draw_persian_text(draw, (width - pad_x, footer_y), f"بروزرسانی: {jalali_stamp}", font=font_meta, fill=(148, 163, 184), anchor="rd")`
        : `# نمایش تاریخ شمسی غیرفعال است`
    }
    ${
      config.showBrandWatermark
        ? `draw.text((pad_x, footer_y), channel_handle, font=font_meta_bold, fill=accent_rgb, anchor="ld")`
        : `# واترمارک برند غیرفعال است`
    }

    buffer = io.BytesIO()
    out_fmt = "PNG" if (output_path and str(output_path).lower().endswith(".png")) else image_format.upper()
    if out_fmt == "JPEG":
        # ذخیره سریع تک‌گذره JPEG بدون optimize چندگذره برای کمترین تأخیر
        final_img.save(buffer, format="JPEG", quality=85, subsampling=1)
    else:
        final_img.save(buffer, format="PNG", compress_level=3)
    img_bytes = buffer.getvalue()

    if output_path:
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(img_bytes)
    return img_bytes
`;
}

export function generateTelegramBotPythonScript(
  config: PosterConfig,
  groupSettings: GroupBotSettings,
  currencies: CurrencyRate[],
): string {
  const keywordLines = currencies
    .map((c) => {
      const kws = [...c.keywords, ...(groupSettings.customKeywords[c.code] ?? [])]
        .map((k) => `"${k.replace(/"/g, '\\"')}"`)
        .join(', ');
      return `    "${c.code}": [${kws}],`;
    })
    .join('\n');

  const marketLines = currencies
    .map(
      (c) =>
        `    "${c.code}": CurrencyPosterData("${c.code}", "${c.nameFa}", "${c.nameEn}", ${c.priceToman}, ${c.buyToman}, ${c.sellToman}, ${c.changePercent}, ${c.high24h}, ${c.low24h}, unit_label_fa="${c.unitLabelFa}"),`,
    )
    .join('\n');

  return `"""
bot.py — ربات تلگرام StarArz با ${currencies.length} ارز، کش آنی file_id، همگام‌سازی پس‌زمینه، و خاموش/روشن کردن مینی‌اپ (/miniapp on|off)
"""

from __future__ import annotations

import asyncio
import io
import logging
import os
import re
import time
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from dotenv import load_dotenv
from telegram import (
    CopyTextButton,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    MenuButtonDefault,
    MenuButtonWebApp,
    ReplyKeyboardMarkup,
    ReplyParameters,
    Update,
    WebAppInfo,
)
from telegram.constants import ChatAction
from telegram.error import BadRequest, Forbidden, TelegramError, TimedOut
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)
from telegram.request import HTTPXRequest

from market_fetcher import sync_live_market_data
from poster_generator import (
    CurrencyPosterData,
    format_toman,
    prewarm_poster_templates,
    render_currency_poster,
)

load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("stararz")

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"
BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"].strip()
RAW_MINI_APP_URL = os.environ.get("MINI_APP_URL", "").strip()
MINI_APP_URL_VALID = RAW_MINI_APP_URL.startswith("https://") and "your-domain.com" not in RAW_MINI_APP_URL
MINI_APP_ENABLED = ${groupSettings.includeMiniAppButton ? 'os.environ.get("MINI_APP_ENABLED", "true").strip().lower() not in ("0", "false", "off", "no")' : 'os.environ.get("MINI_APP_ENABLED", "false").strip().lower() in ("1", "true", "on", "yes")'}
ADMIN_USER_IDS: Set[int] = {
    int(x.strip()) for x in os.environ.get("ADMIN_USER_IDS", "").split(",") if x.strip().isdigit()
}
GROUP_COOLDOWN_SECONDS = ${groupSettings.cooldownSeconds}
GROUP_REPLY_TO_MESSAGE = ${groupSettings.replyToMessage ? 'True' : 'False'}
STRICT_GROUP_MATCHING = ${groupSettings.strictGroupMatching ? 'True' : 'False'}
MARKET_REFRESH_INTERVAL = int(os.environ.get("MARKET_REFRESH_INTERVAL", "60"))
BOT_HANDLE = "@StarArzBot"  # به‌صورت خودکار هنگام اجرا از توکن (get_me) جایگزین می‌شود
BOT_USERNAME = "StarArzBot"

MARKET_DATA: Dict[str, CurrencyPosterData] = {
${marketLines}
}

CURRENCY_KEYWORDS: Dict[str, List[str]] = {
${keywordLines}
}

_group_last_sent: Dict[tuple[int, str], float] = {}
# کش file_id تلگرام در پنجره ۳ دقیقه‌ای (ارسال تکراری در گروه‌ها با حجم ۰ کیلوبایت در ~۴۰ms)
_telegram_file_id_cache: Dict[Tuple[str, int, str, int], str] = {}
_bg_sync_task: Optional[asyncio.Task] = None


def is_mini_app_active() -> bool:
    return bool(MINI_APP_ENABLED and MINI_APP_URL_VALID)


def persist_mini_app_flag(enabled: bool) -> None:
    """ذخیره دائمی وضعیت مینی‌اپ در فایل .env."""
    value = "true" if enabled else "false"
    lines: List[str] = []
    if ENV_FILE.exists():
        lines = ENV_FILE.read_text(encoding="utf-8").splitlines()
    found = False
    new_lines: List[str] = []
    for line in lines:
        if line.strip().startswith("MINI_APP_ENABLED="):
            new_lines.append(f'MINI_APP_ENABLED="{value}"')
            found = True
        else:
            new_lines.append(line)
    if not found:
        new_lines.append(f'MINI_APP_ENABLED="{value}"')
    ENV_FILE.write_text("\\n".join(new_lines) + "\\n", encoding="utf-8")
    try:
        os.chmod(ENV_FILE, 0o600)
    except OSError:
        pass


_NON_WORD_RE = re.compile(r"[^\\w\\s]+", flags=re.UNICODE)
_URL_RE = re.compile(r"(https?://|t\\.me/|www\\.)", flags=re.IGNORECASE)
_PRICE_INTENT_WORDS = {
    "قیمت", "قیمتش", "نرخ", "نرخش", "چنده", "چقدره", "چقدر", "تومنه", "تومانه",
    "فی", "مظنه", "پوستر", "بفرست", "بده", "بگو", "استعلام", "تابلو", "price", "rate",
}
_SAFE_MODIFIERS = _PRICE_INTENT_WORDS | {
    "امروز", "الان", "فعلی", "جدید", "لحظه", "ای", "لطفا", "ممنون", "سلام",
    "بچه", "ها", "دوستان", "اقا", "داداش", "تومان", "تومن", "ازاد", "صرافی", "ارز", "چند", "شده",
}
_AMBIGUOUS_SINGLE = {
    "درهم", "درام", "لاری", "دوج", "افغانی", "انس", "تون", "ین", "دینار", "طلای", "کرون",
    "try", "sol", "ton", "rub", "gel", "cad", "aud", "amd", "sar", "eth", "coin", "gold",
}


def normalize_fa(text: str) -> str:
    trans = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    cleaned = (
        text.lower()
        .translate(trans)
        .replace("ي", "ی")
        .replace("ك", "ک")
        .replace("ة", "ه")
        .replace("أ", "ا")
        .replace("إ", "ا")
        .replace("آ", "ا")
        .replace("\\u200c", " ")
        .replace("_", " ")
    )
    return " ".join(_NON_WORD_RE.sub(" ", cleaned).split())


def detect_currency_code(text: str, is_group: bool = False, strict: bool = STRICT_GROUP_MATCHING) -> Optional[str]:
    if not text or not text.strip():
        return None
    if is_group and strict and (len(text) > 140 or _URL_RE.search(text)):
        return None
    norm = normalize_fa(text)
    tokens = norm.split()
    if not tokens or (is_group and strict and len(tokens) > 18):
        return None

    candidates = []
    for code, keywords in CURRENCY_KEYWORDS.items():
        for kw in keywords + [code, MARKET_DATA[code].name_fa]:
            nkw = normalize_fa(kw)
            kw_toks = tuple(nkw.split())
            if len(nkw) >= 2 and kw_toks:
                candidates.append((len(kw_toks), len(nkw), code, nkw, kw_toks))
    candidates.sort(reverse=True)

    for kw_len, _clen, code, nkw, kw_toks in candidates:
        match_start = -1
        for i in range(len(tokens) - kw_len + 1):
            if tuple(tokens[i : i + kw_len]) == kw_toks:
                match_start = i
                break
        if match_start == -1:
            continue
        remaining = tokens[:match_start] + tokens[match_start + kw_len :]
        if not remaining:
            if is_group and strict and kw_len == 1 and nkw in _AMBIGUOUS_SINGLE and text.strip() != nkw.upper():
                continue
            return code
        if not strict:
            return code
        has_intent = any(t in _PRICE_INTENT_WORDS for t in remaining) or any(
            tokens[i] == "چند" and (i >= match_start + kw_len or (i + 1 < len(tokens) and tokens[i + 1] in ("شده", "تومن", "تومان")))
            for i in range(len(tokens))
        )
        if kw_len == 1 and nkw in _AMBIGUOUS_SINGLE:
            if has_intent:
                return code
            continue
        if has_intent or (len(remaining) <= 3 and all(t in _SAFE_MODIFIERS and t != "چند" for t in remaining)):
            return code
    return None


def currency_inline_keyboard(data: CurrencyPosterData, is_group: bool = False) -> InlineKeyboardMarkup:
    """دکمه web_app فقط در پی‌وی مجاز است؛ در گروه برای جلوگیری از Button_type_invalid لینک امن t.me استفاده می‌شود."""
    copy_payload = f"{data.name_fa}: {format_toman(data.price_toman)} {data.unit_label_fa}"
    rows = [[
        InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"refresh:{data.code}"),
        InlineKeyboardButton("کپی قیمت", copy_text=CopyTextButton(text=copy_payload)),
    ]]
    if is_mini_app_active():
        if is_group:
            rows.append([InlineKeyboardButton(f"مینی‌اپ مبدل {data.name_fa}", url=f"https://t.me/{BOT_USERNAME}?start=miniapp_{data.code}")])
        else:
            sep = "&" if "?" in RAW_MINI_APP_URL else "?"
            rows.append([InlineKeyboardButton(f"مینی‌اپ مبدل {data.name_fa}", web_app=WebAppInfo(url=f"{RAW_MINI_APP_URL}{sep}currency={data.code}"))])
    if not is_group:
        rows.append([InlineKeyboardButton("ارسال نرخ در گروه", switch_inline_query=data.name_fa)])
    return InlineKeyboardMarkup(rows)


async def _apply_chat_menu_button(bot, chat_id: Optional[int] = None) -> None:
    try:
        button = (
            MenuButtonWebApp(text="نرخ‌سنج زنده", web_app=WebAppInfo(url=RAW_MINI_APP_URL))
            if is_mini_app_active()
            else MenuButtonDefault()
        )
        await bot.set_chat_menu_button(chat_id=chat_id, menu_button=button)
    except TelegramError:
        pass


async def _background_market_loop() -> None:
    """همگام‌سازی خودکار قیمت‌ها در پس‌زمینه تا هیچ پیامی منتظر HTTP نماند."""
    while True:
        try:
            await asyncio.wait_for(sync_live_market_data(MARKET_DATA, force=True), timeout=15.0)
        except Exception as exc:
            logger.debug("Background market sync skipped: %s", exc)
        await asyncio.sleep(max(20, MARKET_REFRESH_INTERVAL))


async def send_currency_poster(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    code: str,
    is_group: bool = False,
    force_refresh: bool = False,
) -> None:
    if force_refresh:
        try:
            await asyncio.wait_for(sync_live_market_data(MARKET_DATA, force=True), timeout=4.5)
        except Exception:
            pass

    data = MARKET_DATA.get(code)
    if not data or not update.effective_message or not update.effective_chat:
        return

    caption = (
        f"<b>{data.name_fa} ({data.code})</b>\\n"
        f"قیمت لحظه‌ای: <b>{format_toman(data.price_toman)} {data.unit_label_fa}</b>\\n"
        f"خرید: {format_toman(data.buy_toman)}  |  فروش: {format_toman(data.sell_toman)}\\n"
        f"{BOT_HANDLE}"
    )
    markup = currency_inline_keyboard(data, is_group=is_group)
    reply_kwargs = {}
    if is_group and getattr(update.effective_message, "is_topic_message", False) and update.effective_message.message_thread_id:
        reply_kwargs["message_thread_id"] = update.effective_message.message_thread_id
    if is_group and GROUP_REPLY_TO_MESSAGE:
        reply_kwargs["reply_parameters"] = ReplyParameters(
            message_id=update.effective_message.message_id,
            allow_sending_without_reply=True,
        )

    bucket_3min = int(time.time() // 180)
    cache_key = (code, data.price_toman, BOT_HANDLE, bucket_3min)
    cached_file_id = _telegram_file_id_cache.get(cache_key)

    if cached_file_id:
        try:
            await context.bot.send_photo(
                chat_id=update.effective_chat.id,
                photo=cached_file_id,
                caption=caption,
                parse_mode="HTML",
                reply_markup=markup,
                **reply_kwargs,
            )
            return
        except TelegramError:
            _telegram_file_id_cache.pop(cache_key, None)

    if not is_group:
        asyncio.create_task(context.bot.send_chat_action(chat_id=update.effective_chat.id, action=ChatAction.UPLOAD_PHOTO))

    jpeg_bytes = await asyncio.to_thread(
        render_currency_poster,
        data,
        None,
        None,
        (${config.width}, ${config.height}),
        BASE_DIR / "fonts" / "Vazirmatn-Bold.ttf",
        BASE_DIR / "fonts" / "Vazirmatn-Regular.ttf",
        BOT_HANDLE,
        "JPEG",
    )

    for _ in range(2):
        try:
            photo = io.BytesIO(jpeg_bytes)
            photo.name = f"{code.lower()}_poster.jpg"
            sent = await context.bot.send_photo(
                chat_id=update.effective_chat.id,
                photo=photo,
                caption=caption,
                parse_mode="HTML",
                reply_markup=markup,
                read_timeout=25.0,
                write_timeout=25.0,
                connect_timeout=12.0,
                **reply_kwargs,
            )
            if sent and sent.photo:
                if len(_telegram_file_id_cache) > 256:
                    _telegram_file_id_cache.clear()
                _telegram_file_id_cache[cache_key] = sent.photo[-1].file_id
            return
        except TimedOut:
            await asyncio.sleep(0.5)
        except (BadRequest, Forbidden, TelegramError):
            break

    await context.bot.send_message(
        chat_id=update.effective_chat.id,
        text=caption,
        parse_mode="HTML",
        reply_markup=markup,
        **reply_kwargs,
    )


async def post_init(app: Application) -> None:
    global BOT_HANDLE, BOT_USERNAME, _bg_sync_task
    me = await app.bot.get_me()
    if me.username:
        BOT_USERNAME = me.username
        BOT_HANDLE = f"@{me.username}"
    await asyncio.to_thread(
        prewarm_poster_templates,
        size=(${config.width}, ${config.height}),
        font_bold_path=BASE_DIR / "fonts" / "Vazirmatn-Bold.ttf",
        font_regular_path=BASE_DIR / "fonts" / "Vazirmatn-Regular.ttf",
    )
    await _apply_chat_menu_button(app.bot, chat_id=None)
    _bg_sync_task = asyncio.create_task(_background_market_loop())
    logger.info("Bot handle=%s | MiniApp=%s | Poster cache prewarmed", BOT_HANDLE, is_mini_app_active())


async def post_shutdown(app: Application) -> None:
    global _bg_sync_task
    if _bg_sync_task:
        _bg_sync_task.cancel()


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_chat or not update.message:
        return
    is_group = update.effective_chat.type in ("group", "supergroup")
    if not is_group:
        await _apply_chat_menu_button(context.bot, chat_id=update.effective_chat.id)
    rows = [
        [KeyboardButton("دلار آمریکا"), KeyboardButton("یورو اروپا")],
        [KeyboardButton("درهم امارات"), KeyboardButton("لیر ترکیه")],
        [KeyboardButton("طلای ۱۸ عیار"), KeyboardButton("تتر (دلار دیجیتال)")],
    ]
    if is_mini_app_active():
        rows.append([KeyboardButton(text="اجرای مینی‌اپ نرخ‌سنج", web_app=WebAppInfo(url=RAW_MINI_APP_URL))])
    await update.message.reply_text(
        f"به ربات {BOT_HANDLE} خوش آمدید. نام هر ارز را ارسال کنید یا در گروه از /arz دلار استفاده نمایید:",
        reply_markup=None if is_group else ReplyKeyboardMarkup(rows, resize_keyboard=True),
    )


async def arz_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not update.effective_chat:
        return
    is_group = update.effective_chat.type in ("group", "supergroup")
    code = detect_currency_code(" ".join(context.args)) if context.args else "USD"
    await send_currency_poster(update, context, code or "USD", is_group=is_group)


async def miniapp_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """روشن و خاموش کردن مینی‌اپ در لحظه از داخل تلگرام: /miniapp on | /miniapp off | /miniapp status"""
    global MINI_APP_ENABLED
    if not update.effective_message or not update.effective_chat:
        return
    uid = update.effective_user.id if update.effective_user else 0
    if ADMIN_USER_IDS and uid not in ADMIN_USER_IDS:
        await update.effective_message.reply_text("فقط ادمین ربات مجاز به تغییر وضعیت مینی‌اپ است.")
        return

    arg = (context.args[0].strip().lower() if context.args else "status")
    if arg in ("on", "enable", "1", "true"):
        if not MINI_APP_URL_VALID:
            await update.effective_message.reply_text("ابتدا آدرس HTTPS مینی‌اپ را از گزینه ۲ منوی stararz تنظیم کنید.")
            return
        MINI_APP_ENABLED = True
        persist_mini_app_flag(True)
        await _apply_chat_menu_button(context.bot, chat_id=None)
        await _apply_chat_menu_button(context.bot, chat_id=update.effective_chat.id)
        await update.effective_message.reply_text("مینی‌اپ تلگرام فعال شد.")
    elif arg in ("off", "disable", "0", "false"):
        MINI_APP_ENABLED = False
        persist_mini_app_flag(False)
        await _apply_chat_menu_button(context.bot, chat_id=None)
        await _apply_chat_menu_button(context.bot, chat_id=update.effective_chat.id)
        await update.effective_message.reply_text("مینی‌اپ تلگرام خاموش شد و دکمه‌های وب‌اپ حذف گردیدند.")
    else:
        state_text = "فعال" if is_mini_app_active() else "خاموش"
        await update.effective_message.reply_text(
            f"وضعیت مینی‌اپ: {state_text}\\nبرای تغییر ارسال کنید:\\n/miniapp on\\n/miniapp off"
        )


async def handle_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    if not query:
        return
    asyncio.create_task(query.answer())
    if query.data and (query.data.startswith("rate:") or query.data.startswith("refresh:")):
        prefix, code = query.data.split(":", 1)
        is_group = bool(update.effective_chat and update.effective_chat.type in ("group", "supergroup"))
        await send_currency_poster(update, context, code, is_group=is_group, force_refresh=(prefix == "refresh"))


async def handle_text_messages(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not update.effective_message.text or not update.effective_chat:
        return
    is_group = update.effective_chat.type in ("group", "supergroup")
    code = detect_currency_code(update.effective_message.text, is_group=is_group)
    if not code:
        return
    if is_group:
        key = (update.effective_chat.id, code)
        now = time.monotonic()
        if now - _group_last_sent.get(key, 0.0) < GROUP_COOLDOWN_SECONDS:
            return
        _group_last_sent[key] = now
    await send_currency_poster(update, context, code, is_group=is_group)


def main() -> None:
    req = HTTPXRequest(connection_pool_size=32, connect_timeout=12.0, read_timeout=25.0, write_timeout=25.0, media_write_timeout=35.0)
    app = (
        Application.builder()
        .token(BOT_TOKEN)
        .request(req)
        .concurrent_updates(32)
        .post_init(post_init)
        .post_shutdown(post_shutdown)
        .build()
    )
    app.add_handler(CommandHandler("start", start_command))
    app.add_handler(CommandHandler(["arz", "price", "rate"], arz_command))
    app.add_handler(CommandHandler("miniapp", miniapp_command))
    app.add_handler(CallbackQueryHandler(handle_callback))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_text_messages))
    app.run_polling(allowed_updates=Update.ALL_TYPES, drop_pending_updates=True)


if __name__ == "__main__":
    main()
`;
}

export function generateRequirementsTxt(): string {
  return `python-telegram-bot>=21.6
Pillow>=10.4.0
arabic-reshaper>=3.0.0
python-bidi>=0.6.0
jdatetime>=5.0.0
python-dotenv>=1.0.1
httpx>=0.27.0
`;
}

export function generateLinuxInstallerScript(_config: PosterConfig): string {
  return `#!/usr/bin/env bash
# ==============================================================================
# StarArz — Quick Linux Installer & Interactive Management CLI (stararz)
# Repository: ${STARARZ_REPO_URL}
# Quick Run: ${STARARZ_QUICK_INSTALL_CMD}
# ==============================================================================

set -euo pipefail

REPO_URL="${STARARZ_REPO_URL}.git"
INSTALL_DIR="/opt/stararz"
BOT_DIR="\${INSTALL_DIR}/bot-python"
VENV_DIR="\${INSTALL_DIR}/.venv"
ENV_FILE="\${BOT_DIR}/.env"
SERVICE_NAME="stararz"
SERVICE_FILE="/etc/systemd/system/\${SERVICE_NAME}.service"
BIN_LINK="/usr/local/bin/stararz"

VAZIR_BOLD_URL="https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Bold.ttf"
VAZIR_REG_URL="https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Regular.ttf"

require_root() {
  if [[ "\${EUID}" -ne 0 ]]; then
    echo "[ERROR] Please run as root (sudo)." >&2
    exit 1
  fi
}

install_system_packages() {
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    command -v timedatectl >/dev/null 2>&1 && timedatectl set-ntp true >/dev/null 2>&1 || true
    apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Check-Date=false update -qq || \\
      echo "[WARN] Third-party apt repo warning ignored; continuing with available Ubuntu lists..."
    apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Check-Date=false install -y -qq --fix-missing \\
      git curl ca-certificates python3 python3-venv python3-pip \\
      libjpeg-dev zlib1g-dev libfreetype6-dev libfribidi-dev libharfbuzz-dev fonts-dejavu-core
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y -q git curl ca-certificates python3 python3-pip \\
      libjpeg-turbo-devel zlib-devel freetype-devel fribidi-devel harfbuzz-devel
  fi
}

sync_repository() {
  local tmp_dir
  tmp_dir="\$(mktemp -d)"
  local has_env_backup=0
  if [[ -f "\${ENV_FILE}" ]]; then
    cp -p "\${ENV_FILE}" "\${tmp_dir}/.env.bak"
    chmod 600 "\${tmp_dir}/.env.bak"
    has_env_backup=1
  fi

  local synced=0
  if [[ -d "\${INSTALL_DIR}/.git" ]]; then
    if git -C "\${INSTALL_DIR}" -c http.version=HTTP/1.1 -c http.postBuffer=524288000 fetch --depth 1 origin main --quiet 2>/dev/null; then
      git -C "\${INSTALL_DIR}" reset --hard origin/main --quiet
      synced=1
    fi
  elif [[ ! -d "\${INSTALL_DIR}" ]]; then
    if git -c http.version=HTTP/1.1 -c http.postBuffer=524288000 clone --depth 1 "\${REPO_URL}" "\${INSTALL_DIR}" 2>/dev/null; then
      synced=1
    fi
  fi

  if [[ "\${synced}" -ne 1 ]]; then
    echo "[WARN] Git TLS/GnuTLS handshake failed — falling back to OpenSSL curl tarball (IPv4 + HTTP/1.1)..."
    local archive="\${tmp_dir}/stararz.tar.gz"
    local downloaded=0
    for url in \\
      "https://codeload.github.com/arimakomi/StarArz/tar.gz/refs/heads/main" \\
      "https://github.com/arimakomi/StarArz/archive/refs/heads/main.tar.gz"; do
      if curl -4fsSL --http1.1 --tlsv1.2 --retry 3 --retry-delay 2 "\${url}" -o "\${archive}" && tar -tzf "\${archive}" >/dev/null 2>&1; then
        downloaded=1
        break
      fi
    done
    if [[ "\${downloaded}" -ne 1 ]]; then
      rm -rf "\${tmp_dir}"
      echo "[ERROR] GitHub download failed. Run: ${STARARZ_QUICK_UPDATE_CMD}" >&2
      return 1
    fi
    mkdir -p "\${tmp_dir}/extracted" "\${INSTALL_DIR}" "\${BOT_DIR}"
    tar -xzf "\${archive}" -C "\${tmp_dir}/extracted"
    local src_root
    src_root="\$(find "\${tmp_dir}/extracted" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
    cp -af "\${src_root}/install.sh" "\${INSTALL_DIR}/install.sh"
    [[ -f "\${src_root}/update.sh" ]] && cp -af "\${src_root}/update.sh" "\${INSTALL_DIR}/update.sh"
    [[ -f "\${src_root}/README.md" ]] && cp -af "\${src_root}/README.md" "\${INSTALL_DIR}/README.md"
    cp -af "\${src_root}/bot-python/." "\${BOT_DIR}/"
    if [[ -d "\${src_root}/src/assets/images" ]]; then
      mkdir -p "\${INSTALL_DIR}/src/assets/images"
      cp -af "\${src_root}/src/assets/images/." "\${INSTALL_DIR}/src/assets/images/"
    fi
  fi

  if [[ "\${has_env_backup}" -eq 1 ]]; then
    mkdir -p "\${BOT_DIR}"
    cp -p "\${tmp_dir}/.env.bak" "\${ENV_FILE}"
    chmod 600 "\${ENV_FILE}"
  fi
  rm -rf "\${tmp_dir}"
  [[ -f "\${INSTALL_DIR}/update.sh" ]] && chmod +x "\${INSTALL_DIR}/update.sh"
}

setup_python_env() {
  python3 -m venv "\${VENV_DIR}"
  "\${VENV_DIR}/bin/pip" install --upgrade pip --quiet
  "\${VENV_DIR}/bin/pip" install -r "\${BOT_DIR}/requirements.txt" --quiet
}

download_persian_fonts() {
  mkdir -p "\${BOT_DIR}/fonts" "\${BOT_DIR}/assets"
  [[ -f "\${BOT_DIR}/fonts/Vazirmatn-Bold.ttf" ]] || curl -fsSL "\${VAZIR_BOLD_URL}" -o "\${BOT_DIR}/fonts/Vazirmatn-Bold.ttf"
  [[ -f "\${BOT_DIR}/fonts/Vazirmatn-Regular.ttf" ]] || curl -fsSL "\${VAZIR_REG_URL}" -o "\${BOT_DIR}/fonts/Vazirmatn-Regular.ttf"
}

configure_env() {
  mkdir -p "\${BOT_DIR}"
  echo "Bot @username is detected automatically from your Telegram Bot Token."
  read -rsp "Enter Telegram Bot Token from @BotFather: " input_token
  echo ""
  echo "Telegram Mini App is OPTIONAL. Press Enter to skip (or type 'off' to disable)."
  read -rp "Enter Mini App HTTPS URL [optional/disabled]: " input_miniapp
  [[ "\${input_miniapp,,}" == "off" || "\${input_miniapp,,}" == "none" ]] && input_miniapp=""
  local miniapp_enabled="false"
  [[ -n "\${input_miniapp}" ]] && miniapp_enabled="true"
  read -rp "Enter Admin Telegram User ID(s) for /miniapp on|off [optional]: " input_admins
  umask 077
  printf 'TELEGRAM_BOT_TOKEN="%s"\\nMINI_APP_ENABLED="%s"\\nMINI_APP_URL="%s"\\nADMIN_USER_IDS="%s"\\n' \\
    "\${input_token}" "\${miniapp_enabled}" "\${input_miniapp}" "\${input_admins}" > "\${ENV_FILE}"
  chmod 600 "\${ENV_FILE}"
}

set_miniapp_state() {
  require_root
  local action="\${1:-toggle}"
  local current="false"
  [[ -f "\${ENV_FILE}" ]] && current="\$(grep -E '^MINI_APP_ENABLED=' "\${ENV_FILE}" | head -n1 | cut -d'=' -f2- | tr -d '\"' || true)"
  local next="false"
  case "\${action}" in
    on|enable|true)   next="true" ;;
    off|disable|false) next="false" ;;
    *) [[ "\${current}" == "true" ]] && next="false" || next="true" ;;
  esac
  if [[ -f "\${ENV_FILE}" ]]; then
    if grep -q '^MINI_APP_ENABLED=' "\${ENV_FILE}"; then
      sed -i "s/^MINI_APP_ENABLED=.*/MINI_APP_ENABLED=\"\${next}\"/" "\${ENV_FILE}"
    else
      printf 'MINI_APP_ENABLED="%s"\\n' "\${next}" >> "\${ENV_FILE}"
    fi
    chmod 600 "\${ENV_FILE}"
  fi
  if [[ "\${next}" == "true" ]]; then
    systemctl enable --now "\${SERVICE_NAME}-miniapp" 2>/dev/null || true
    echo "[OK] Telegram Mini App is now ON."
  else
    systemctl stop "\${SERVICE_NAME}-miniapp" 2>/dev/null || true
    systemctl disable "\${SERVICE_NAME}-miniapp" 2>/dev/null || true
    echo "[OK] Telegram Mini App is now OFF."
  fi
  systemctl restart "\${SERVICE_NAME}" 2>/dev/null || true
}

show_miniapp_panel_guide() {
  echo "===================================================================="
  echo "  ★ StarArz Mini App — Panel Guide (aaPanel / cPanel / Nginx)"
  echo "===================================================================="
  echo "  Code Type        : Python 3 (WSGI + Built-in HTTP Server)"
  echo "  Project Folder   : \${BOT_DIR}"
  echo "  Main File        : \${BOT_DIR}/miniapp_server.py"
  echo "  cPanel WSGI File : \${BOT_DIR}/passenger_wsgi.py"
  echo "  Entry Point      : application (or miniapp_server:application)"
  echo "  Local HTTP Port  : http://127.0.0.1:8080 (stararz-miniapp.service)"
  echo "  aaPanel Proxy    : Website -> SSL -> Reverse Proxy -> http://127.0.0.1:8080"
  echo "  aaPanel Python   : WSGI | Path=\${BOT_DIR} | File=miniapp_server.py | Port=8080"
  echo "  cPanel Python    : Startup=passenger_wsgi.py | Entry=application | pip install httpx"
  echo "===================================================================="
}

install_systemd_service() {
  cat > "\${SERVICE_FILE}" <<EOF
[Unit]
Description=StarArz Telegram Currency Poster & Group Bot
After=network-online.target

[Service]
Type=simple
WorkingDirectory=\${BOT_DIR}
EnvironmentFile=\${ENV_FILE}
ExecStart=\${VENV_DIR}/bin/python \${BOT_DIR}/bot.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable "\${SERVICE_NAME}" >/dev/null 2>&1 || true
  ln -sf "\${INSTALL_DIR}/install.sh" "\${BIN_LINK}"
  chmod +x "\${INSTALL_DIR}/install.sh"
}

full_install() {
  require_root
  install_system_packages
  sync_repository
  setup_python_env
  download_persian_fonts
  configure_env
  install_systemd_service
  systemctl restart "\${SERVICE_NAME}" || true
  echo "StarArz installed! Type 'stararz' for menu or 'stararz panel' for aaPanel/cPanel setup."
}

show_menu() {
  while true; do
    echo "============================================================"
    echo "   ★ StarArz — Telegram Currency Poster & Group Bot CLI"
    echo "   GitHub: ${STARARZ_REPO_URL}"
    echo "============================================================"
    echo "   1) Install / Reinstall StarArz (Full Auto Setup)"
    echo "   2) Configure Bot Token & Optional Mini App URL (.env)"
    echo "   3) Start StarArz Bot"
    echo "   4) Stop StarArz Bot"
    echo "   5) Restart StarArz Bot"
    echo "   6) View Live Bot Logs"
    echo "   7) Update StarArz from GitHub"
    echo "   8) Test Pillow Persian Poster Render (Speed Benchmark)"
    echo "   9) Uninstall StarArz Completely"
    echo "  10) Toggle Telegram Mini App (ON / OFF)"
    echo "  11) Mini App Code Paths & Panel Guide (aaPanel / cPanel / Nginx)"
    echo "   0) Exit"
    read -rp "Select an option [0-11]: " choice
    case "\${choice}" in
      1) full_install ;;
      2) require_root; configure_env; systemctl restart "\${SERVICE_NAME}" || true ;;
      3) require_root; systemctl start "\${SERVICE_NAME}" ;;
      4) require_root; systemctl stop "\${SERVICE_NAME}" ;;
      5) require_root; systemctl restart "\${SERVICE_NAME}" ;;
      6) journalctl -u "\${SERVICE_NAME}" -f -n 50 --no-pager ;;
      7) require_root; sync_repository; setup_python_env; systemctl restart "\${SERVICE_NAME}" ;;
      8) (cd "\${BOT_DIR}" && "\${VENV_DIR}/bin/python" poster_generator.py) ;;
      9) require_root; systemctl stop "\${SERVICE_NAME}" 2>/dev/null || true; rm -rf "\${INSTALL_DIR}" "\${SERVICE_FILE}" "\${BIN_LINK}" ;;
      10) set_miniapp_state toggle ;;
      11) show_miniapp_panel_guide ;;
      0) exit 0 ;;
    esac
  done
}

case "\${1:-menu}" in
  install) full_install ;;
  start)   require_root; systemctl start "\${SERVICE_NAME}" ;;
  stop)    require_root; systemctl stop "\${SERVICE_NAME}" ;;
  restart) require_root; systemctl restart "\${SERVICE_NAME}" ;;
  logs)    journalctl -u "\${SERVICE_NAME}" -f -n 50 --no-pager ;;
  panel)   show_miniapp_panel_guide ;;
  miniapp) [[ "\${2:-}" == "info" ]] && show_miniapp_panel_guide || set_miniapp_state "\${2:-toggle}" ;;
  menu|*)  show_menu ;;
esac
`;
}

export function generateLinuxUpdaterScript(): string {
  return `#!/usr/bin/env bash
# ==============================================================================
# StarArz — Fast One-Line Updater (Resistant to Git/GnuTLS Handshake Errors)
# Repository : ${STARARZ_REPO_URL}
# Quick Run  : ${STARARZ_QUICK_UPDATE_CMD}
# ==============================================================================

set -euo pipefail

REPO_OWNER="arimakomi"
REPO_NAME="StarArz"
BRANCH="main"
TARBALL_URLS=(
  "https://codeload.github.com/\${REPO_OWNER}/\${REPO_NAME}/tar.gz/refs/heads/\${BRANCH}"
  "https://github.com/\${REPO_OWNER}/\${REPO_NAME}/archive/refs/heads/\${BRANCH}.tar.gz"
)

INSTALL_DIR="/opt/stararz"
BOT_DIR="\${INSTALL_DIR}/bot-python"
VENV_DIR="\${INSTALL_DIR}/.venv"
ENV_FILE="\${BOT_DIR}/.env"
SERVICE_NAME="stararz"
BIN_LINK="/usr/local/bin/stararz"

if [[ "\${EUID}" -ne 0 ]]; then
  echo "[ERROR] Please run as root (sudo)." >&2
  exit 1
fi

TMP_BACKUP_DIR="\$(mktemp -d)"
trap 'rm -rf "\${TMP_BACKUP_DIR}"' EXIT

if [[ -f "\${ENV_FILE}" ]]; then
  cp -p "\${ENV_FILE}" "\${TMP_BACKUP_DIR}/.env.bak"
  chmod 600 "\${TMP_BACKUP_DIR}/.env.bak"
fi

update_via_git() {
  [[ -d "\${INSTALL_DIR}/.git" ]] || return 1
  if git -C "\${INSTALL_DIR}" \\
      -c http.version=HTTP/1.1 \\
      -c http.postBuffer=524288000 \\
      -c http.lowSpeedLimit=1000 \\
      -c http.lowSpeedTime=15 \\
      fetch --depth 1 origin "\${BRANCH}" --quiet 2>/dev/null; then
    git -C "\${INSTALL_DIR}" reset --hard "origin/\${BRANCH}" --quiet
    echo "[OK] Updated via Git (HTTP/1.1)."
    return 0
  fi
  return 1
}

update_via_tarball() {
  echo "[WARN] Git TLS/GnuTLS handshake failed — switching to OpenSSL curl tarball (IPv4 + HTTP/1.1)..."
  local archive="\${TMP_BACKUP_DIR}/stararz.tar.gz"
  local downloaded=0
  for url in "\${TARBALL_URLS[@]}"; do
    if curl -4fsSL --http1.1 --tlsv1.2 --connect-timeout 15 --max-time 90 --retry 3 --retry-delay 2 "\${url}" -o "\${archive}"; then
      if tar -tzf "\${archive}" >/dev/null 2>&1; then
        downloaded=1
        break
      fi
    fi
  done
  if [[ "\${downloaded}" -ne 1 ]]; then
    echo "[ERROR] Could not download StarArz archive from GitHub." >&2
    exit 1
  fi

  mkdir -p "\${TMP_BACKUP_DIR}/extracted" "\${INSTALL_DIR}" "\${BOT_DIR}"
  tar -xzf "\${archive}" -C "\${TMP_BACKUP_DIR}/extracted"
  local src_root
  src_root="\$(find "\${TMP_BACKUP_DIR}/extracted" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  cp -af "\${src_root}/install.sh" "\${INSTALL_DIR}/install.sh"
  [[ -f "\${src_root}/update.sh" ]] && cp -af "\${src_root}/update.sh" "\${INSTALL_DIR}/update.sh"
  [[ -f "\${src_root}/README.md" ]] && cp -af "\${src_root}/README.md" "\${INSTALL_DIR}/README.md"
  cp -af "\${src_root}/bot-python/." "\${BOT_DIR}/"
  if [[ -d "\${src_root}/src/assets/images" ]]; then
    mkdir -p "\${INSTALL_DIR}/src/assets/images"
    cp -af "\${src_root}/src/assets/images/." "\${INSTALL_DIR}/src/assets/images/"
  fi
  echo "[OK] Files updated cleanly via HTTPS tarball."
}

if ! update_via_git; then
  update_via_tarball
fi

if [[ -f "\${TMP_BACKUP_DIR}/.env.bak" ]]; then
  cp -p "\${TMP_BACKUP_DIR}/.env.bak" "\${ENV_FILE}"
  chmod 600 "\${ENV_FILE}"
fi

[[ -x "\${VENV_DIR}/bin/python" ]] || python3 -m venv "\${VENV_DIR}"
[[ -f "\${BOT_DIR}/requirements.txt" ]] && "\${VENV_DIR}/bin/pip" install -r "\${BOT_DIR}/requirements.txt" --quiet

chmod +x "\${INSTALL_DIR}/install.sh"
[[ -f "\${INSTALL_DIR}/update.sh" ]] && chmod +x "\${INSTALL_DIR}/update.sh"
ln -sf "\${INSTALL_DIR}/install.sh" "\${BIN_LINK}"

systemctl restart "\${SERVICE_NAME}" 2>/dev/null || true
systemctl is-enabled --quiet "\${SERVICE_NAME}-miniapp" 2>/dev/null && systemctl restart "\${SERVICE_NAME}-miniapp" || true
echo "[OK] StarArz updated and restarted!"
`;
}

export function generateReadmeMarkdown(config: PosterConfig): string {
  return `# ★ StarArz — ربات تلگرام هوشمند قیمت لحظه‌ای ارز با پوستر اختصاصی

پروژه رسمی گیت‌هاب: ${STARARZ_REPO_URL}

## نصب سریع یک‌خطی روی لینوکس (\`stararz\`)

\`\`\`bash
${STARARZ_QUICK_INSTALL_CMD}
\`\`\`

### بروزرسانی سریع یک‌خطی (\`update.sh\` — بدون خطای Git/GnuTLS)

اگر در سرور اوبونتو هنگام آپدیت با خطای \`gnutls_handshake() failed\` مواجه شدید، با یک دستور امن و بدون پاک شدن \`.env\` بروزرسانی کنید:

\`\`\`bash
${STARARZ_QUICK_UPDATE_CMD}
\`\`\`

پس از اتمام نصب خودکار، هر زمان در ترمینال لینوکس دستور \`stararz\` را اجرا کنید (و برای مشاهده مسیر دقیق کد مینی‌اپ و تنظیمات **aaPanel / cPanel / Nginx** دستور \`stararz panel\` یا گزینه **۱۱** را بزنید).

## امکانات اصلی
- قیمت لحظه‌ای واقعی رمزارزها و تتر مستقیم از **API رسمی بیت‌پین** (\`docs.bitpin.ir\`) و ارزهای بازار آزاد، طلا و سکه از **TGJU** (۳۸ ارز و دارایی)
- **تولید و ارسال فوق‌سریع در گروه‌ها و پی‌وی**: پردازش موازی (\`concurrent_updates=32\`)، پیش‌تولید پس‌زمینه ارزهای پرکاربرد، کش قالب پایه و فونت \`${config.fontFamilyName}\`، و کش ۳ دقیقه‌ای \`file_id\` تلگرام
- **پشتیبانی کامل از گروه‌ها و سوپرگروه‌های تاپیک‌دار**: بدون خطای \`Button_type_invalid\`، پشتیبانی از \`/arz دلار\` و دکمه کپی تک‌کلیکی (\`CopyTextButton\`)
- **خاموش و روشن کردن آنی مینی‌اپ + سازگار با aaPanel و cPanel (WSGI)**: فایل مستقل \`miniapp_server.py\` + \`passenger_wsgi.py\` با نقطه ورود \`application\` (بدون نیاز به Pillow یا توکن تلگرام)

## تنظیمات BotFather
1. دستور \`/setprivacy\` را بزنید و حالت را روی \`Disable\` بگذارید تا ربات در گروه‌ها پیام‌ها را بخواند (یا از \`/arz دلار\` استفاده کنید).
2. برای اتصال مینی‌اپ روی **aaPanel** یا **cPanel** دستور \`stararz panel\` را اجرا کنید تا مسیر فایل‌ها، نوع کد (\`Python WSGI\`) و تنظیمات دقیق نمایش داده شود.
`;
}
