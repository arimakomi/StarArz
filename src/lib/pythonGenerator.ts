import { CurrencyRate, GroupBotSettings, PosterConfig } from './currencyData';

export const STARARZ_REPO_URL = 'https://github.com/arimakomi/StarArz';
export const STARARZ_QUICK_INSTALL_CMD =
  'bash <(curl -Ls https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh)';

export function generatePosterPythonScript(config: PosterConfig): string {
  const safeHandle = config.channelHandle.replace(/["'\\]/g, '');
  const safeTitle = config.botTitle.replace(/["'\\]/g, '');
  const safeFont = config.fontFamilyName.replace(/["'\\]/g, '') || 'Vazirmatn-Bold.ttf';

  return `"""
poster_generator.py — رندر پوستر قیمت لحظه‌ای ارز با Pillow (PIL) و فونت فارسی راست‌چین
تشخیص هوشمند libraqm/HarfBuzz برای جلوگیری از معکوس شدن حروف فارسی + خروجی بهینه JPEG برای ارسال سریع در تلگرام.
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

DEFAULT_WIDTH = ${config.width}
DEFAULT_HEIGHT = ${config.height}
DEFAULT_CHANNEL_HANDLE = "${safeHandle}"
POSTER_HEADER_TITLE = "${safeTitle}"
DEFAULT_FONT_BOLD = "fonts/${safeFont}"
DEFAULT_FONT_REGULAR = "fonts/Vazirmatn-Regular.ttf"
DEFAULT_LOGO_PATH = "assets/stararz_logo.png"
SHOW_BRAND_LOGO = ${config.showBrandLogo ? 'True' : 'False'}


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
    """در حضور libraqm متن یونیکد با direction="rtl" رندر می‌شود تا حروف دوباره معکوس نشوند."""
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


def prepare_base_poster(
    base_image_path: Optional[str | Path],
    size: Tuple[int, int] = (DEFAULT_WIDTH, DEFAULT_HEIGHT),
    accent_hex: str = "#34D399",
) -> Image.Image:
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

    img = prepare_base_poster(base_image_path, size=size, accent_hex=data.accent_hex)
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    accent_rgba = hex_to_rgba(data.accent_hex, 255)

    draw.rectangle([(0, 0), (width, height)], fill=(6, 10, 18, 96))
    inset = int(24 * scale)
    draw.rounded_rectangle(
        [(inset, inset), (width - inset, height - inset)],
        radius=int(24 * scale),
        outline=(255, 255, 255, 44),
        width=max(1, int(2 * scale)),
    )
    draw.line([(width - pad_x, inset), (width - pad_x - int(150 * scale), inset)], fill=accent_rgba, width=max(2, int(4 * scale)))

    font_kicker = load_font(font_regular_path, max(18, int(24 * scale)))
    font_title = load_font(font_bold_path, max(34, int(56 * scale)))
    font_code = load_font(font_bold_path, max(20, int(26 * scale)))
    font_unit = load_font(font_regular_path, max(22, int(34 * scale)))
    font_meta = load_font(font_regular_path, max(18, int(24 * scale)))
    font_meta_bold = load_font(font_bold_path, max(20, int(28 * scale)))

    price_text = format_toman(data.price_toman)
    base_price_size = 78 if len(price_text) >= 11 else (94 if len(price_text) >= 9 else 116)
    font_price = load_font(font_bold_path, max(46, int(base_price_size * scale)))

    draw_persian_text(draw, (width - pad_x, pad_y), POSTER_HEADER_TITLE, font=font_kicker, fill=(203, 213, 225, 232), anchor="ra")
    draw.text((pad_x, pad_y + int(2 * scale)), f"{data.code}  /  {data.name_en}", font=font_code, fill=(148, 163, 184, 235), anchor="la")

    title_y = int(height * 0.20)
    draw_persian_text(draw, (width - pad_x, title_y), data.name_fa, font=font_title, fill=(248, 250, 252, 255), anchor="ra")

    is_up = data.change_percent >= 0
    change_color = (52, 211, 153, 255) if is_up else (248, 113, 113, 255)
    tri_x, tri_cy, tri_s = pad_x, title_y + int(30 * scale), int(9 * scale)
    if is_up:
        draw.polygon([(tri_x, tri_cy + tri_s), (tri_x + tri_s * 2, tri_cy + tri_s), (tri_x + tri_s, tri_cy - tri_s)], fill=change_color)
    else:
        draw.polygon([(tri_x, tri_cy - tri_s), (tri_x + tri_s * 2, tri_cy - tri_s), (tri_x + tri_s, tri_cy + tri_s)], fill=change_color)

    sign = "+" if data.change_percent > 0 else ("-" if data.change_percent < 0 else "")
    draw.text((tri_x + int(28 * scale), title_y + int(14 * scale)), f"{sign}{to_persian_digits(f'{abs(data.change_percent):.2f}')}%", font=font_meta_bold, fill=change_color, anchor="la")

    price_y = int(height * 0.48)
    reserved_left = int(110 * scale)
    logo_file = Path(DEFAULT_LOGO_PATH)
    if SHOW_BRAND_LOGO and logo_file.exists():
        logo = Image.open(logo_file).convert("RGBA")
        logo_w = int(196 * scale)
        logo_h = max(1, int(round(logo_w / (logo.width / max(1, logo.height)))))
        logo_resized = logo.resize((logo_w, logo_h), Image.Resampling.LANCZOS)
        logo_x, logo_y = pad_x, int(price_y - logo_h // 2 + 8 * scale)
        overlay.alpha_composite(logo_resized, dest=(logo_x, logo_y))
        draw = ImageDraw.Draw(overlay)
        reserved_left = logo_w + int(36 * scale)

    max_price_w = max(220, width - pad_x * 2 - reserved_left)
    bbox = draw.textbbox((0, 0), price_text, font=font_price)
    if (bbox[2] - bbox[0]) > max_price_w and (bbox[2] - bbox[0]) > 0:
        fitted = max(34, int(int(base_price_size * scale) * (max_price_w / (bbox[2] - bbox[0]))))
        font_price = load_font(font_bold_path, fitted)

    draw.text((width - pad_x + int(3 * scale), price_y + int(4 * scale)), price_text, font=font_price, fill=(0, 0, 0, 150), anchor="rm")
    draw.text((width - pad_x, price_y), price_text, font=font_price, fill=(255, 255, 255, 255), anchor="rm")
    draw_persian_text(draw, (width - pad_x, price_y + int(base_price_size * 0.58 * scale)), data.unit_label_fa, font=font_unit, fill=accent_rgba, anchor="ra")

    divider_y = int(height * 0.73)
    draw.line([(pad_x, divider_y), (width - pad_x, divider_y)], fill=(255, 255, 255, 42), width=max(1, int(1.5 * scale)))

    stats_y = int(height * 0.775)
    ${
      config.showBuySell
        ? `draw_persian_text(draw, (width - pad_x, stats_y), f"خرید: {format_toman(data.buy_toman)}   |   فروش: {format_toman(data.sell_toman)}", font=font_meta, fill=(226, 232, 240, 245), anchor="ra")`
        : `# نمایش خرید/فروش غیرفعال است`
    }
    ${
      config.showHighLow
        ? `draw_persian_text(draw, (pad_x, stats_y), f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}", font=font_meta, fill=(148, 163, 184, 238), anchor="la")`
        : `# نمایش بازه روزانه غیرفعال است`
    }

    footer_y = height - pad_y
    now_jalali = jdatetime.datetime.now()
    jalali_stamp = to_persian_digits(now_jalali.strftime("%Y/%m/%d  ·  ساعت %H:%M"))
    ${
      config.showJalaliTime
        ? `draw_persian_text(draw, (width - pad_x, footer_y), f"بروزرسانی: {jalali_stamp}", font=font_meta, fill=(148, 163, 184, 228), anchor="rd")`
        : `# نمایش تاریخ شمسی غیرفعال است`
    }
    ${
      config.showBrandWatermark
        ? `draw.text((pad_x, footer_y), channel_handle, font=font_meta_bold, fill=accent_rgba, anchor="ld")`
        : `# واترمارک برند غیرفعال است`
    }

    final_img = Image.alpha_composite(img, overlay).convert("RGB")
    buffer = io.BytesIO()
    out_fmt = "PNG" if (output_path and str(output_path).lower().endswith(".png")) else image_format.upper()
    if out_fmt == "JPEG":
        final_img.save(buffer, format="JPEG", quality=92, optimize=True, progressive=True)
    else:
        final_img.save(buffer, format="PNG", optimize=True)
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
bot.py — ربات تلگرام StarArz با ${currencies.length} ارز و دارایی، تشخیص خودکار آیدی ربات از توکن، مینی‌اپ دلبخواهی و آپلود سریع
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import os
import time
from pathlib import Path
from typing import Dict, List, Optional

import httpx
from dotenv import load_dotenv
from telegram import (
    CopyTextButton,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    MenuButtonWebApp,
    ReplyKeyboardMarkup,
    Update,
    WebAppInfo,
)
from telegram.error import TelegramError, TimedOut
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

from market_fetcher import sync_live_market_data
from poster_generator import CurrencyPosterData, format_toman, render_currency_poster

load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("stararz")

BASE_DIR = Path(__file__).resolve().parent
BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"].strip()
RAW_MINI_APP_URL = os.environ.get("MINI_APP_URL", "").strip()
MINI_APP_ENABLED = ${groupSettings.includeMiniAppButton ? 'RAW_MINI_APP_URL.startswith("https://") and "your-domain.com" not in RAW_MINI_APP_URL' : 'False'}
GROUP_COOLDOWN_SECONDS = ${groupSettings.cooldownSeconds}
GROUP_REPLY_TO_MESSAGE = ${groupSettings.replyToMessage ? 'True' : 'False'}
BOT_HANDLE = "@StarArzBot"  # به‌صورت خودکار هنگام اجرا از توکن (get_me) جایگزین می‌شود

MARKET_DATA: Dict[str, CurrencyPosterData] = {
${marketLines}
}

CURRENCY_KEYWORDS: Dict[str, List[str]] = {
${keywordLines}
}

_group_last_sent: Dict[tuple[int, str], float] = {}


def normalize_fa(text: str) -> str:
    trans = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    return text.lower().translate(trans).replace("ي", "ی").replace("ك", "ک").replace("\\u200c", " ").strip()


def detect_currency_code(text: str) -> Optional[str]:
    norm = normalize_fa(text)
    matches = []
    for code, keywords in CURRENCY_KEYWORDS.items():
        for kw in keywords + [code, MARKET_DATA[code].name_fa]:
            nkw = normalize_fa(kw)
            if len(nkw) >= 2 and (norm == nkw or f" {nkw} " in f" {norm} " or (len(nkw) >= 3 and nkw in norm)):
                matches.append((len(nkw), code))
    if not matches:
        return None
    matches.sort(reverse=True)
    return matches[0][1]


def currency_inline_keyboard(data: CurrencyPosterData, is_group: bool = False) -> InlineKeyboardMarkup:
    copy_payload = f"{data.name_fa}: {format_toman(data.price_toman)} {data.unit_label_fa}"
    rows = [[
        InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"rate:{data.code}"),
        InlineKeyboardButton("کپی قیمت", copy_text=CopyTextButton(text=copy_payload)),
    ]]
    if MINI_APP_ENABLED:
        sep = "&" if "?" in RAW_MINI_APP_URL else "?"
        rows.append([InlineKeyboardButton(f"مینی‌اپ مبدل {data.name_fa}", web_app=WebAppInfo(url=f"{RAW_MINI_APP_URL}{sep}currency={data.code}"))])
    if not is_group:
        rows.append([InlineKeyboardButton("ارسال نرخ در گروه", switch_inline_query=data.name_fa)])
    return InlineKeyboardMarkup(rows)


async def send_currency_poster(update: Update, context: ContextTypes.DEFAULT_TYPE, code: str, is_group: bool = False) -> None:
    await sync_live_market_data(MARKET_DATA, force=False)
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
    reply_id = update.effective_message.message_id if (is_group and GROUP_REPLY_TO_MESSAGE) else None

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
            await context.bot.send_photo(
                chat_id=update.effective_chat.id,
                photo=photo,
                caption=caption,
                parse_mode="HTML",
                reply_markup=markup,
                reply_to_message_id=reply_id,
                read_timeout=45.0,
                write_timeout=45.0,
                connect_timeout=25.0,
            )
            return
        except TimedOut:
            await asyncio.sleep(1.0)
        except TelegramError:
            break

    await context.bot.send_message(
        chat_id=update.effective_chat.id,
        text=caption,
        parse_mode="HTML",
        reply_markup=markup,
        reply_to_message_id=reply_id,
    )


async def post_init(app: Application) -> None:
    global BOT_HANDLE
    me = await app.bot.get_me()
    if me.username:
        BOT_HANDLE = f"@{me.username}"
    await sync_live_market_data(MARKET_DATA, force=True)
    logger.info("Bot handle detected from token: %s | MiniApp=%s | Bitpin+TGJU synced", BOT_HANDLE, MINI_APP_ENABLED)


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_chat or not update.message:
        return
    if MINI_APP_ENABLED:
        await context.bot.set_chat_menu_button(
            chat_id=update.effective_chat.id,
            menu_button=MenuButtonWebApp(text="نرخ‌سنج زنده", web_app=WebAppInfo(url=RAW_MINI_APP_URL)),
        )
    rows = [
        [KeyboardButton("دلار آمریکا"), KeyboardButton("یورو اروپا")],
        [KeyboardButton("درهم امارات"), KeyboardButton("لیر ترکیه")],
        [KeyboardButton("طلای ۱۸ عیار"), KeyboardButton("تتر (دلار دیجیتال)")],
    ]
    if MINI_APP_ENABLED:
        rows.append([KeyboardButton(text="اجرای مینی‌اپ نرخ‌سنج", web_app=WebAppInfo(url=RAW_MINI_APP_URL))])
    await update.message.reply_text(
        f"به ربات {BOT_HANDLE} خوش آمدید. نام هر ارز را ارسال کنید یا از منو انتخاب نمایید:",
        reply_markup=ReplyKeyboardMarkup(rows, resize_keyboard=True),
    )


async def handle_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    if not query:
        return
    await query.answer("در حال تولید پوستر...")
    if query.data and query.data.startswith("rate:"):
        code = query.data.split(":", 1)[1]
        is_group = bool(update.effective_chat and update.effective_chat.type in ("group", "supergroup"))
        await send_currency_poster(update, context, code, is_group=is_group)


async def handle_text_messages(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not update.effective_message.text or not update.effective_chat:
        return
    is_group = update.effective_chat.type in ("group", "supergroup")
    code = detect_currency_code(update.effective_message.text)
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
    app = (
        Application.builder()
        .token(BOT_TOKEN)
        .connect_timeout(30.0)
        .read_timeout(45.0)
        .write_timeout(45.0)
        .media_write_timeout(60.0)
        .post_init(post_init)
        .build()
    )
    app.add_handler(CommandHandler("start", start_command))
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
  if [[ -d "\${INSTALL_DIR}/.git" ]]; then
    git -C "\${INSTALL_DIR}" fetch --all --quiet
    git -C "\${INSTALL_DIR}" reset --hard origin/main --quiet
  else
    rm -rf "\${INSTALL_DIR}"
    git clone --depth 1 "\${REPO_URL}" "\${INSTALL_DIR}"
  fi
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
  umask 077
  printf 'TELEGRAM_BOT_TOKEN="%s"\\nMINI_APP_URL="%s"\\n' "\${input_token}" "\${input_miniapp}" > "\${ENV_FILE}"
  chmod 600 "\${ENV_FILE}"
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
  echo "StarArz installed! Type 'stararz' anytime to open the management menu."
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
    echo "   8) Test Pillow Persian Poster Render"
    echo "   9) Uninstall StarArz Completely"
    echo "   0) Exit"
    read -rp "Select an option [0-9]: " choice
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
  menu|*)  show_menu ;;
esac
`;
}

export function generateReadmeMarkdown(config: PosterConfig): string {
  return `# ★ StarArz — ربات تلگرام هوشمند قیمت لحظه‌ای ارز با پوستر اختصاصی

پروژه رسمی گیت‌هاب: ${STARARZ_REPO_URL}

## نصب سریع یک‌خطی روی لینوکس (\`stararz\`)

\`\`\`bash
${STARARZ_QUICK_INSTALL_CMD}
\`\`\`

پس از اتمام نصب خودکار، هر زمان در ترمینال لینوکس دستور \`stararz\` را اجرا کنید تا منوی مدیریتی کامل (شروع، توقف، بروزرسانی از گیت‌هاب، تنظیم توکن، مشاهده لاگ زنده و تست پوستر Pillow) باز شود.

## امکانات اصلی
- قیمت لحظه‌ای واقعی رمزارزها و تتر مستقیم از **API رسمی بیت‌پین** (\`docs.bitpin.ir\`) و ارزهای بازار آزاد، طلا و سکه از **TGJU** (۳۸ ارز و دارایی)
- رندر خودکار پوستر فارسی کاملاً راست‌چین با کتابخانه **Pillow + HarfBuzz/Raqm**، **لوگوی شفاف StarArz** (\`assets/stararz_logo.png\`) و فونت \`${config.fontFamilyName}\` در ابعاد \`${config.width}×${config.height}\`
- **دریافت خودکار آیدی ربات (\`@username\`) از توکن تلگرام** بدون نیاز به تنظیم دستی
- **مینی‌اپ تلگرام کاملاً دلبخواهی** همراه با سرور سبک \`miniapp_server.py\` برای اجرا پشت Nginx/Caddy روی دامنه HTTPS شما
- فعال در گروه‌های تلگرام با تشخیص هوشمند نام ارز، دکمه کپی تک‌کلیکی (\`CopyTextButton\`) و ضداسپم

## تنظیمات BotFather
1. دستور \`/setprivacy\` را بزنید و حالت را روی \`Disable\` بگذارید تا ربات در گروه‌ها پیام‌ها را بخواند.
2. (اختیاری) برای مینی‌اپ، \`miniapp_server.py\` را پشت HTTPS (پورت \`8080\`) قرار دهید و آدرس \`https://...\` را در منوی \`stararz\` ثبت کنید.
`;
}
