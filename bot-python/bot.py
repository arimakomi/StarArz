"""
bot.py — ربات تلگرام فوق‌سریع StarArz با ۳۸ ارز، طلا، سکه و رمزارز زنده (بیت‌پین + TGJU)
ویژگی‌ها:
- رندر فوق‌سریع پوستر (کش لایه پایه + کش file_id تلگرام + آپدیت پس‌زمینه قیمت‌ها بدون معطلی کاربر)
- قابلیت روشن و خاموش کردن مینی‌اپ هم از منوی لینوکس (stararz) و هم با دستور /miniapp on | off در تلگرام
- دریافت قیمت لحظه‌ای رمزارزها و تتر مستقیم از API رسمی بیت‌پین (docs.bitpin.ir) و ارز/طلا از TGJU
- دریافت خودکار آیدی ربات (@username) از توکن تلگرام هنگام اجرا (get_me)
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import os
import time
from pathlib import Path
from typing import Dict, List, Optional, Set
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from dotenv import load_dotenv
from telegram import (
    CopyTextButton,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    MenuButtonDefault,
    MenuButtonWebApp,
    ReplyKeyboardMarkup,
    Update,
    WebAppInfo,
)
from telegram.constants import ChatAction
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
from poster_generator import (
    CurrencyPosterData,
    format_toman,
    prewarm_poster_templates,
    render_currency_poster,
)

load_dotenv()

logging.basicConfig(
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger("stararz")

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"
BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"].strip()
RAW_MINI_APP_URL = os.environ.get("MINI_APP_URL", "").strip()
CUSTOM_HANDLE_OVERRIDE = os.environ.get("CHANNEL_HANDLE", "").strip()
GROUP_COOLDOWN_SECONDS = int(os.environ.get("GROUP_COOLDOWN_SECONDS", "10"))
MARKET_REFRESH_INTERVAL = int(os.environ.get("MARKET_REFRESH_INTERVAL", "60"))


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on", "enable", "enabled")


def _parse_admin_ids() -> Set[int]:
    raw = os.environ.get("ADMIN_USER_IDS", "").strip()
    ids: Set[int] = set()
    for part in raw.replace(";", ",").split(","):
        part = part.strip()
        if part.isdigit():
            ids.add(int(part))
    return ids


ADMIN_USER_IDS = _parse_admin_ids()
BOT_HANDLE = CUSTOM_HANDLE_OVERRIDE or "@StarArzBot"
BOT_DISPLAY_NAME = "StarArz"


def build_mini_app_url(raw_url: str, currency_code: Optional[str] = None) -> Optional[str]:
    cleaned = raw_url.strip()
    if not cleaned or not cleaned.startswith("https://"):
        return None
    if "your-domain.com" in cleaned or "example.com" in cleaned:
        return None
    try:
        parsed = urlparse(cleaned)
        if parsed.scheme != "https" or not parsed.netloc:
            return None
        query = dict(parse_qsl(parsed.query, keep_blank_values=True))
        if currency_code:
            query["currency"] = currency_code.upper()
        return urlunparse(parsed._replace(query=urlencode(query)))
    except Exception:
        return None


MINI_APP_BASE_URL = build_mini_app_url(RAW_MINI_APP_URL)
# قابل تغییر در لحظه با دستور /miniapp on | off یا منوی stararz
MINI_APP_TOGGLE = _parse_bool_env("MINI_APP_ENABLED", default=MINI_APP_BASE_URL is not None)


def is_mini_app_active() -> bool:
    return bool(MINI_APP_TOGGLE and MINI_APP_BASE_URL)


def persist_mini_app_flag(enabled: bool) -> None:
    """ذخیره وضعیت روشن/خاموش مینی‌اپ در فایل .env تا پس از ریستارت هم حفظ شود."""
    if not ENV_FILE.exists():
        return
    try:
        lines = ENV_FILE.read_text(encoding="utf-8").splitlines()
        updated = False
        new_lines = []
        val = "true" if enabled else "false"
        for line in lines:
            if line.startswith("MINI_APP_ENABLED="):
                new_lines.append(f'MINI_APP_ENABLED="{val}"')
                updated = True
            else:
                new_lines.append(line)
        if not updated:
            new_lines.append(f'MINI_APP_ENABLED="{val}"')
        ENV_FILE.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
        try:
            os.chmod(ENV_FILE, 0o600)
        except OSError:
            pass
    except Exception as exc:
        logger.warning("Could not persist MINI_APP_ENABLED to .env: %s", exc)


# کاتالوگ کامل ۳۸ ارز، واحد پول جهانی، طلا، سکه و رمزارز
MARKET_DATA: Dict[str, CurrencyPosterData] = {
    "USD": CurrencyPosterData("USD", "دلار آمریکا", "US Dollar", 295000, 293800, 296200, -1.35, 300000, 295000, accent_hex="#34D399"),
    "EUR": CurrencyPosterData("EUR", "یورو اروپا", "Euro", 324880, 323600, 326150, -2.07, 328090, 324850, accent_hex="#38BDF8"),
    "GBP": CurrencyPosterData("GBP", "پوند انگلیس", "British Pound", 388690, 387150, 390250, -2.05, 392340, 388330, accent_hex="#38BDF8"),
    "AED": CurrencyPosterData("AED", "درهم امارات", "UAE Dirham", 81262, 80950, 81600, -1.47, 81725, 81252, accent_hex="#34D399"),
    "TRY": CurrencyPosterData("TRY", "لیر ترکیه", "Turkish Lira", 5880, 5850, 5910, -1.53, 5910, 5870, accent_hex="#38BDF8"),
    "CAD": CurrencyPosterData("CAD", "دلار کانادا", "Canadian Dollar", 208940, 208100, 209800, -1.78, 210340, 208940, accent_hex="#34D399"),
    "CHF": CurrencyPosterData("CHF", "فرانک سوئیس", "Swiss Franc", 354120, 352700, 355550, -2.29, 357830, 353970, accent_hex="#38BDF8"),
    "CNY": CurrencyPosterData("CNY", "یوان چین", "Chinese Yuan", 44840, 44660, 45020, -1.49, 45090, 44830, accent_hex="#34D399"),
    "AUD": CurrencyPosterData("AUD", "دلار استرالیا", "Australian Dollar", 197240, 196450, 198050, -2.15, 198970, 196920, accent_hex="#34D399"),
    "JPY": CurrencyPosterData("JPY", "ین ژاپن", "Japanese Yen", 1870, 1860, 1880, -1.56, 1881, 1869, accent_hex="#38BDF8"),
    "SAR": CurrencyPosterData("SAR", "ریال عربستان", "Saudi Riyal", 79498, 79180, 79820, -1.55, 79955, 79492, accent_hex="#34D399"),
    "QAR": CurrencyPosterData("QAR", "ریال قطر", "Qatari Riyal", 80860, 80540, 81180, -5.19, 81260, 80490, accent_hex="#34D399"),
    "KWD": CurrencyPosterData("KWD", "دینار کویت", "Kuwaiti Dinar", 960540, 956700, 964400, -1.35, 966060, 960460, accent_hex="#34D399"),
    "IQD": CurrencyPosterData("IQD", "دینار عراق (۱۰۰ دینار)", "Iraqi Dinar", 19140, 19060, 19220, -4.08, 19240, 19050, accent_hex="#34D399"),
    "OMR": CurrencyPosterData("OMR", "ریال عمان", "Omani Rial", 775820, 772700, 778900, -1.51, 780470, 775750, accent_hex="#34D399"),
    "RUB": CurrencyPosterData("RUB", "روبل روسیه", "Russian Ruble", 3651, 3635, 3670, -1.18, 3684, 3618, accent_hex="#38BDF8"),
    "SEK": CurrencyPosterData("SEK", "کرون سوئد", "Swedish Krona", 29000, 28880, 29120, -1.79, 29450, 28920, accent_hex="#38BDF8"),
    "INR": CurrencyPosterData("INR", "روپیه هند", "Indian Rupee", 3222, 3208, 3236, -0.78, 3241, 3221, accent_hex="#34D399"),
    "AFN": CurrencyPosterData("AFN", "افغانی افغانستان", "Afghan Afghani", 4639, 4620, 4660, -1.47, 4706, 4639, accent_hex="#34D399"),
    "AMD": CurrencyPosterData("AMD", "درام ارمنستان (۱۰۰ درام)", "Armenian Dram", 82900, 82550, 83250, -1.45, 83200, 79800, accent_hex="#38BDF8"),
    "GEL": CurrencyPosterData("GEL", "لاری گرجستان", "Georgian Lari", 114900, 114450, 115350, -1.45, 115510, 114890, accent_hex="#38BDF8"),
    "AZN": CurrencyPosterData("AZN", "منات آذربایجان", "Azerbaijani Manat", 175360, 174650, 176050, -1.51, 176360, 175340, accent_hex="#34D399"),
    "GOLD18": CurrencyPosterData("GOLD18", "طلای ۱۸ عیار", "18K Gold (1g)", 25785300, 25682000, 25888000, -3.18, 26604600, 25738700, unit_label_fa="تومان / گرم", accent_hex="#F59E0B"),
    "GOLD24": CurrencyPosterData("GOLD24", "طلای ۲۴ عیار", "24K Gold (1g)", 34380100, 34243000, 34518000, -3.18, 35472500, 34317900, unit_label_fa="تومان / گرم", accent_hex="#F59E0B"),
    "COIN_EMAMI": CurrencyPosterData("COIN_EMAMI", "سکه امامی", "Emami Gold Coin", 262005000, 260957000, 263053000, -2.76, 266270000, 261990000, accent_hex="#F59E0B"),
    "COIN_HALF": CurrencyPosterData("COIN_HALF", "نیم سکه بهار آزادی", "Half Gold Coin", 139230000, 138673000, 139787000, -2.12, 141040000, 139120000, accent_hex="#F59E0B"),
    "COIN_QUARTER": CurrencyPosterData("COIN_QUARTER", "ربع سکه بهار آزادی", "Quarter Gold Coin", 75080000, 74780000, 75380000, -2.69, 76030000, 75000000, accent_hex="#F59E0B"),
    "XAU_OZ": CurrencyPosterData("XAU_OZ", "انس جهانی طلا", "Gold Ounce (USD)", 3638, 3634, 3642, -0.16, 3698, 3609, unit_label_fa="دلار آمریکا", accent_hex="#F59E0B"),
    "USDT": CurrencyPosterData("USDT", "تتر (دلار دیجیتال)", "Tether USDT", 299950, 299200, 300700, 0.0, 299951, 299942, accent_hex="#2DD4BF"),
    "BTC": CurrencyPosterData("BTC", "بیت‌کوین", "Bitcoin", 17729280000, 17684957000, 17773603000, -2.42, 18444000000, 17700000000, accent_hex="#2DD4BF"),
    "ETH": CurrencyPosterData("ETH", "اتریوم", "Ethereum", 495944000, 494704000, 497184000, -1.42, 513000000, 490500000, accent_hex="#2DD4BF"),
    "TON": CurrencyPosterData("TON", "تون‌کوین", "Toncoin", 286152, 285450, 286850, -1.64, 296350, 283452, accent_hex="#2DD4BF"),
    "SOL": CurrencyPosterData("SOL", "سولانا", "Solana", 21371500, 21318000, 21425000, -1.76, 22090900, 21250000, accent_hex="#2DD4BF"),
    "TRX": CurrencyPosterData("TRX", "ترون", "TRON", 89672, 89450, 89900, -1.10, 91212, 89086, accent_hex="#2DD4BF"),
    "DOGE": CurrencyPosterData("DOGE", "دوج‌کوین", "Dogecoin", 17556, 17510, 17600, 0.40, 17752, 17140, accent_hex="#2DD4BF"),
    "BNB": CurrencyPosterData("BNB", "بایننس‌کوین", "BNB", 166036000, 165620000, 166450000, -1.29, 170594000, 165245000, accent_hex="#2DD4BF"),
    "XRP": CurrencyPosterData("XRP", "ریپل", "Ripple XRP", 280100, 279400, 280800, -2.21, 288959, 280000, accent_hex="#2DD4BF"),
    "PAXG": CurrencyPosterData("PAXG", "پکس‌گلد (طلای دیجیتال)", "PAX Gold", 1096341000, 1093600000, 1099080000, -1.42, 1123766000, 1087728000, accent_hex="#F59E0B"),
}

CURRENCY_CATEGORIES: Dict[str, List[str]] = {
    "popular": ["USD", "EUR", "GBP", "AED", "TRY", "CAD"],
    "regional": ["SAR", "QAR", "KWD", "IQD", "OMR", "AFN", "AMD", "GEL", "AZN"],
    "world": ["CHF", "CNY", "AUD", "JPY", "RUB", "SEK", "INR"],
    "gold": ["GOLD18", "GOLD24", "COIN_EMAMI", "COIN_HALF", "COIN_QUARTER", "XAU_OZ", "PAXG"],
    "crypto": ["USDT", "BTC", "ETH", "TON", "SOL", "TRX", "DOGE", "BNB", "XRP"],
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
    "TRX": ["ترون", "trx", "tron"],
    "DOGE": ["دوج", "دوج کوین", "دوج‌کوین", "doge", "dogecoin"],
    "BNB": ["بایننس", "بایننس کوین", "bnb"],
    "XRP": ["ریپل", "xrp", "ripple"],
    "PAXG": ["پکس گلد", "پکس‌گلد", "طلای دیجیتال", "paxg"],
}

_group_last_sent: Dict[tuple[int, str], float] = {}
# کش بایت JPEG و کش file_id تلگرام (ارسال تکراری بدون آپلود = زیر ۵۰ میلی‌ثانیه!)
_poster_bytes_cache: Dict[tuple[str, int, str, int], tuple[float, bytes]] = {}
_telegram_file_id_cache: Dict[tuple[str, int, str, int], tuple[float, str]] = {}
_bg_refresh_task: Optional[asyncio.Task] = None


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
    if is_mini_app_active() and MINI_APP_BASE_URL:
        rows.append(
            [
                KeyboardButton(
                    text="اجرای مینی‌اپ نرخ‌سنج و مبدل ارز",
                    web_app=WebAppInfo(url=MINI_APP_BASE_URL),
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
    if is_mini_app_active() and MINI_APP_BASE_URL:
        rows.append(
            [
                InlineKeyboardButton(
                    "اجرای مینی‌اپ کامل",
                    web_app=WebAppInfo(url=MINI_APP_BASE_URL),
                )
            ]
        )
    return InlineKeyboardMarkup(rows)


def currency_inline_keyboard(data: CurrencyPosterData, is_group: bool = False) -> InlineKeyboardMarkup:
    copy_payload = f"{data.name_fa}: {format_toman(data.price_toman)} {data.unit_label_fa}"
    rows: List[List[InlineKeyboardButton]] = [
        [
            InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"refresh:{data.code}"),
            InlineKeyboardButton("کپی قیمت", copy_text=CopyTextButton(text=copy_payload)),
        ]
    ]
    if is_mini_app_active() and MINI_APP_BASE_URL:
        curr_url = build_mini_app_url(MINI_APP_BASE_URL, data.code)
        if curr_url:
            rows.append(
                [
                    InlineKeyboardButton(
                        f"باز کردن مینی‌اپ مبدل {data.name_fa}",
                        web_app=WebAppInfo(url=curr_url),
                    )
                ]
            )
    if not is_group:
        rows.append([InlineKeyboardButton("ارسال نرخ در گروه", switch_inline_query=data.name_fa)])
    return InlineKeyboardMarkup(rows)


def _poster_cache_key(data: CurrencyPosterData) -> tuple[str, int, str, int]:
    minute_bucket = int(time.time() // 60)
    return (data.code, data.price_toman, BOT_HANDLE, minute_bucket)


def get_cached_poster_jpeg(data: CurrencyPosterData) -> bytes:
    cache_key = _poster_cache_key(data)
    cached = _poster_bytes_cache.get(cache_key)
    now = time.monotonic()
    if cached and (now - cached[0]) < 90.0:
        return cached[1]

    jpeg_bytes = render_currency_poster(
        data,
        base_image_path=resolve_base_poster(data.code),
        size=(1200, 675),
        font_bold_path=BASE_DIR / "fonts" / "Vazirmatn-Bold.ttf",
        font_regular_path=BASE_DIR / "fonts" / "Vazirmatn-Regular.ttf",
        channel_handle=BOT_HANDLE,
        image_format="JPEG",
        logo_path=BASE_DIR / "assets" / "stararz_logo.png",
        show_logo=True,
    )
    if len(_poster_bytes_cache) > 80:
        _poster_bytes_cache.clear()
    _poster_bytes_cache[cache_key] = (now, jpeg_bytes)
    return jpeg_bytes


async def send_currency_poster(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    code: str,
    is_group: bool = False,
    force_refresh: bool = False,
) -> None:
    # در حالت عادی بدون معطلی از آخرین قیمت زنده پس‌زمینه استفاده می‌شود؛
    # فقط با کلیک روی «بروزرسانی لحظه‌ای» یک درخواست تازه با تایم‌اوت کوتاه انجام می‌شود.
    if force_refresh:
        try:
            await asyncio.wait_for(sync_live_market_data(MARKET_DATA, force=True), timeout=4.5)
        except Exception:
            pass

    data = MARKET_DATA.get(code)
    if not data or not update.effective_message or not update.effective_chat:
        return

    source_note = "بیت‌پین" if code in ("USDT", "BTC", "ETH", "TON", "SOL", "TRX", "DOGE", "BNB", "XRP", "PAXG") else "بازار آزاد"
    caption = (
        f"<b>{data.name_fa} ({data.code})</b>\n"
        f"قیمت لحظه‌ای ({source_note}): <b>{format_toman(data.price_toman)} {data.unit_label_fa}</b>\n"
        f"خرید: {format_toman(data.buy_toman)}  |  فروش: {format_toman(data.sell_toman)}\n"
        f"بازه امروز: {format_toman(data.low_24h)} تا {format_toman(data.high_24h)}\n"
        f"{BOT_HANDLE}"
    )
    markup = currency_inline_keyboard(data, is_group=is_group)
    reply_id = update.effective_message.message_id if is_group else None
    cache_key = _poster_cache_key(data)

    # مسیر فوق‌سریع ۱: ارسال مستقیم file_id کش‌شده تلگرام (صفر بایت آپلود، زیر ۵۰ میلی‌ثانیه!)
    cached_fid = _telegram_file_id_cache.get(cache_key)
    if cached_fid and (time.monotonic() - cached_fid[0]) < 120.0:
        try:
            await context.bot.send_photo(
                chat_id=update.effective_chat.id,
                photo=cached_fid[1],
                caption=caption,
                parse_mode="HTML",
                reply_markup=markup,
                reply_to_message_id=reply_id,
            )
            return
        except TelegramError:
            _telegram_file_id_cache.pop(cache_key, None)

    # نمایش وضعیت در حال ارسال عکس بدون مسدود کردن رندر
    asyncio.create_task(context.bot.send_chat_action(chat_id=update.effective_chat.id, action=ChatAction.UPLOAD_PHOTO))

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

    for attempt in range(2):
        try:
            photo_file = io.BytesIO(jpeg_bytes)
            photo_file.name = f"{code.lower()}_poster.jpg"
            sent = await context.bot.send_photo(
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
            if sent.photo:
                if len(_telegram_file_id_cache) > 120:
                    _telegram_file_id_cache.clear()
                _telegram_file_id_cache[cache_key] = (time.monotonic(), sent.photo[-1].file_id)
            return
        except TimedOut:
            logger.warning("send_photo timed out on attempt %d for %s", attempt + 1, code)
            await asyncio.sleep(0.8)
        except TelegramError as exc:
            logger.error("Telegram error in send_photo for %s: %s", code, exc)
            break

    await context.bot.send_message(
        chat_id=update.effective_chat.id,
        text=caption,
        parse_mode="HTML",
        reply_markup=markup,
        reply_to_message_id=reply_id,
    )


async def _background_market_loop() -> None:
    """بروزرسانی خودکار و غیرمسدودکننده نرخ‌ها در پس‌زمینه تا هیچ کاربری منتظر API نماند."""
    while True:
        try:
            await sync_live_market_data(MARKET_DATA, force=True)
        except Exception as exc:
            logger.debug("Background market sync error: %s", exc)
        await asyncio.sleep(max(30, MARKET_REFRESH_INTERVAL))


async def _apply_chat_menu_button(bot, chat_id: int) -> None:
    try:
        if is_mini_app_active() and MINI_APP_BASE_URL:
            await bot.set_chat_menu_button(
                chat_id=chat_id,
                menu_button=MenuButtonWebApp(text="نرخ‌سنج زنده", web_app=WebAppInfo(url=MINI_APP_BASE_URL)),
            )
        else:
            await bot.set_chat_menu_button(
                chat_id=chat_id,
                menu_button=MenuButtonDefault(),
            )
    except TelegramError:
        pass


async def post_init(app: Application) -> None:
    """دریافت آیدی ربات از توکن، پیش‌گرم کردن قالب پوسترها و شروع حلقه آپدیت پس‌زمینه."""
    global BOT_HANDLE, BOT_DISPLAY_NAME, _bg_refresh_task
    try:
        me = await app.bot.get_me()
        if me.username and not CUSTOM_HANDLE_OVERRIDE:
            BOT_HANDLE = f"@{me.username}"
        if me.first_name:
            BOT_DISPLAY_NAME = me.first_name
        logger.info(
            "Bot initialized from token: %s (%s) | MiniApp=%s",
            BOT_HANDLE,
            BOT_DISPLAY_NAME,
            f"ON ({MINI_APP_BASE_URL})" if is_mini_app_active() else "OFF",
        )
    except Exception as exc:
        logger.warning("Could not fetch bot username via get_me(): %s", exc)

    # پیش‌گرم کردن قالب‌های پوستر + لوگو + فونت‌ها در رم (رندرهای بعدی زیر ۲۵ میلی‌ثانیه!)
    await asyncio.to_thread(
        prewarm_poster_templates,
        BASE_DIR / "assets",
        (1200, 675),
        BASE_DIR / "assets" / "stararz_logo.png",
        BASE_DIR / "fonts" / "Vazirmatn-Bold.ttf",
        BASE_DIR / "fonts" / "Vazirmatn-Regular.ttf",
    )
    logger.info("Poster base templates & fonts pre-warmed in RAM.")

    await sync_live_market_data(MARKET_DATA, force=True)
    _bg_refresh_task = asyncio.create_task(_background_market_loop())


async def post_shutdown(_app: Application) -> None:
    if _bg_refresh_task and not _bg_refresh_task.done():
        _bg_refresh_task.cancel()


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_chat or not update.message:
        return
    await _apply_chat_menu_button(context.bot, update.effective_chat.id)
    await update.message.reply_text(
        f"سلام! به ربات {BOT_HANDLE} خوش آمدید.\n"
        f"{len(MARKET_DATA)} ارز، طلا، سکه و رمزارز با نرخ زنده بیت‌پین و بازار آزاد همراه با پوستر اختصاصی آماده است.\n"
        "یکی از دسته‌های زیر را انتخاب کنید یا نام ارز (مثلاً دلار، یورو، درهم، طلا، تتر، بیت‌کوین یا ترون) را بنویسید:",
        reply_markup=main_reply_keyboard(),
    )


async def miniapp_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """دستور /miniapp on | off | status برای روشن و خاموش کردن سریع مینی‌اپ از داخل تلگرام."""
    global MINI_APP_TOGGLE
    if not update.effective_message or not update.effective_chat or not update.effective_user:
        return
    if ADMIN_USER_IDS and update.effective_user.id not in ADMIN_USER_IDS:
        await update.effective_message.reply_text("فقط ادمین ربات می‌تواند وضعیت مینی‌اپ را تغییر دهد.")
        return

    arg = (context.args[0].strip().lower() if context.args else "status")
    if arg in ("on", "enable", "1", "روشن", "فعال"):
        if not MINI_APP_BASE_URL:
            await update.effective_message.reply_text(
                "آدرس HTTPS مینی‌اپ (MINI_APP_URL) در فایل .env تنظیم نشده است.\n"
                "در سرور لینوکس دستور stararz و سپس گزینه 2 یا 10 را اجرا کنید."
            )
            return
        MINI_APP_TOGGLE = True
        persist_mini_app_flag(True)
        await _apply_chat_menu_button(context.bot, update.effective_chat.id)
        await update.effective_message.reply_text(
            f"مینی‌اپ تلگرام فعال شد.\nآدرس: {MINI_APP_BASE_URL}",
            reply_markup=main_reply_keyboard(),
        )
        return

    if arg in ("off", "disable", "0", "خاموش", "غیرفعال"):
        MINI_APP_TOGGLE = False
        persist_mini_app_flag(False)
        await _apply_chat_menu_button(context.bot, update.effective_chat.id)
        await update.effective_message.reply_text(
            "مینی‌اپ تلگرام خاموش شد و دکمه‌های وب‌اپ از منوها حذف شدند.",
            reply_markup=main_reply_keyboard(),
        )
        return

    state = "فعال (ON)" if is_mini_app_active() else "خاموش (OFF)"
    await update.effective_message.reply_text(
        f"وضعیت مینی‌اپ: {state}\n"
        "برای تغییر وضعیت ارسال کنید:\n"
        "/miniapp on\n"
        "/miniapp off"
    )


async def handle_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    if not query:
        return
    try:
        await query.answer("در حال ارسال پوستر...")
    except TelegramError:
        pass
    if query.data and (query.data.startswith("rate:") or query.data.startswith("refresh:")):
        is_force = query.data.startswith("refresh:")
        code = query.data.split(":", 1)[1]
        is_group = bool(update.effective_chat and update.effective_chat.type in ("group", "supergroup"))
        await send_currency_poster(update, context, code, is_group=is_group, force_refresh=is_force)


async def handle_webapp_data(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_message or not update.effective_message.web_app_data:
        return
    try:
        payload = json.loads(update.effective_message.web_app_data.data)
        code = str(payload.get("currency", "USD")).upper()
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
            "ارزهای پرکاربرد": ("popular", "ارزهای پرکاربرد بازار آزاد (نرخ زنده):"),
            "ارزهای منطقه‌ای و همسایه": ("regional", "ارزهای کشورهای همسایه و منطقه:"),
            "ارزهای بین‌المللی": ("world", "ارزهای بین‌المللی:"),
            "طلا و سکه": ("gold", "بازار طلا، سکه و انس جهانی:"),
            "تتر و رمزارزها": ("crypto", "تتر و رمزارزها (قیمت زنده بیت‌پین):"),
        }
        if text in menu_map:
            cat_key, title = menu_map[text]
            await update.effective_message.reply_text(title, reply_markup=category_inline_keyboard(cat_key))
            return

        if text == "تابلو کامل قیمت‌ها":
            summary_codes = ["USD", "EUR", "GBP", "AED", "TRY", "GOLD18", "COIN_EMAMI", "USDT", "BTC", "ETH", "TRX", "TON"]
            lines = [f"<b>تابلو زنده بازار — {BOT_HANDLE}</b>", ""]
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
        .post_shutdown(post_shutdown)
        .build()
    )
    app.add_handler(CommandHandler("start", start_command))
    app.add_handler(CommandHandler("miniapp", miniapp_command))
    app.add_handler(CallbackQueryHandler(handle_callback))
    app.add_handler(MessageHandler(filters.StatusUpdate.WEB_APP_DATA, handle_webapp_data))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_text_messages))
    logger.info("Starting StarArz polling...")
    app.run_polling(allowed_updates=Update.ALL_TYPES, drop_pending_updates=True)


if __name__ == "__main__":
    main()
