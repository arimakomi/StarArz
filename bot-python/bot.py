"""
bot.py — ربات تلگرام کامل قیمت ارز با پوستر اختصاصی، فعال در گروه‌ها و قابلیت‌های جدید تلگرام
شامل WebAppInfo (Mini App)، CopyTextButton، MenuButtonWebApp و پاسخگویی خودکار گروه.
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
GROUP_COOLDOWN_SECONDS = 10
CHANNEL_HANDLE = "@ArzNegarBot"

CURRENCY_KEYWORDS: Dict[str, list[str]] = {
    "USD": ["دلار", "دلار امریکا", "دلار آمریکا", "usd", "dollar"],
    "EUR": ["یورو", "يورو", "eur", "euro"],
    "GBP": ["پوند", "پوند انگلیس", "gbp", "pound"],
    "AED": ["درهم", "درهم امارات", "aed", "dirham"],
    "TRY": ["لیر", "لير", "لیر ترکیه", "try", "lira"],
    "GOLD18": ["طلا", "طلا ۱۸", "طلای ۱۸ عیار", "gold"],
    "COIN_EMAMI": ["سکه", "سکه امامی", "امامی", "coin"],
    "USDT": ["تتر", "دلار دیجیتال", "usdt", "tether"],
}

_group_last_sent: Dict[tuple[int, str], float] = {}

MARKET_DATA: Dict[str, CurrencyPosterData] = {
    "USD": CurrencyPosterData("USD", "دلار آمریکا", "US Dollar", 82450, 82100, 82650, 1.24, 82800, 81350, accent_hex="#34D399"),
    "EUR": CurrencyPosterData("EUR", "یورو اروپا", "Euro", 89320, 88900, 89600, 0.86, 89750, 88400, accent_hex="#38BDF8"),
    "GBP": CurrencyPosterData("GBP", "پوند انگلیس", "British Pound", 104650, 104100, 105050, -0.42, 105300, 104200, accent_hex="#38BDF8"),
    "AED": CurrencyPosterData("AED", "درهم امارات", "UAE Dirham", 22480, 22350, 22580, 1.08, 22610, 22190, accent_hex="#34D399"),
    "TRY": CurrencyPosterData("TRY", "لیر ترکیه", "Turkish Lira", 2380, 2340, 2420, -0.15, 2410, 2350, accent_hex="#38BDF8"),
    "GOLD18": CurrencyPosterData("GOLD18", "طلای ۱۸ عیار", "18K Gold", 5842000, 5810000, 5865000, 1.92, 5870000, 5720000, unit_label_fa="تومان / گرم", accent_hex="#F59E0B"),
    "COIN_EMAMI": CurrencyPosterData("COIN_EMAMI", "سکه امامی", "Emami Coin", 66950000, 66400000, 67300000, 2.15, 67400000, 65500000, accent_hex="#F59E0B"),
    "USDT": CurrencyPosterData("USDT", "تتر (دلار دیجیتال)", "Tether USDT", 82980, 82750, 83150, 1.38, 83300, 81700, accent_hex="#2DD4BF"),
}


def normalize_fa(text: str) -> str:
    return text.lower().replace("ي", "ی").replace("ك", "ک").replace("\u200c", " ").strip()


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
    return ReplyKeyboardMarkup(
        [
            [KeyboardButton("دلار آمریکا"), KeyboardButton("یورو اروپا")],
            [KeyboardButton("درهم امارات"), KeyboardButton("طلای ۱۸ عیار")],
            [KeyboardButton(text="اجرای مینی‌اپ نرخ‌سنج و مبدل ارز", web_app=WebAppInfo(url=MINI_APP_URL))],
        ],
        resize_keyboard=True,
    )


def currency_inline_keyboard(data: CurrencyPosterData, is_group: bool = False) -> InlineKeyboardMarkup:
    copy_payload = f"{data.name_fa}: {format_toman(data.price_toman)} {data.unit_label_fa}"
    rows = [
        [
            InlineKeyboardButton("بروزرسانی لحظه‌ای", callback_data=f"rate:{data.code}"),
            InlineKeyboardButton("کپی قیمت", copy_text=CopyTextButton(text=copy_payload)),
        ],
        [
            InlineKeyboardButton(
                f"باز کردن مینی‌اپ مبدل {data.name_fa}",
                web_app=WebAppInfo(url=f"{MINI_APP_URL}&currency={data.code}"),
            )
        ],
    ]
    if not is_group:
        rows.append([InlineKeyboardButton("ارسال نرخ در گروه", switch_inline_query=data.name_fa)])
    return InlineKeyboardMarkup(rows)


async def send_currency_poster(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    code: str,
    is_group: bool = False,
) -> None:
    data = MARKET_DATA.get(code)
    if not data or not update.effective_message or not update.effective_chat:
        return

    png_bytes = await asyncio.to_thread(render_currency_poster, data)
    caption = (
        f"<b>{data.name_fa} ({data.code})</b>\n"
        f"قیمت لحظه‌ای: <b>{format_toman(data.price_toman)} {data.unit_label_fa}</b>\n"
        f"خرید: {format_toman(data.buy_toman)} | فروش: {format_toman(data.sell_toman)}\n"
        f"{CHANNEL_HANDLE}"
    )
    photo_file = io.BytesIO(png_bytes)
    photo_file.name = f"{code.lower()}_poster.png"

    await context.bot.send_photo(
        chat_id=update.effective_chat.id,
        photo=photo_file,
        caption=caption,
        parse_mode="HTML",
        reply_markup=currency_inline_keyboard(data, is_group=is_group),
        reply_to_message_id=update.effective_message.message_id if is_group else None,
    )


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not update.effective_chat or not update.message:
        return
    await context.bot.set_chat_menu_button(
        chat_id=update.effective_chat.id,
        menu_button=MenuButtonWebApp(text="نرخ‌سنج زنده", web_app=WebAppInfo(url=MINI_APP_URL)),
    )
    await update.message.reply_text(
        f"به ربات {CHANNEL_HANDLE} خوش آمدید.\nارز مورد نظر را انتخاب کنید یا مینی‌اپ تعاملی را اجرا نمایید:",
        reply_markup=main_reply_keyboard(),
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
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
