"""
bot.py — ربات تلگرام کامل StarArz با ۳۳ ارز و دارایی، پوستر فارسی راست‌چین، فعال در گروه‌ها
ویژگی‌ها:
- دریافت خودکار آیدی ربات (@username) از توکن تلگرام هنگام اجرا (get_me)
- مینی‌اپ تلگرام کاملاً دلبخواهی (در صورت خالی بودن MINI_APP_URL دکمه‌های وب‌اپ نمایش داده نمی‌شوند)
- تایم‌اوت بالا و آپلود سریع JPEG برای جلوگیری از خطای ReadTimeout/TimedOut در ارسال عکس
- همگام‌سازی زنده نرخ متقاطع ارزهای جهانی + پشتیبانی از ۳۳ ارز، طلا، سکه و رمزارز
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

from poster_generator import CurrencyPosterData, format_toman, render_currency_poster

load_dotenv()

logging.basicConfig(
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger("stararz")

BASE_DIR = Path(__file__).resolve().parent
BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"].strip()
RAW_MINI_APP_URL = os.environ.get("MINI_APP_URL", "").strip()
MINI_APP_ENABLED = (
    RAW_MINI_APP_URL.startswith("https://") and "your-domain.com" not in RAW_MINI_APP_URL
)
CUSTOM_HANDLE_OVERRIDE = os.environ.get("CHANNEL_HANDLE", "").strip()
GROUP_COOLDOWN_SECONDS = int(os.environ.get("GROUP_COOLDOWN_SECONDS", "10"))

# مقدار واقعی هنگام راه‌اندازی از توکن تلگرام (get_me) پر می‌شود
BOT_HANDLE = CUSTOM_HANDLE_OVERRIDE or "@StarArzBot"
BOT_DISPLAY_NAME = "StarArz"

# کاتالوگ کامل ۳۳ ارز، واحد پول جهانی، طلا، سکه و رمزارز
MARKET_DATA: Dict[str, CurrencyPosterData] = {
    # ارزهای پرکاربرد
    "USD": CurrencyPosterData("USD", "دلار آمریکا", "US Dollar", 82450, 82100, 82650, 1.24, 82800, 81350, accent_hex="#34D399"),
    "EUR": CurrencyPosterData("EUR", "یورو اروپا", "Euro", 89320, 88900, 89600, 0.86, 89750, 88400, accent_hex="#38BDF8"),
    "GBP": CurrencyPosterData("GBP", "پوند انگلیس", "British Pound", 104650, 104100, 105050, -0.42, 105300, 104200, accent_hex="#38BDF8"),
    "AED": CurrencyPosterData("AED", "درهم امارات", "UAE Dirham", 22480, 22350, 22580, 1.08, 22610, 22190, accent_hex="#34D399"),
    "TRY": CurrencyPosterData("TRY", "لیر ترکیه", "Turkish Lira", 2380, 2340, 2420, -0.15, 2410, 2350, accent_hex="#38BDF8"),
    "CAD": CurrencyPosterData("CAD", "دلار کانادا", "Canadian Dollar", 58940, 58500, 59300, 0.54, 59200, 58400, accent_hex="#34D399"),
    # ارزهای بین‌المللی و منطقه‌ای
    "CHF": CurrencyPosterData("CHF", "فرانک سوئیس", "Swiss Franc", 93800, 93250, 94250, 0.62, 94150, 93000, accent_hex="#38BDF8"),
    "CNY": CurrencyPosterData("CNY", "یوان چین", "Chinese Yuan", 11420, 11290, 11540, 0.31, 11500, 11310, accent_hex="#34D399"),
    "AUD": CurrencyPosterData("AUD", "دلار استرالیا", "Australian Dollar", 53650, 53200, 54050, 0.44, 53900, 53100, accent_hex="#34D399"),
    "JPY": CurrencyPosterData("JPY", "ین ژاپن", "Japanese Yen", 545, 535, 555, -0.28, 555, 540, accent_hex="#38BDF8"),
    "SAR": CurrencyPosterData("SAR", "ریال عربستان", "Saudi Riyal", 21980, 21800, 22150, 0.72, 22100, 21750, accent_hex="#34D399"),
    "QAR": CurrencyPosterData("QAR", "ریال قطر", "Qatari Riyal", 22640, 22450, 22800, 0.65, 22750, 22400, accent_hex="#34D399"),
    "KWD": CurrencyPosterData("KWD", "دینار کویت", "Kuwaiti Dinar", 268400, 266500, 269900, 0.91, 269500, 265800, accent_hex="#34D399"),
    "IQD": CurrencyPosterData("IQD", "دینار عراق (۱۰۰ دینار)", "Iraqi Dinar", 6290, 6200, 6380, 0.40, 6350, 6210, accent_hex="#34D399"),
    "OMR": CurrencyPosterData("OMR", "ریال عمان", "Omani Rial", 214100, 212800, 215400, 0.78, 215000, 212200, accent_hex="#34D399"),
    "RUB": CurrencyPosterData("RUB", "روبل روسیه", "Russian Ruble", 840, 820, 860, -0.35, 860, 825, accent_hex="#38BDF8"),
    "SEK": CurrencyPosterData("SEK", "کرون سوئد", "Swedish Krona", 7640, 7550, 7730, 0.22, 7700, 7560, accent_hex="#38BDF8"),
    "INR": CurrencyPosterData("INR", "روپیه هند", "Indian Rupee", 975, 955, 995, 0.18, 990, 960, accent_hex="#34D399"),
    "AFN": CurrencyPosterData("AFN", "افغانی افغانستان", "Afghan Afghani", 1190, 1170, 1215, 0.51, 1210, 1170, accent_hex="#34D399"),
    "AMD": CurrencyPosterData("AMD", "درام ارمنستان (۱۰۰ درام)", "Armenian Dram", 21200, 20900, 21500, 0.34, 21400, 20950, accent_hex="#38BDF8"),
    "GEL": CurrencyPosterData("GEL", "لاری گرجستان", "Georgian Lari", 29950, 29600, 30300, 0.47, 30200, 29650, accent_hex="#38BDF8"),
    "AZN": CurrencyPosterData("AZN", "منات آذربایجان", "Azerbaijani Manat", 48500, 48050, 48900, 0.63, 48800, 48100, accent_hex="#34D399"),
    # طلا و سکه
    "GOLD18": CurrencyPosterData("GOLD18", "طلای ۱۸ عیار", "18K Gold (1g)", 5842000, 5810000, 5865000, 1.92, 5870000, 5720000, unit_label_fa="تومان / گرم", accent_hex="#F59E0B"),
    "GOLD24": CurrencyPosterData("GOLD24", "طلای ۲۴ عیار", "24K Gold (1g)", 7789000, 7745000, 7825000, 1.95, 7830000, 7630000, unit_label_fa="تومان / گرم", accent_hex="#F59E0B"),
    "COIN_EMAMI": CurrencyPosterData("COIN_EMAMI", "سکه امامی", "Emami Gold Coin", 66950000, 66400000, 67300000, 2.15, 67400000, 65500000, accent_hex="#F59E0B"),
    "COIN_HALF": CurrencyPosterData("COIN_HALF", "نیم سکه بهار آزادی", "Half Gold Coin", 36400000, 36000000, 36800000, 1.65, 36900000, 35800000, accent_hex="#F59E0B"),
    "COIN_QUARTER": CurrencyPosterData("COIN_QUARTER", "ربع سکه بهار آزادی", "Quarter Gold Coin", 19850000, 19550000, 20150000, 1.40, 20200000, 19500000, accent_hex="#F59E0B"),
    "XAU_OZ": CurrencyPosterData("XAU_OZ", "انس جهانی طلا", "Gold Ounce (USD)", 2658, 2655, 2661, 0.82, 2672, 2634, unit_label_fa="دلار آمریکا", accent_hex="#F59E0B"),
    # رمزارزها
    "USDT": CurrencyPosterData("USDT", "تتر (دلار دیجیتال)", "Tether USDT", 82980, 82750, 83150, 1.38, 83300, 81700, accent_hex="#2DD4BF"),
    "BTC": CurrencyPosterData("BTC", "بیت‌کوین", "Bitcoin", 7945000000, 7920000000, 7970000000, 3.45, 8010000000, 7680000000, accent_hex="#2DD4BF"),
    "ETH": CurrencyPosterData("ETH", "اتریوم", "Ethereum", 296500000, 294800000, 298200000, 2.28, 301000000, 289000000, accent_hex="#2DD4BF"),
    "TON": CurrencyPosterData("TON", "تون‌کوین", "Toncoin", 512000, 508000, 516000, 1.85, 524000, 498000, accent_hex="#2DD4BF"),
    "SOL": CurrencyPosterData("SOL", "سولانا", "Solana", 19650000, 19500000, 19800000, 2.74, 20100000, 19100000, accent_hex="#2DD4BF"),
}

CURRENCY_CATEGORIES: Dict[str, List[str]] = {
    "popular": ["USD", "EUR", "GBP", "AED", "TRY", "CAD"],
    "regional": ["SAR", "QAR", "KWD", "IQD", "OMR", "AFN", "AMD", "GEL", "AZN"],
    "world": ["CHF", "CNY", "AUD", "JPY", "RUB", "SEK", "INR"],
    "gold": ["GOLD18", "GOLD24", "COIN_EMAMI", "COIN_HALF", "COIN_QUARTER", "XAU_OZ"],
    "crypto": ["USDT", "BTC", "ETH", "TON", "SOL"],
}

CURRENCY_KEYWORDS: Dict[str, List[str]] = {
    "USD": ["دلار", "دلار امریکا", "دلار آمریکا", "اسکناس دلار", "usd", "dollar"],
    "EUR": ["یورو", "يورو", "eur", "euro"],
    "GBP": ["پوند", "پوند انگلیس", "gbp", "pound"],
    "AED": ["درهم", "درهم امارات", "درهم دبی", "aed", "dirham"],
    "TRY": ["لیر", "لير", "لیر ترکیه", "try", "lira"],
    "CAD": ["دلار کانادا", "کانادا", "cad"],
    "CHF": ["فرانک", "فرانک سوئیس", "سوئیس", "chf"],
    "CNY": ["یوان", "يوان", "یوان چین", "cny", "rmb"],
    "AUD": ["دلار استرالیا", "استرالیا", "aud"],
    "JPY": ["ین", "ین ژاپن", "ژاپن", "jpy", "yen"],
    "SAR": ["ریال عربستان", "عربستان", "سعودی", "sar"],
    "QAR": ["ریال قطر", "قطر", "qar"],
    "KWD": ["دینار کویت", "کویت", "kwd"],
    "IQD": ["دینار عراق", "عراق", "دینار", "iqd"],
    "OMR": ["ریال عمان", "عمان", "omr"],
    "RUB": ["روبل", "روبل روسیه", "روسیه", "rub"],
    "SEK": ["کرون", "کرون سوئد", "سوئد", "sek"],
    "INR": ["روپیه", "روپیه هند", "هند", "inr"],
    "AFN": ["افغانی", "افغانستان", "afn"],
    "AMD": ["درام", "درام ارمنستان", "ارمنستان", "amd"],
    "GEL": ["لاری", "لاری گرجستان", "گرجستان", "gel"],
    "AZN": ["منات", "منات آذربایجان", "آذربایجان", "azn"],
    "GOLD18": ["طلا", "طلا ۱۸", "طلا 18", "طلای ۱۸ عیار", "گرم طلا", "gold"],
    "GOLD24": ["طلا ۲۴", "طلا 24", "طلای ۲۴ عیار", "gold24"],
    "COIN_EMAMI": ["سکه", "سکه امامی", "سکه تمام", "امامی", "coin"],
    "COIN_HALF": ["نیم سکه", "نیم‌سکه", "نیم"],
    "COIN_QUARTER": ["ربع سکه", "ربع‌سکه"],
    "XAU_OZ": ["انس", "انس طلا", "انس جهانی", "اونس", "xau"],
    "USDT": ["تتر", "دلار دیجیتال", "usdt", "tether"],
    "BTC": ["بیت کوین", "بیت‌کوین", "بیتکوین", "btc", "bitcoin"],
    "ETH": ["اتریوم", "اتريوم", "eth", "ethereum"],
    "TON": ["تون", "تون کوین", "تون‌کوین", "ton", "toncoin"],
    "SOL": ["سولانا", "sol", "solana"],
}

_group_last_sent: Dict[tuple[int, str], float] = {}
_poster_cache: Dict[tuple[str, int, str], tuple[float, bytes]] = {}
_last_fx_sync: float = 0.0


def normalize_fa(text: str) -> str:
    trans = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
    return (
        text.lower()
        .translate(trans)
        .replace("ي", "ی")
        .replace("ك", "ک")
        .replace("أ", "ا")
        .replace("إ", "ا")
        .replace("آ", "ا")
        .replace("\u200c", " ")
        .strip()
    )


def detect_currency_code(text: str) -> Optional[str]:
    norm = normalize_fa(text)
    if not norm:
        return None
    matches: List[tuple[int, str]] = []
    padded = f" {norm} "
    for code, keywords in CURRENCY_KEYWORDS.items():
        all_kws = keywords + [code, MARKET_DATA[code].name_fa]
        for kw in all_kws:
            nkw = normalize_fa(kw)
            if len(nkw) < 2:
                continue
            if norm == nkw or f" {nkw} " in padded or (len(nkw) >= 3 and nkw in norm):
                matches.append((len(nkw), code))
    if not matches:
        return None
    matches.sort(reverse=True)
    return matches[0][1]


async def maybe_sync_cross_rates() -> None:
    """بروزرسانی غیرمسدودکننده نرخ متقاطع ارزهای جهانی بر پایه نرخ دلار بازار."""
    global _last_fx_sync
    now = time.monotonic()
    if now - _last_fx_sync < 600:
        return
    _last_fx_sync = now
    usd_base = MARKET_DATA["USD"].price_toman
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get("https://open.er-api.com/v6/latest/USD")
            if resp.status_code != 200:
                return
            payload = resp.json()
            rates = payload.get("rates")
            if not isinstance(rates, dict):
                return
            for code, item in MARKET_DATA.items():
                if code in ("USD", "GOLD18", "GOLD24", "COIN_EMAMI", "COIN_HALF", "COIN_QUARTER", "XAU_OZ", "USDT", "BTC", "ETH", "TON", "SOL"):
                    continue
                per_usd = rates.get(code)
                if isinstance(per_usd, (int, float)) and per_usd > 0:
                    multiplier = 100 if code in ("IQD", "AMD") else 1
                    derived = max(10, int(round((usd_base / per_usd) * multiplier / 5.0) * 5))
                    spread = max(10, int(round(derived * 0.005 / 5.0) * 5))
                    item.price_toman = derived
                    item.buy_toman = max(1, derived - spread)
                    item.sell_toman = derived + spread
                    item.high_24h = max(item.high_24h, derived + spread * 2)
                    item.low_24h = min(item.low_24h, max(1, derived - spread * 2))
            logger.info("Cross FX rates synchronized from open.er-api.com.")
    except Exception as exc:
        logger.debug("Skipped live FX sync (%s); keeping cached rates.", exc)


def resolve_base_poster(code: str) -> Optional[Path]:
    assets_dir = BASE_DIR / "assets"
    if code in CURRENCY_CATEGORIES["gold"]:
        candidate = assets_dir / "base_poster_gold.jpg"
    elif code in CURRENCY_CATEGORIES["crypto"]:
        candidate = assets_dir / "base_poster_crypto.jpg"
    elif code in ("EUR", "GBP", "CHF", "TRY", "JPY", "RUB", "SEK", "AMD", "GEL"):
        candidate = assets_dir / "base_poster_eur.jpg"
    else:
        candidate = assets_dir / "base_poster_usd.jpg"
    return candidate if candidate.exists() else None


def main_reply_keyboard() -> ReplyKeyboardMarkup:
    rows = [
        [KeyboardButton("ارزهای پرکاربرد"), KeyboardButton("ارزهای منطقه‌ای و همسایه")],
        [KeyboardButton("ارزهای بین‌المللی"), KeyboardButton("طلا و سکه")],
        [KeyboardButton("تتر و رمزارزها"), KeyboardButton("تابلو کامل قیمت‌ها")],
    ]
    if MINI_APP_ENABLED:
        rows.append(
            [
                KeyboardButton(
                    text="اجرای مینی‌اپ نرخ‌سنج و مبدل ارز",
                    web_app=WebAppInfo(url=RAW_MINI_APP_URL),
                )
            ]
        )
    return ReplyKeyboardMarkup(rows, resize_keyboard=True)


def category_inline_keyboard(cat_key: str) -> InlineKeyboardMarkup:
    codes = CURRENCY_CATEGORIES.get(cat_key, CURRENCY_CATEGORIES["popular"])
    rows: List[List[InlineKeyboardButton]] = []
    for idx in range(0, len(codes), 2):
        pair = []
        for code in codes[idx : idx + 2]:
            d = MARKET_DATA[code]
            pair.append(
                InlineKeyboardButton(
                    f"{d.name_fa} — {format_toman(d.price_toman)}",
                    callback_data=f"rate:{code}",
                )
            )
        rows.append(pair)
    if MINI_APP_ENABLED:
        rows.append(
            [
                InlineKeyboardButton(
                    "اجرای مینی‌اپ کامل",
                    web_app=WebAppInfo(url=RAW_MINI_APP_URL),
                )
            ]
        )
    return InlineKeyboardMarkup(rows)


def currency_inline_keyboard(data: CurrencyPosterData, is_group: bool = False) -> InlineKeyboardMarkup:
    copy_payload = f"{data.name_fa}: {format_toman(data.price_toman)} {data.unit_label_fa}"
    rows: List[List[InlineKeyboardButton]] = [
        [
            InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"rate:{data.code}"),
            InlineKeyboardButton("کپی قیمت", copy_text=CopyTextButton(text=copy_payload)),
        ]
    ]
    if MINI_APP_ENABLED:
        sep = "&" if "?" in RAW_MINI_APP_URL else "?"
        rows.append(
            [
                InlineKeyboardButton(
                    f"باز کردن مینی‌اپ مبدل {data.name_fa}",
                    web_app=WebAppInfo(url=f"{RAW_MINI_APP_URL}{sep}currency={data.code}"),
                )
            ]
        )
    if not is_group:
        rows.append([InlineKeyboardButton("ارسال نرخ در گروه", switch_inline_query=data.name_fa)])
    return InlineKeyboardMarkup(rows)


def get_cached_poster_jpeg(data: CurrencyPosterData) -> bytes:
    cache_key = (data.code, data.price_toman, BOT_HANDLE)
    cached = _poster_cache.get(cache_key)
    now = time.monotonic()
    if cached and (now - cached[0]) < 60.0:
        return cached[1]

    jpeg_bytes = render_currency_poster(
        data,
        base_image_path=resolve_base_poster(data.code),
        size=(1200, 675),
        font_bold_path=BASE_DIR / "fonts" / "Vazirmatn-Bold.ttf",
        font_regular_path=BASE_DIR / "fonts" / "Vazirmatn-Regular.ttf",
        channel_handle=BOT_HANDLE,
        image_format="JPEG",
    )
    _poster_cache[cache_key] = (now, jpeg_bytes)
    return jpeg_bytes


async def send_currency_poster(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    code: str,
    is_group: bool = False,
) -> None:
    await maybe_sync_cross_rates()
    data = MARKET_DATA.get(code)
    if not data or not update.effective_message or not update.effective_chat:
        return

    caption = (
        f"<b>{data.name_fa} ({data.code})</b>\n"
        f"قیمت لحظه‌ای: <b>{format_toman(data.price_toman)} {data.unit_label_fa}</b>\n"
        f"خرید: {format_toman(data.buy_toman)}  |  فروش: {format_toman(data.sell_toman)}\n"
        f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}\n"
        f"{BOT_HANDLE}"
    )
    markup = currency_inline_keyboard(data, is_group=is_group)
    reply_id = update.effective_message.message_id if is_group else None

    try:
        jpeg_bytes = await asyncio.to_thread(get_cached_poster_jpeg, data)
    except Exception as exc:
        logger.exception("Poster rendering failed for %s: %s", code, exc)
        await context.bot.send_message(
            chat_id=update.effective_chat.id,
            text=caption,
            parse_mode="HTML",
            reply_markup=markup,
            reply_to_message_id=reply_id,
        )
        return

    # ارسال با تکرار خودکار (Retry) در صورت کندی موقت شبکه + Fallback متنی تا هرگز قیمت بی‌جواب نماند
    for attempt in range(2):
        try:
            photo_file = io.BytesIO(jpeg_bytes)
            photo_file.name = f"{code.lower()}_poster.jpg"
            await context.bot.send_photo(
                chat_id=update.effective_chat.id,
                photo=photo_file,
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
            logger.warning("send_photo timed out on attempt %d for %s", attempt + 1, code)
            await asyncio.sleep(1.0)
        except TelegramError as exc:
            logger.error("Telegram error in send_photo for %s: %s", code, exc)
            break

    # در صورت قطع موقت آپلود مدیا، نرخ دقیق را به‌صورت متنی ارسال کن تا کاربر معطل نماند
    await context.bot.send_message(
        chat_id=update.effective_chat.id,
        text=caption,
        parse_mode="HTML",
        reply_markup=markup,
        reply_to_message_id=reply_id,
    )


async def post_init(app: Application) -> None:
    """دریافت خودکار آیدی ربات از توکن تلگرام و همگام‌سازی اولیه نرخ‌ها."""
    global BOT_HANDLE, BOT_DISPLAY_NAME
    try:
        me = await app.bot.get_me()
        if me.username and not CUSTOM_HANDLE_OVERRIDE:
            BOT_HANDLE = f"@{me.username}"
        if me.first_name:
            BOT_DISPLAY_NAME = me.first_name
        logger.info(
            "Bot initialized automatically from token: %s (%s) | MiniApp=%s",
            BOT_HANDLE,
            BOT_DISPLAY_NAME,
            "ENABLED" if MINI_APP_ENABLED else "OPTIONAL/OFF",
        )
    except Exception as exc:
        logger.warning("Could not fetch bot username via get_me(): %s", exc)

    await maybe_sync_cross_rates()


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_chat or not update.message:
        return
    if MINI_APP_ENABLED:
        try:
            await context.bot.set_chat_menu_button(
                chat_id=update.effective_chat.id,
                menu_button=MenuButtonWebApp(text="نرخ‌سنج زنده", web_app=WebAppInfo(url=RAW_MINI_APP_URL)),
            )
        except TelegramError:
            pass

    await update.message.reply_text(
        f"سلام! به ربات {BOT_HANDLE} خوش آمدید.\n"
        f"بیش از {len(MARKET_DATA)} ارز، واحد پول جهانی، طلا، سکه و رمزارز با پوستر اختصاصی آماده است.\n"
        "یکی از دسته‌های زیر را انتخاب کنید یا نام ارز (مثلاً دلار، یورو، درهم، دینار عراق، لیر، طلا یا تتر) را بنویسید:",
        reply_markup=main_reply_keyboard(),
    )


async def handle_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    if not query:
        return
    try:
        await query.answer("در حال آماده‌سازی پوستر...")
    except TelegramError:
        pass
    if query.data and query.data.startswith("rate:"):
        code = query.data.split(":", 1)[1]
        is_group = bool(update.effective_chat and update.effective_chat.type in ("group", "supergroup"))
        await send_currency_poster(update, context, code, is_group=is_group)


async def handle_webapp_data(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not update.effective_message.web_app_data:
        return
    try:
        payload = json.loads(update.effective_message.web_app_data.data)
        code = payload.get("currency", "USD")
        if payload.get("summary"):
            await update.effective_message.reply_text(str(payload["summary"]))
        await send_currency_poster(update, context, code, is_group=False)
    except Exception:
        await update.effective_message.reply_text("داده مینی‌اپ دریافت شد.")


async def handle_text_messages(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not update.effective_message.text or not update.effective_chat:
        return
    text = update.effective_message.text.strip()
    is_group = update.effective_chat.type in ("group", "supergroup")

    if not is_group:
        menu_map = {
            "ارزهای پرکاربرد": ("popular", "ارزهای پرکاربرد بازار آزاد:"),
            "ارزهای منطقه‌ای و همسایه": ("regional", "ارزهای کشورهای همسایه و منطقه:"),
            "ارزهای بین‌المللی": ("world", "ارزهای بین‌المللی:"),
            "طلا و سکه": ("gold", "بازار طلا، سکه و انس جهانی:"),
            "تتر و رمزارزها": ("crypto", "تتر و رمزارزهای شاخص:"),
        }
        if text in menu_map:
            cat_key, title = menu_map[text]
            await update.effective_message.reply_text(title, reply_markup=category_inline_keyboard(cat_key))
            return

        if text == "تابلو کامل قیمت‌ها":
            await maybe_sync_cross_rates()
            summary_codes = ["USD", "EUR", "GBP", "AED", "TRY", "CAD", "SAR", "IQD", "GOLD18", "COIN_EMAMI", "USDT", "BTC"]
            lines = [f"<b>تابلو خلاصه بازار — {BOT_HANDLE}</b>", ""]
            for c in summary_codes:
                d = MARKET_DATA[c]
                lines.append(f"• {d.name_fa}: <b>{format_toman(d.price_toman)}</b> {d.unit_label_fa}")
            await update.effective_message.reply_text(
                "\n".join(lines),
                parse_mode="HTML",
                reply_markup=category_inline_keyboard("popular"),
            )
            return

    code = detect_currency_code(text)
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
        .pool_timeout(30.0)
        .post_init(post_init)
        .build()
    )
    app.add_handler(CommandHandler("start", start_command))
    app.add_handler(CallbackQueryHandler(handle_callback))
    app.add_handler(MessageHandler(filters.StatusUpdate.WEB_APP_DATA, handle_webapp_data))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_text_messages))
    logger.info("Starting StarArz polling...")
    app.run_polling(allowed_updates=Update.ALL_TYPES, drop_pending_updates=True)


if __name__ == "__main__":
    main()
