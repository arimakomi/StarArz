"""
market_catalog.py — کاتالوگ مستقل ۳۸ ارز، طلا، سکه و رمزارز StarArz (بدون وابستگی به Pillow یا توکن تلگرام)
این ماژول هم توسط bot.py و هم توسط miniapp_server.py (در aaPanel / cPanel) استفاده می‌شود.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List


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


def create_initial_market_data() -> Dict[str, CurrencyPosterData]:
    """ایجاد دیکشنری اولیه ۳۸ ارز، واحد پول جهانی، طلا، سکه و رمزارز."""
    return {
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
    "USD": ["دلار", "دلار امریکا", "دلار آمریکا", "دلار ازاد", "دلار آزاد", "اسکناس دلار", "usd", "dollar"],
    "EUR": ["یورو", "يورو", "یورو اروپا", "eur", "euro"],
    "GBP": ["پوند", "پوند انگلیس", "پوند بریتانیا", "gbp", "pound"],
    "AED": ["درهم", "درهم امارات", "درهم دبی", "aed", "dirham"],
    "TRY": ["لیر", "لير", "لیر ترکیه", "try", "lira"],
    "CAD": ["دلار کانادا", "دلار كانادا", "cad"],
    "CHF": ["فرانک", "فرانک سوئیس", "فرانک سوییس", "chf"],
    "CNY": ["یوان", "يوان", "یوان چین", "cny", "rmb"],
    "AUD": ["دلار استرالیا", "دلار استراليا", "aud"],
    "JPY": ["ین ژاپن", "ین", "jpy", "yen"],
    "SAR": ["ریال عربستان", "ریال سعودی", "sar"],
    "QAR": ["ریال قطر", "qar"],
    "KWD": ["دینار کویت", "kwd"],
    "IQD": ["دینار عراق", "دینار عراقی", "دینار", "iqd"],
    "OMR": ["ریال عمان", "omr"],
    "RUB": ["روبل", "روبل روسیه", "rub"],
    "SEK": ["کرون", "کرون سوئد", "کرون سوید", "sek"],
    "INR": ["روپیه", "روپیه هند", "inr"],
    "AFN": ["افغانی", "افغانی افغانستان", "پول افغانستان", "afn"],
    "AMD": ["درام ارمنستان", "درام", "amd"],
    "GEL": ["لاری گرجستان", "لاری", "gel"],
    "AZN": ["منات", "منات آذربایجان", "azn"],
    "GOLD18": ["طلا", "طلای", "طلا ۱۸", "طلا 18", "طلای ۱۸", "طلای 18", "طلای ۱۸ عیار", "طلا ۱۸ عیار", "گرم طلا", "gold"],
    "GOLD24": ["طلا ۲۴", "طلا 24", "طلای ۲۴", "طلای 24", "طلای ۲۴ عیار", "طلا ۲۴ عیار", "gold24"],
    "COIN_EMAMI": ["سکه", "سکه امامی", "سکه تمام", "سکه بهار آزادی", "coin"],
    "COIN_HALF": ["نیم سکه", "نیم‌سکه", "نیم سکه بهار آزادی"],
    "COIN_QUARTER": ["ربع سکه", "ربع‌سکه", "ربع سکه بهار آزادی"],
    "XAU_OZ": ["انس طلا", "انس جهانی", "انس جهانی طلا", "اونس", "اونس طلا", "انس", "xau"],
    "USDT": ["تتر", "دلار دیجیتال", "usdt", "tether"],
    "BTC": ["بیت کوین", "بیت‌کوین", "بیتکوین", "btc", "bitcoin"],
    "ETH": ["اتریوم", "اتريوم", "eth", "ethereum"],
    "TON": ["تون کوین", "تون‌کوین", "تونکوین", "ارز تون", "تون", "ton", "toncoin"],
    "SOL": ["سولانا", "sol", "solana"],
    "TRX": ["ترون", "trx", "tron"],
    "DOGE": ["دوج کوین", "دوج‌کوین", "دوجکوین", "دوج", "doge", "dogecoin"],
    "BNB": ["بایننس", "بایننس کوین", "بایننس‌کوین", "بی ان بی", "bnb"],
    "XRP": ["ریپل", "ایکس ار پی", "xrp", "ripple"],
    "PAXG": ["پکس گلد", "پکس‌گلد", "طلای دیجیتال", "paxg"],
}

