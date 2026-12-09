"""
bot.py — ربات تلگرام فوق‌سریع StarArz با ۳۸ ارز، طلا، سکه و رمزارز زنده (بیت‌پین + TGJU)
ویژگی‌ها:
- پردازش موازی کامل (concurrent_updates=32) و connection pool پرسرعت برای پاسخ آنی در گروه‌ها و پی‌وی
- اصلاح کامل ارسال در گروه‌ها و سوپرگروه‌های دارای تاپیک (حذف دکمه web_app غیرمجاز در گروه + ReplyParameters ایمن)
- پیش‌تولید پس‌زمینه پوستر ارزهای پرکاربرد + کش لایه پایه + کش ۳ دقیقه‌ای file_id تلگرام (ارسال تکراری در ~۴۰ms)
- قابلیت روشن و خاموش کردن مینی‌اپ از منوی لینوکس (stararz) و با دستور /miniapp on | off در تلگرام
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import os
import re
import time
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple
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

from market_catalog import (
    CURRENCY_CATEGORIES,
    CURRENCY_KEYWORDS,
    CurrencyPosterData,
    create_initial_market_data,
)
from market_fetcher import sync_live_market_data
from poster_generator import (
    DEFAULT_HEIGHT,
    DEFAULT_WIDTH,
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
GROUP_COOLDOWN_SECONDS = int(os.environ.get("GROUP_COOLDOWN_SECONDS", "5"))
MARKET_REFRESH_INTERVAL = int(os.environ.get("MARKET_REFRESH_INTERVAL", "60"))
POSTER_SIZE = (DEFAULT_WIDTH, DEFAULT_HEIGHT)
PREWARM_CODES = ("USD", "EUR", "GBP", "AED", "TRY", "GOLD18", "COIN_EMAMI", "USDT", "BTC", "TON")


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
STRICT_GROUP_MATCHING = _parse_bool_env("STRICT_GROUP_MATCHING", default=True)
BOT_HANDLE = CUSTOM_HANDLE_OVERRIDE or "@StarArzBot"
BOT_USERNAME = BOT_HANDLE.lstrip("@")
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


MARKET_DATA: Dict[str, CurrencyPosterData] = create_initial_market_data()

_group_last_sent: Dict[tuple[int, str], float] = {}
# کش بایت JPEG و کش file_id تلگرام (پنجره ۳ دقیقه‌ای تا زمانی که قیمت تغییر نکرده = ارسال زیر ۵۰ms!)
_poster_bytes_cache: Dict[tuple[str, int, str, int], tuple[float, bytes]] = {}
_telegram_file_id_cache: Dict[tuple[str, int, str, int], tuple[float, str]] = {}
_bg_refresh_task: Optional[asyncio.Task] = None


_NON_WORD_RE = re.compile(r"[^\w\s]+", flags=re.UNICODE)
_URL_RE = re.compile(r"(https?://|t\.me/|www\.)", flags=re.IGNORECASE)
_ASCII_TICKER_RE = re.compile(r"^[a-z]{3,5}$")

MAX_GROUP_MESSAGE_CHARS = 140
MAX_GROUP_MESSAGE_TOKENS = 18

EXPLICIT_PRICE_INTENT_WORDS: Set[str] = {
    "قیمت", "قیمتش", "قیمتها", "قیمتهای",
    "نرخ", "نرخش", "نرخها",
    "چنده", "چندم", "چقدره", "چقدر", "چندتومن", "چندتومان",
    "تومنه", "تومانه", "فی", "مظنه",
    "پوستر", "بفرست", "بده", "بگو", "بگید", "بگین", "استعلام", "تابلو",
    "price", "rate", "rates", "quote",
}

CHAND_PRICE_FOLLOWERS: Set[str] = {
    "شده", "شد", "تومن", "تومان", "تومنه", "تومانه",
    "رسید", "رسیده", "رفت", "رفته", "است", "هست", "بود", "میارزه", "ارزش",
}

SAFE_QUERY_MODIFIER_WORDS: Set[str] = EXPLICIT_PRICE_INTENT_WORDS | {
    "امروز", "الان", "الآن", "فعلی", "جدید", "تازه", "لحظه", "ای",
    "لطفا", "ممنون", "سلام", "بچه", "ها", "دوستان", "اقا", "داداش", "عزیز",
    "تومان", "تومن", "ریال", "ازاد", "تهران", "صرافی", "ارز", "واحد",
    "چند", "شده", "شد", "هست", "است", "today", "now", "please", "pls",
}

AMBIGUOUS_SINGLE_KEYWORDS: Set[str] = {
    "درهم", "درام", "لاری", "دوج", "افغانی", "انس", "تون", "ین", "دینار", "طلای", "کرون",
    "try", "sol", "ton", "rub", "gel", "cad", "aud", "amd", "sar", "eth", "coin", "gold",
}

GROUP_STANDALONE_RESTRICTED: Set[str] = {
    "تون", "ین", "طلای", "درام", "لاری", "افغانی", "انس", "دوج",
    "try", "sol", "ton", "rub", "gel", "cad", "aud", "amd", "sar", "eth", "coin", "gold",
}

_PERSIAN_DIGIT_TRANS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def normalize_fa(text: str) -> str:
    cleaned = (
        text.lower()
        .translate(_PERSIAN_DIGIT_TRANS)
        .replace("ي", "ی")
        .replace("ك", "ک")
        .replace("ة", "ه")
        .replace("أ", "ا")
        .replace("إ", "ا")
        .replace("آ", "ا")
        .replace("\u200c", " ")
        .replace("_", " ")
    )
    cleaned = _NON_WORD_RE.sub(" ", cleaned)
    return " ".join(cleaned.split())


def _build_sorted_keyword_candidates() -> List[Tuple[int, int, str, str, Tuple[str, ...]]]:
    candidates: List[Tuple[int, int, str, str, Tuple[str, ...]]] = []
    seen: Set[Tuple[str, Tuple[str, ...]]] = set()
    for code, keywords in CURRENCY_KEYWORDS.items():
        all_kws = list(keywords) + [code, MARKET_DATA[code].name_fa]
        for kw in all_kws:
            nkw = normalize_fa(kw)
            kw_tokens = tuple(nkw.split())
            if len(nkw) < 2 or not kw_tokens:
                continue
            dedup = (code, kw_tokens)
            if dedup in seen:
                continue
            seen.add(dedup)
            candidates.append((len(kw_tokens), len(nkw), code, nkw, kw_tokens))
    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return candidates


_KEYWORD_CANDIDATES = _build_sorted_keyword_candidates()


def _find_token_subsequence(tokens: List[str], phrase_tokens: Tuple[str, ...]) -> int:
    plen = len(phrase_tokens)
    tlen = len(tokens)
    if plen == 0 or plen > tlen:
        return -1
    for i in range(tlen - plen + 1):
        if tuple(tokens[i : i + plen]) == phrase_tokens:
            return i
    return -1


def _has_price_inquiry_intent(tokens: List[str], match_start: int, match_len: int, raw_text: str) -> bool:
    for i, tok in enumerate(tokens):
        if match_start <= i < match_start + match_len:
            continue
        if tok in EXPLICIT_PRICE_INTENT_WORDS:
            return True

    for i, tok in enumerate(tokens):
        if tok != "چند":
            continue
        if i >= match_start + match_len:
            return True
        if i + 1 < len(tokens) and tokens[i + 1] in CHAND_PRICE_FOLLOWERS:
            return True

    if ("؟" in raw_text or "?" in raw_text) and len(tokens) <= match_len + 2:
        for i, tok in enumerate(tokens):
            if match_start <= i < match_start + match_len:
                continue
            if tok in ("امروز", "الان", "الآن"):
                return True

    return False


def _is_exact_uppercase_ticker(raw_text: str, norm_kw: str) -> bool:
    if not _ASCII_TICKER_RE.match(norm_kw):
        return False
    stripped = raw_text.strip().strip("?!.,؟، ")
    return stripped == norm_kw.upper()


def detect_currency_code(text: str, is_group: bool = False, strict: Optional[bool] = None) -> Optional[str]:
    """
    تشخیص دقیق و بدون خطای نام ارز بر اساس مرز کامل کلمه (بدون تطبیق زیررشته)
    و تحلیل قصد استعلام قیمت در جملات گروهی تا کلمات مشابه (مثل ممنونتون، اطلاع، انسان، دراماتیک، try) پاسخ اشتباه ندهند.
    """
    if not text or not text.strip():
        return None

    use_strict = STRICT_GROUP_MATCHING if strict is None else strict
    if is_group and use_strict:
        if len(text) > MAX_GROUP_MESSAGE_CHARS:
            return None
        if _URL_RE.search(text):
            return None

    norm = normalize_fa(text)
    if not norm:
        return None

    msg_tokens = norm.split()
    if not msg_tokens:
        return None
    if is_group and use_strict and len(msg_tokens) > MAX_GROUP_MESSAGE_TOKENS:
        return None

    for _tok_cnt, _char_len, code, nkw, kw_tokens in _KEYWORD_CANDIDATES:
        match_start = _find_token_subsequence(msg_tokens, kw_tokens)
        if match_start == -1:
            continue

        kw_len = len(kw_tokens)
        remaining = msg_tokens[:match_start] + msg_tokens[match_start + kw_len :]
        is_ambiguous_single = kw_len == 1 and nkw in AMBIGUOUS_SINGLE_KEYWORDS

        # حالت ۱: پیام دقیقاً خود نام یا نماد ارز است
        if not remaining:
            if (
                is_group
                and use_strict
                and kw_len == 1
                and nkw in GROUP_STANDALONE_RESTRICTED
                and not _is_exact_uppercase_ticker(text, nkw)
            ):
                continue
            return code

        if not use_strict:
            return code

        has_intent = _has_price_inquiry_intent(msg_tokens, match_start, kw_len, text)

        # حالت ۲: کلمه تک‌واژه‌ای دوپهلو داخل جمله -> فقط در صورت وجود قصد صریح قیمت/نرخ
        if is_ambiguous_single:
            if has_intent:
                return code
            continue

        # حالت ۳: ارز مشخص داخل جمله -> نیازمند قصد قیمت یا صرفاً کلمات کوتاه زمانی/محترمانه
        if has_intent:
            return code

        if len(remaining) <= 3 and all(tok in SAFE_QUERY_MODIFIER_WORDS and tok != "چند" for tok in remaining):
            return code

    return None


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
    """
    نکته حیاتی Telegram Bot API:
    دکمه web_app=WebAppInfo(...) فقط در پی‌وی مجاز است و در گروه باعث خطای Button_type_invalid می‌شود!
    در گروه‌ها در صورت فعال بودن مینی‌اپ، از لینک امن تگرام (t.me/<bot>?start=miniapp_<code>) استفاده می‌کنیم.
    """
    copy_payload = f"{data.name_fa}: {format_toman(data.price_toman)} {data.unit_label_fa}"
    rows: List[List[InlineKeyboardButton]] = [
        [
            InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"refresh:{data.code}"),
            InlineKeyboardButton("کپی قیمت", copy_text=CopyTextButton(text=copy_payload)),
        ]
    ]
    if is_mini_app_active() and MINI_APP_BASE_URL:
        if is_group:
            if BOT_USERNAME:
                rows.append(
                    [
                        InlineKeyboardButton(
                            f"باز کردن مینی‌اپ مبدل {data.name_fa}",
                            url=f"https://t.me/{BOT_USERNAME}?start=miniapp_{data.code}",
                        )
                    ]
                )
        else:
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
    # پنجره ۳ دقیقه‌ای: اگر قیمت تغییر نکرده باشد، پوستر و file_id تلگرام بلافاصله مجدد استفاده می‌شوند
    bucket_3min = int(time.time() // 180)
    return (data.code, data.price_toman, BOT_HANDLE, bucket_3min)


def get_cached_poster_jpeg(data: CurrencyPosterData) -> bytes:
    cache_key = _poster_cache_key(data)
    cached = _poster_bytes_cache.get(cache_key)
    now = time.monotonic()
    if cached and (now - cached[0]) < 240.0:
        return cached[1]

    jpeg_bytes = render_currency_poster(
        data,
        base_image_path=resolve_base_poster(data.code),
        size=POSTER_SIZE,
        font_bold_path=BASE_DIR / "fonts" / "Vazirmatn-Bold.ttf",
        font_regular_path=BASE_DIR / "fonts" / "Vazirmatn-Regular.ttf",
        channel_handle=BOT_HANDLE,
        image_format="JPEG",
        logo_path=BASE_DIR / "assets" / "stararz_logo.png",
        show_logo=True,
    )
    if len(_poster_bytes_cache) > 96:
        _poster_bytes_cache.clear()
    _poster_bytes_cache[cache_key] = (now, jpeg_bytes)
    return jpeg_bytes


def _prewarm_top_posters_sync() -> None:
    """پیش‌تولید بایت JPEG ارزهای پرکاربرد در ترد جداگانه تا اولین درخواست کاربر ۰ میلی‌ثانیه معطل شود."""
    for code in PREWARM_CODES:
        item = MARKET_DATA.get(code)
        if item:
            try:
                get_cached_poster_jpeg(item)
            except Exception:
                pass


def _build_safe_reply_kwargs(update: Update, is_group: bool, reply_to_trigger: bool = True) -> dict:
    """پشتیبانی کامل از سوپرگروه‌ها، تاپیک‌ها (Forum Topics) و پیام‌های حذف‌شده بدون خطا."""
    kwargs: dict = {}
    msg = update.effective_message
    if not msg:
        return kwargs
    if is_group and getattr(msg, "is_topic_message", False) and msg.message_thread_id:
        kwargs["message_thread_id"] = msg.message_thread_id
    if is_group and reply_to_trigger:
        kwargs["reply_parameters"] = ReplyParameters(
            message_id=msg.message_id,
            allow_sending_without_reply=True,
        )
    return kwargs


async def send_currency_poster(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    code: str,
    is_group: bool = False,
    force_refresh: bool = False,
    reply_to_trigger: bool = True,
) -> None:
    if force_refresh:
        try:
            await asyncio.wait_for(sync_live_market_data(MARKET_DATA, force=True), timeout=2.8)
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
    reply_kwargs = _build_safe_reply_kwargs(update, is_group=is_group, reply_to_trigger=reply_to_trigger)
    cache_key = _poster_cache_key(data)

    # مسیر فوق‌سریع ۱: ارسال مستقیم file_id کش‌شده تلگرام (صفر بایت آپلود، زیر ۵۰ میلی‌ثانیه!)
    cached_fid = _telegram_file_id_cache.get(cache_key)
    if cached_fid and (time.monotonic() - cached_fid[0]) < 240.0:
        try:
            await context.bot.send_photo(
                chat_id=update.effective_chat.id,
                photo=cached_fid[1],
                caption=caption,
                parse_mode="HTML",
                reply_markup=markup,
                **reply_kwargs,
            )
            return
        except BadRequest as exc:
            logger.warning("Cached send_photo BadRequest in chat %s: %s", update.effective_chat.id, exc)
            _telegram_file_id_cache.pop(cache_key, None)
        except TelegramError:
            _telegram_file_id_cache.pop(cache_key, None)

    # در پی‌وی وضعیت آپلود نشان بده (در گروه‌ها برای کاهش تعداد RPC و سرعت بالاتر ارسال نمی‌شود)
    if not is_group:
        asyncio.create_task(context.bot.send_chat_action(chat_id=update.effective_chat.id, action=ChatAction.UPLOAD_PHOTO))

    try:
        jpeg_bytes = await asyncio.to_thread(get_cached_poster_jpeg, data)
    except Exception as exc:
        logger.exception("Poster rendering failed for %s: %s", code, exc)
        await _send_text_fallback(context, update.effective_chat.id, caption, markup, reply_kwargs)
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
                read_timeout=25.0,
                write_timeout=25.0,
                connect_timeout=12.0,
                **reply_kwargs,
            )
            if sent.photo:
                if len(_telegram_file_id_cache) > 160:
                    _telegram_file_id_cache.clear()
                _telegram_file_id_cache[cache_key] = (time.monotonic(), sent.photo[-1].file_id)
            return
        except TimedOut:
            logger.warning("send_photo timed out on attempt %d for %s in chat %s", attempt + 1, code, update.effective_chat.id)
            await asyncio.sleep(0.5)
        except Forbidden as exc:
            logger.warning("Bot lacks permission to send photo in chat %s: %s", update.effective_chat.id, exc)
            break
        except BadRequest as exc:
            logger.warning("Telegram BadRequest in send_photo (%s, chat=%s): %s", code, update.effective_chat.id, exc)
            # اگر به هر دلیلی دکمه یا ریپلای توسط گروه رد شد، یک بار بدون دکمه/ریپلای تلاش کن
            if "button" in str(exc).lower():
                markup = InlineKeyboardMarkup([[InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"refresh:{data.code}")]])
                continue
            break
        except TelegramError as exc:
            logger.error("Telegram error in send_photo for %s: %s", code, exc)
            break

    await _send_text_fallback(context, update.effective_chat.id, caption, markup, reply_kwargs)


async def _send_text_fallback(
    context: ContextTypes.DEFAULT_TYPE,
    chat_id: int,
    caption: str,
    markup: InlineKeyboardMarkup,
    reply_kwargs: dict,
) -> None:
    try:
        await context.bot.send_message(
            chat_id=chat_id,
            text=caption,
            parse_mode="HTML",
            reply_markup=markup,
            **reply_kwargs,
        )
    except TelegramError as exc:
        logger.warning("Fallback send_message failed in chat %s (%s); retrying plain text.", chat_id, exc)
        try:
            await context.bot.send_message(chat_id=chat_id, text=caption, parse_mode="HTML")
        except TelegramError:
            pass


async def _background_market_loop() -> None:
    """بروزرسانی غیرمسدودکننده نرخ‌ها + پیش‌تولید پوستر ارزهای محبوب در پس‌زمینه."""
    while True:
        try:
            await sync_live_market_data(MARKET_DATA, force=True)
            await asyncio.to_thread(_prewarm_top_posters_sync)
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
    """دریافت آیدی ربات از توکن، پیش‌گرم کردن قالب پوسترها و شروع فوری حلقه پس‌زمینه (بدون معطلی استارت)."""
    global BOT_HANDLE, BOT_USERNAME, BOT_DISPLAY_NAME, _bg_refresh_task
    try:
        me = await app.bot.get_me()
        if me.username:
            BOT_USERNAME = me.username
            if not CUSTOM_HANDLE_OVERRIDE:
                BOT_HANDLE = f"@{me.username}"
        if me.first_name:
            BOT_DISPLAY_NAME = me.first_name
        logger.info(
            "Bot ready: %s (%s) | Size=%dx%d | MiniApp=%s",
            BOT_HANDLE,
            BOT_DISPLAY_NAME,
            POSTER_SIZE[0],
            POSTER_SIZE[1],
            f"ON ({MINI_APP_BASE_URL})" if is_mini_app_active() else "OFF",
        )
    except Exception as exc:
        logger.warning("Could not fetch bot username via get_me(): %s", exc)

    await asyncio.to_thread(
        prewarm_poster_templates,
        BASE_DIR / "assets",
        POSTER_SIZE,
        BASE_DIR / "assets" / "stararz_logo.png",
        BASE_DIR / "fonts" / "Vazirmatn-Bold.ttf",
        BASE_DIR / "fonts" / "Vazirmatn-Regular.ttf",
    )
    logger.info("Poster templates & fonts pre-warmed in RAM.")

    # شروع غیرمسدودکننده آپدیت نرخ‌ها + پیش‌تولید پوسترها تا ربات بلافاصله به پیام‌ها جواب دهد
    _bg_refresh_task = asyncio.create_task(_background_market_loop())


async def post_shutdown(_app: Application) -> None:
    if _bg_refresh_task and not _bg_refresh_task.done():
        _bg_refresh_task.cancel()


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_chat or not update.message:
        return
    is_group = update.effective_chat.type in ("group", "supergroup")
    if not is_group:
        await _apply_chat_menu_button(context.bot, update.effective_chat.id)

    # پشتیبانی از دیپ‌لینک مینی‌اپ از داخل گروه‌ها: /start miniapp_USD
    if not is_group and context.args and context.args[0].startswith("miniapp_"):
        code = context.args[0].split("_", 1)[1].upper()
        if code in MARKET_DATA:
            await send_currency_poster(update, context, code, is_group=False)
            return

    await update.message.reply_text(
        f"سلام! به ربات {BOT_HANDLE} خوش آمدید.\n"
        f"{len(MARKET_DATA)} ارز، طلا، سکه و رمزارز با نرخ زنده بیت‌پین و بازار آزاد همراه با پوستر اختصاصی آماده است.\n"
        "نام هر ارز (مثلاً دلار، یورو، درهم، طلا، تتر، بیت‌کوین یا ترون) را بنویسید یا در گروه‌ها از دستور /arz دلار استفاده کنید:",
        reply_markup=None if is_group else main_reply_keyboard(),
    )


async def arz_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """دستور /arz دلار یا /price usd — حتی اگر Privacy Mode در گروه خاموش نشده باشد همیشه کار می‌کند."""
    if not update.effective_message or not update.effective_chat:
        return
    is_group = update.effective_chat.type in ("group", "supergroup")
    query_text = " ".join(context.args).strip() if context.args else "USD"
    code = detect_currency_code(query_text, is_group=False, strict=False) or "USD"
    await send_currency_poster(update, context, code, is_group=is_group)


async def miniapp_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """دستور /miniapp on | off | status برای روشن و خاموش کردن سریع مینی‌اپ از داخل تلگرام."""
    global MINI_APP_TOGGLE
    if not update.effective_message or not update.effective_chat or not update.effective_user:
        return
    if ADMIN_USER_IDS and update.effective_user.id not in ADMIN_USER_IDS:
        await update.effective_message.reply_text("فقط ادمین ربات می‌تواند وضعیت مینی‌اپ را تغییر دهد.")
        return

    arg = context.args[0].strip().lower() if context.args else "status"
    is_group = update.effective_chat.type in ("group", "supergroup")
    if arg in ("on", "enable", "1", "روشن", "فعال"):
        if not MINI_APP_BASE_URL:
            await update.effective_message.reply_text(
                "آدرس HTTPS مینی‌اپ (MINI_APP_URL) در فایل .env تنظیم نشده است.\n"
                "در سرور لینوکس دستور stararz و سپس گزینه 2، 10 یا 11 (راهنمای aaPanel/cPanel) را اجرا کنید."
            )
            return
        MINI_APP_TOGGLE = True
        persist_mini_app_flag(True)
        if not is_group:
            await _apply_chat_menu_button(context.bot, update.effective_chat.id)
        await update.effective_message.reply_text(
            f"مینی‌اپ تلگرام فعال شد.\nآدرس: {MINI_APP_BASE_URL}",
            reply_markup=None if is_group else main_reply_keyboard(),
        )
        return

    if arg in ("off", "disable", "0", "خاموش", "غیرفعال"):
        MINI_APP_TOGGLE = False
        persist_mini_app_flag(False)
        if not is_group:
            await _apply_chat_menu_button(context.bot, update.effective_chat.id)
        await update.effective_message.reply_text(
            "مینی‌اپ تلگرام خاموش شد و دکمه‌های وب‌اپ از منوها حذف شدند.",
            reply_markup=None if is_group else main_reply_keyboard(),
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
    # پاسخ سریع غیرمسدودکننده به کالبک تا ارسال پوستر بلافاصله شروع شود
    asyncio.create_task(_safe_answer_callback(query))
    if query.data and (query.data.startswith("rate:") or query.data.startswith("refresh:")):
        is_force = query.data.startswith("refresh:")
        code = query.data.split(":", 1)[1]
        is_group = bool(update.effective_chat and update.effective_chat.type in ("group", "supergroup"))
        await send_currency_poster(
            update,
            context,
            code,
            is_group=is_group,
            force_refresh=is_force,
            reply_to_trigger=False,
        )


async def _safe_answer_callback(query) -> None:
    try:
        await query.answer()
    except TelegramError:
        pass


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

    code = detect_currency_code(text, is_group=is_group)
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
    bot_request = HTTPXRequest(
        connection_pool_size=32,
        connect_timeout=12.0,
        read_timeout=25.0,
        write_timeout=25.0,
        media_write_timeout=35.0,
        pool_timeout=10.0,
    )
    updates_request = HTTPXRequest(
        connection_pool_size=4,
        connect_timeout=12.0,
        read_timeout=35.0,
        write_timeout=15.0,
        pool_timeout=10.0,
    )
    app = (
        Application.builder()
        .token(BOT_TOKEN)
        .request(bot_request)
        .get_updates_request(updates_request)
        .concurrent_updates(32)
        .post_init(post_init)
        .post_shutdown(post_shutdown)
        .build()
    )
    app.add_handler(CommandHandler("start", start_command))
    app.add_handler(CommandHandler(["arz", "price", "rate"], arz_command))
    app.add_handler(CommandHandler("miniapp", miniapp_command))
    app.add_handler(CallbackQueryHandler(handle_callback))
    app.add_handler(MessageHandler(filters.StatusUpdate.WEB_APP_DATA, handle_webapp_data))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_text_messages))
    logger.info("Starting StarArz polling (concurrent_updates=32)...")
    app.run_polling(allowed_updates=Update.ALL_TYPES, drop_pending_updates=True)


if __name__ == "__main__":
    main()
