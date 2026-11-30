import { CurrencyRate, GroupBotSettings, PosterConfig } from './currencyData';

export function generatePosterPythonScript(config: PosterConfig): string {
  const safeHandle = config.channelHandle.replace(/["'\\]/g, '');
  const safeTitle = config.botTitle.replace(/["'\\]/g, '');
  const safeFont = config.fontFamilyName.replace(/["'\\]/g, '') || 'Vazirmatn-Bold.ttf';

  return `"""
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

DEFAULT_WIDTH = ${config.width}
DEFAULT_HEIGHT = ${config.height}
CHANNEL_HANDLE = "${safeHandle}"
POSTER_HEADER_TITLE = "${safeTitle}"
DEFAULT_FONT_BOLD = "fonts/${safeFont}"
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
    # Fallback برای سیستم‌هایی که فونت وزیرمتن در مسیر دیگری نصب است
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
        # کمی تیره‌سازی کنترل‌شده برای تضمین کنتراست بالای متن روی پوستر پایه
        enhancer = ImageEnhance.Brightness(canvas)
        canvas = enhancer.enhance(0.84)
    else:
        # پس‌زمینه معماری پیش‌فرض در صورت نبود فایل پایه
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
    """
    پوستر پایه را با ابعاد مشخص دریافت کرده، قیمت لحظه‌ای ارز را با فونت فارسی روی آن
    رندر می‌کند و خروجی PNG را هم به صورت bytes (آماده ارسال مستقیم به تلگرام) برمی‌گرداند.
    """
    width, height = size
    scale = min(width / 1200.0, height / 675.0)
    pad_x = int(width * 0.065)
    pad_y = int(height * 0.08)

    img = prepare_base_poster(base_image_path, size=size)
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # لایه اسکریم ملایم و کادر مویی (Hairline Frame)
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

    # هدر بالا (راست: عنوان مرجع، چپ: نماد انگلیسی)
    draw.text(
        (width - pad_x, pad_y),
        shape_persian(POSTER_HEADER_TITLE),
        font=font_kicker,
        fill=(203, 213, 225, 230),
        anchor="ra",
    )
    draw.text(
        (pad_x, pad_y),
        f"{data.code}  /  {data.name_en}",
        font=font_code,
        fill=(148, 163, 184, 235),
        anchor="la",
    )

    # نام فارسی ارز
    title_y = int(height * 0.21)
    draw.text(
        (width - pad_x, title_y),
        shape_persian(data.name_fa),
        font=font_title,
        fill=(248, 250, 252, 255),
        anchor="ra",
    )

    # درصد تغییر ۲۴ ساعته با رنگ معنایی
    is_up = data.change_percent >= 0
    change_color = (52, 211, 153, 255) if is_up else (248, 113, 113, 255)
    arrow = "▲" if is_up else "▼"
    sign = "+" if data.change_percent > 0 else ("-" if data.change_percent < 0 else "")
    change_str = f"{arrow} {sign}{to_persian_digits(f'{abs(data.change_percent):.2f}')}٪"
    draw.text(
        (pad_x, title_y + int(10 * scale)),
        shape_persian(change_str),
        font=font_meta_bold,
        fill=change_color,
        anchor="la",
    )

    # قیمت اصلی (با سایه نرم برای خوانایی حداکثری)
    price_y = int(height * 0.48)
    price_text = format_toman(data.price_toman)
    draw.text(
        (width - pad_x + 3, price_y + 4),
        price_text,
        font=font_price,
        fill=(0, 0, 0, 145),
        anchor="rm",
    )
    draw.text(
        (width - pad_x, price_y),
        price_text,
        font=font_price,
        fill=(255, 255, 255, 255),
        anchor="rm",
    )
    draw.text(
        (width - pad_x, price_y + int(72 * scale)),
        shape_persian(data.unit_label_fa),
        font=font_unit,
        fill=data.accent_hex,
        anchor="ra",
    )

    # خط جداکننده افقی
    divider_y = int(height * 0.74)
    draw.line(
        [(pad_x, divider_y), (width - pad_x, divider_y)],
        fill=(255, 255, 255, 38),
        width=max(1, int(1.5 * scale)),
    )

    # ردیف آمار خرید، فروش و کف/سقف روزانه
    stats_y = int(height * 0.79)
    ${
      config.showBuySell
        ? `draw.text(
        (width - pad_x, stats_y),
        shape_persian(f"خرید: {format_toman(data.buy_toman)}   |   فروش: {format_toman(data.sell_toman)}"),
        font=font_meta,
        fill=(226, 232, 240, 240),
        anchor="ra",
    )`
        : `# نمایش خرید/فروش غیرفعال است`
    }
    ${
      config.showHighLow
        ? `draw.text(
        (pad_x, stats_y),
        shape_persian(f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}"),
        font=font_meta,
        fill=(148, 163, 184, 235),
        anchor="la",
    )`
        : `# نمایش بازه روزانه غیرفعال است`
    }

    # فوتر: تاریخ شمسی لحظه‌ای و آیدی کانال/بات
    footer_y = height - pad_y
    now_jalali = jdatetime.datetime.now()
    jalali_stamp = to_persian_digits(now_jalali.strftime("%Y/%m/%d — %H:%M"))
    ${
      config.showJalaliTime
        ? `draw.text(
        (width - pad_x, footer_y),
        shape_persian(f"بروزرسانی: {jalali_stamp}"),
        font=font_meta,
        fill=(148, 163, 184, 225),
        anchor="rd",
    )`
        : `# نمایش تاریخ شمسی غیرفعال است`
    }
    ${
      config.showBrandWatermark
        ? `draw.text(
        (pad_x, footer_y),
        CHANNEL_HANDLE,
        font=font_meta_bold,
        fill=data.accent_hex,
        anchor="ld",
    )`
        : `# واترمارک برند غیرفعال است`
    }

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
    render_currency_poster(
        sample,
        base_image_path="assets/base_poster_usd.jpg",
        output_path="output/usd_poster.png",
        size=(DEFAULT_WIDTH, DEFAULT_HEIGHT),
    )
    print("پوستر با موفقیت در output/usd_poster.png ذخیره شد.")
`;
}

export function generateTelegramBotPythonScript(
  config: PosterConfig,
  groupSettings: GroupBotSettings,
  currencies: CurrencyRate[],
): string {
  const safeHandle = config.channelHandle.replace(/["'\\]/g, '');
  const keywordLines = currencies
    .map((c) => {
      const kws = [...c.keywords, ...(groupSettings.customKeywords[c.code] ?? [])]
        .map((k) => `"${k.replace(/"/g, '\\"')}"`)
        .join(', ');
      return `    "${c.code}": [${kws}],`;
    })
    .join('\n');

  return `"""
bot.py — ربات تلگرام کامل قیمت ارز با پوستر اختصاصی، فعال در گروه‌ها و قابلیت‌های جدید تلگرام
شامل:
- Telegram Mini App (WebAppInfo + MenuButtonWebApp) برای اجرای المان تعاملی داخل تلگرام
- CopyTextButton (Bot API 7.11+) برای کپی تک‌کلیکی قیمت
- پاسخ خودکار در گروه‌ها با تشخیص هوشمند نام ارز در جملات فارسی + ضداسپم (Cooldown)
- تولید آنی پوستر PNG با Pillow و ارسال بالای کپشن
"""

from __future__ import annotations

import asyncio
import io
import json
import os
import time
from typing import Dict, Optional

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
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

from poster_generator import CurrencyPosterData, format_toman, render_currency_poster

load_dotenv()

BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
MINI_APP_URL = os.environ.get("MINI_APP_URL", "https://your-domain.com/?mode=miniapp")
GROUP_COOLDOWN_SECONDS = ${groupSettings.cooldownSeconds}
GROUP_REPLY_TO_MESSAGE = ${groupSettings.replyToMessage ? 'True' : 'False'}
GROUP_SILENT_MODE = ${groupSettings.silentInGroups ? 'True' : 'False'}
CHANNEL_HANDLE = "${safeHandle}"

# نگاشت کلمات کلیدی برای تشخیص خودکار در گروه‌ها
CURRENCY_KEYWORDS: Dict[str, list[str]] = {
${keywordLines}
}

# حافظه موقت کنترل اسپم گروه (chat_id, code) -> timestamp
_group_last_sent: Dict[tuple[int, str], float] = {}

# نمونه نرخ‌ها (در نسخه عملیاتی می‌توانید به API صرافی یا TGJU متصل کنید)
MARKET_DATA: Dict[str, CurrencyPosterData] = {
    "USD": CurrencyPosterData("USD", "دلار آمریکا", "US Dollar", 82450, 82100, 82650, 1.24, 82800, 81350, accent_hex="#34D399"),
    "EUR": CurrencyPosterData("EUR", "یورو اروپا", "Euro", 89320, 88900, 89600, 0.86, 89750, 88400, accent_hex="#38BDF8"),
    "GBP": CurrencyPosterData("GBP", "پوند انگلیس", "British Pound", 104650, 104100, 105050, -0.42, 105300, 104200, accent_hex="#38BDF8"),
    "AED": CurrencyPosterData("AED", "درهم امارات", "UAE Dirham", 22480, 22350, 22580, 1.08, 22610, 22190, accent_hex="#34D399"),
    "GOLD18": CurrencyPosterData("GOLD18", "طلای ۱۸ عیار", "18K Gold", 5842000, 5810000, 5865000, 1.92, 5870000, 5720000, unit_label_fa="تومان / گرم", accent_hex="#F59E0B"),
    "COIN_EMAMI": CurrencyPosterData("COIN_EMAMI", "سکه امامی", "Emami Coin", 66950000, 66400000, 67300000, 2.15, 67400000, 65500000, accent_hex="#F59E0B"),
    "USDT": CurrencyPosterData("USDT", "تتر (دلار دیجیتال)", "Tether USDT", 82980, 82750, 83150, 1.38, 83300, 81700, accent_hex="#2DD4BF"),
}


def normalize_fa(text: str) -> str:
    return (
        text.lower()
        .replace("ي", "ی")
        .replace("ك", "ک")
        .replace("\\u200c", " ")
        .strip()
    )


def detect_currency_code(text: str) -> Optional[str]:
    norm = normalize_fa(text)
    matches = []
    for code, keywords in CURRENCY_KEYWORDS.items():
        for kw in keywords:
            nkw = normalize_fa(kw)
            if nkw and nkw in norm:
                matches.append((len(nkw), code))
    if not matches:
        return None
    matches.sort(reverse=True)
    return matches[0][1]


def main_reply_keyboard() -> ReplyKeyboardMarkup:
    """منوی اصلی پی‌وی شامل دکمه اجرای مینی‌اپ تعاملی تلگرام (WebApp)."""
    return ReplyKeyboardMarkup(
        [
            [KeyboardButton("دلار آمریکا"), KeyboardButton("یورو اروپا")],
            [KeyboardButton("درهم امارات"), KeyboardButton("طلای ۱۸ عیار")],
            [
                KeyboardButton(
                    text="اجرای مینی‌اپ نرخ‌سنج و مبدل ارز",
                    web_app=WebAppInfo(url=MINI_APP_URL),
                )
            ],
        ],
        resize_keyboard=True,
    )


def currency_inline_keyboard(data: CurrencyPosterData, is_group: bool = False) -> InlineKeyboardMarkup:
    """چیدمان دکمه‌های شیشه‌ای مدرن با CopyTextButton و WebAppInfo."""
    copy_payload = f"{data.name_fa}: {format_toman(data.price_toman)} {data.unit_label_fa}"
    rows = [
        [
            InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"rate:{data.code}"),
            InlineKeyboardButton(
                "کپی قیمت",
                copy_text=CopyTextButton(text=copy_payload),
            ),
        ],
        [
            InlineKeyboardButton(
                f"باز کردن المان مبدل {data.name_fa} (Mini App)",
                web_app=WebAppInfo(url=f"{MINI_APP_URL}&currency={data.code}"),
            )
        ],
    ]
    if not is_group:
        rows.append(
            [
                InlineKeyboardButton(
                    "ارسال نرخ در گروه",
                    switch_inline_query=data.name_fa,
                )
            ]
        )
    return InlineKeyboardMarkup(rows)


async def send_currency_poster(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    code: str,
    is_group: bool = False,
) -> None:
    data = MARKET_DATA.get(code)
    if not data:
        return

    base_map = {
        "USD": "assets/base_poster_usd.jpg",
        "EUR": "assets/base_poster_eur.jpg",
        "GBP": "assets/base_poster_eur.jpg",
        "GOLD18": "assets/base_poster_gold.jpg",
        "COIN_EMAMI": "assets/base_poster_gold.jpg",
        "USDT": "assets/base_poster_crypto.jpg",
    }

    png_bytes = await asyncio.to_thread(
        render_currency_poster,
        data,
        base_map.get(code),
        None,
        (${config.width}, ${config.height}),
    )

    caption = (
        f"<b>{data.name_fa} ({data.code})</b>\\n"
        f"قیمت لحظه‌ای: <b>{format_toman(data.price_toman)} {data.unit_label_fa}</b>\\n"
        f"خرید: {format_toman(data.buy_toman)} | فروش: {format_toman(data.sell_toman)}\\n"
        f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}\\n"
        f"{CHANNEL_HANDLE}"
    )

    photo_file = io.BytesIO(png_bytes)
    photo_file.name = f"{code.lower()}_poster.png"

    message = update.effective_message
    if not message:
        return

    await context.bot.send_photo(
        chat_id=update.effective_chat.id,
        photo=photo_file,
        caption=caption,
        parse_mode="HTML",
        reply_markup=currency_inline_keyboard(data, is_group=is_group),
        reply_to_message_id=message.message_id if (is_group and GROUP_REPLY_TO_MESSAGE) else None,
        disable_notification=GROUP_SILENT_MODE if is_group else False,
    )


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    # تنظیم دکمه Menu Button تلگرام روی مینی‌اپ نرخ‌سنج
    await context.bot.set_chat_menu_button(
        chat_id=update.effective_chat.id,
        menu_button=MenuButtonWebApp(text="نرخ‌سنج زنده", web_app=WebAppInfo(url=MINI_APP_URL)),
    )
    await update.message.reply_text(
        f"سلام! به ربات {CHANNEL_HANDLE} خوش آمدید.\\n"
        "یکی از ارزهای زیر را انتخاب کنید یا مینی‌اپ تعاملی را اجرا نمایید:",
        reply_markup=main_reply_keyboard(),
    )


async def handle_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer("در حال تولید پوستر لحظه‌ای...")
    if query.data and query.data.startswith("rate:"):
        code = query.data.split(":", 1)[1]
        is_group = update.effective_chat.type in ("group", "supergroup")
        await send_currency_poster(update, context, code, is_group=is_group)


async def handle_webapp_data(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """دریافت داده‌های ارسالی از داخل Telegram Mini App (Telegram.WebApp.sendData)."""
    raw = update.effective_message.web_app_data.data
    try:
        payload = json.loads(raw)
        code = payload.get("currency", "USD")
        summary = payload.get("summary", "")
        if summary:
            await update.effective_message.reply_text(summary)
        await send_currency_poster(update, context, code, is_group=False)
    except Exception:
        await update.effective_message.reply_text("داده مینی‌اپ دریافت شد.")


async def handle_text_messages(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not update.effective_message.text:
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
    app = Application.builder().token(BOT_TOKEN).build()
    app.add_handler(CommandHandler("start", start_command))
    app.add_handler(CallbackQueryHandler(handle_callback))
    app.add_handler(MessageHandler(filters.StatusUpdate.WEB_APP_DATA, handle_webapp_data))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_text_messages))
    print(f"ربات {CHANNEL_HANDLE} با موفقیت اجرا شد...")
    app.run_polling(allowed_updates=Update.ALL_TYPES)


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

export const STARARZ_REPO_URL = 'https://github.com/arimakomi/StarArz';
export const STARARZ_QUICK_INSTALL_CMD =
  'bash <(curl -Ls https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh)';

export function generateLinuxInstallerScript(config: PosterConfig): string {
  const safeHandle = config.channelHandle.replace(/["'\\]/g, '');
  return `#!/usr/bin/env bash
# ==============================================================================
# StarArz — Quick Linux Installer & Interactive Management CLI (stararz)
# Repository: ${STARARZ_REPO_URL}
# Channel Handle: ${safeHandle}
# Quick Run: ${STARARZ_QUICK_INSTALL_CMD}
# ==============================================================================

set -euo pipefail

REPO_URL="${STARARZ_REPO_URL}.git"
RAW_INSTALLER_URL="https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh"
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
  read -rsp "Enter Telegram Bot Token from @BotFather: " input_token
  echo ""
  read -rp "Enter Mini App URL [https://your-domain.com/?mode=miniapp]: " input_miniapp
  input_miniapp="\${input_miniapp:-https://your-domain.com/?mode=miniapp}"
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
    echo "   2) Configure Bot Token & Mini App URL (.env)"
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
  const safeHandle = config.channelHandle.replace(/["'\\]/g, '');
  return `# ★ StarArz — ربات تلگرام هوشمند قیمت لحظه‌ای ارز با پوستر اختصاصی

پروژه رسمی گیت‌هاب: ${STARARZ_REPO_URL}

## نصب سریع یک‌خطی روی لینوکس (\`stararz\`)

\`\`\`bash
${STARARZ_QUICK_INSTALL_CMD}
\`\`\`

پس از اتمام نصب خودکار، هر زمان در ترمینال لینوکس دستور \`stararz\` را اجرا کنید تا منوی مدیریتی کامل (شروع، توقف، بروزرسانی از گیت‌هاب، تنظیم توکن، مشاهده لاگ زنده و تست پوستر Pillow) باز شود.

## امکانات اصلی
- رندر خودکار پوستر گرافیکی با کتابخانه **Pillow (PIL)** و فونت فارسی \`${config.fontFamilyName}\` در ابعاد \`${config.width}×${config.height}\`
- فعال در گروه‌های تلگرام با تشخیص هوشمند نام ارز (مثل دلار، یورو، درهم، طلا، سکه، تتر) و ضداسپم
- پشتیبانی از قابلیت‌های جدید تلگرام شامل **Telegram Mini App (\`WebAppInfo\`)** و دکمه کپی تک‌کلیکی **(\`CopyTextButton\`)**
- آیدی پیش‌فرض کانال/ربات: \`${safeHandle}\`

## تنظیمات BotFather
1. دستور \`/setprivacy\` را بزنید و حالت را روی \`Disable\` بگذارید تا ربات در گروه‌ها پیام‌ها را بخواند.
2. دستور \`/setmenubutton\` را بزنید و آدرس مینی‌اپ را ثبت کنید.
`;
}

