"""
market_fetcher.py — دریافت قیمت لحظه‌ای و واقعی از API رسمی بیت‌پین (رمزارز و تتر) + TGJU (ارز، طلا و سکه)
با مکانیزم هوشمند Fallback روی PAXG و open.er-api.com برای سرورهای خارج از ایران.
مستندات بیت‌پین: https://docs.bitpin.ir/v1/docs/market-data/currencies
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from typing import Dict, List, Optional, Tuple

import httpx

from poster_generator import CurrencyPosterData

logger = logging.getLogger("stararz.market")

BITPIN_TICKERS_URL = "https://api.bitpin.ir/api/v1/mkt/tickers/"
BITPIN_MARKETS_URL = "https://api.bitpin.ir/v1/mkt/markets/"
TGJU_PRIMARY_URL = "https://call.tgju.org/ajax.json"
TGJU_FALLBACK_URL = "https://call1.tgju.org/ajax.json"
OPEN_FX_URL = "https://open.er-api.com/v6/latest/USD"

# نگاشت رمزارزهای بیت‌پین به کد داخلی ربات (قیمت‌های *_IRT بیت‌پین مستقیماً به تومان هستند)
BITPIN_SYMBOL_MAP: Dict[str, List[str]] = {
    "USDT": ["USDT_IRT"],
    "BTC": ["BTC_IRT"],
    "ETH": ["ETH_IRT"],
    "TON": ["TON_IRT", "GRAM_IRT"],
    "SOL": ["SOL_IRT"],
    "TRX": ["TRX_IRT"],
    "DOGE": ["DOGE_IRT"],
    "BNB": ["BNB_IRT"],
    "XRP": ["XRP_IRT"],
    "PAXG": ["PAXG_IRT"],
}

# نگاشت کلیدهای TGJU و ضریب تبدیل به واحد نمایش (پیش‌فرض 0.1 = تبدیل ریال به تومان)
TGJU_FIELD_MAP: Dict[str, Tuple[str, float]] = {
    "USD": ("price_dollar_rl", 0.1),
    "EUR": ("price_eur", 0.1),
    "GBP": ("price_gbp", 0.1),
    "AED": ("price_aed", 0.1),
    "TRY": ("price_try", 0.1),
    "CAD": ("price_cad", 0.1),
    "CHF": ("price_chf", 0.1),
    "CNY": ("price_cny", 0.1),
    "AUD": ("price_aud", 0.1),
    # TGJU قیمت ۱۰۰ ین را به ریال اعلام می‌کند -> تقسیم بر ۱۰۰۰ = ۱ ین به تومان
    "JPY": ("price_jpy", 0.001),
    "SAR": ("price_sar", 0.1),
    "QAR": ("price_qar", 0.1),
    "KWD": ("price_kwd", 0.1),
    # TGJU قیمت ۱ دینار را به ریال اعلام می‌کند -> ضرب در ۱۰ = ۱۰۰ دینار به تومان
    "IQD": ("price_iqd", 10.0),
    "OMR": ("price_omr", 0.1),
    "RUB": ("price_rub", 0.1),
    "SEK": ("price_sek", 0.1),
    "INR": ("price_inr", 0.1),
    "AFN": ("price_afn", 0.1),
    # TGJU قیمت ۱ درام را به ریال اعلام می‌کند -> ضرب در ۱۰ = ۱۰۰ درام به تومان
    "AMD": ("price_amd", 10.0),
    "GEL": ("price_gel", 0.1),
    "AZN": ("price_azn", 0.1),
    "GOLD18": ("geram18", 0.1),
    "GOLD24": ("geram24", 0.1),
    "COIN_EMAMI": ("sekee", 0.1),
    "COIN_HALF": ("nim", 0.1),
    "COIN_QUARTER": ("rob", 0.1),
    # انس جهانی طلا مستقیماً به دلار آمریکا است
    "XAU_OZ": ("ons", 1.0),
}

_last_sync_monotonic: float = 0.0
_sync_lock = asyncio.Lock()
_last_sources: Dict[str, bool] = {"bitpin": False, "tgju": False, "fx": False}


def _parse_num(value: object) -> Optional[float]:
    if isinstance(value, (int, float)):
        return float(value)
    if not isinstance(value, str):
        return None
    cleaned = re.sub(r"[^\d.\-]", "", value.replace(",", ""))
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _compute_spread(price: int, ratio: float = 0.004) -> int:
    if price >= 1_000_000:
        return max(1000, int(round((price * ratio) / 1000.0) * 1000))
    if price >= 50_000:
        return max(100, int(round((price * ratio) / 50.0) * 50))
    if price >= 1_000:
        return max(10, int(round((price * ratio) / 10.0) * 10))
    return max(1, int(round(price * ratio)))


def _apply_bitpin_payload(
    market_data: Dict[str, CurrencyPosterData], payload: object
) -> Tuple[int, Optional[int], Optional[int], Optional[float]]:
    items = payload if isinstance(payload, list) else (payload.get("results", []) if isinstance(payload, dict) else [])
    ticker_map: Dict[str, dict] = {}
    for entry in items:
        if not isinstance(entry, dict):
            continue
        sym = str(entry.get("symbol") or entry.get("code") or "").upper()
        if sym:
            ticker_map[sym] = entry

    def extract_quote(entry: Optional[dict]) -> Optional[Tuple[int, int, int, float]]:
        if not entry:
            return None
        p_info = entry.get("price_info") if isinstance(entry.get("price_info"), dict) else {}
        price = _parse_num(entry.get("price")) or _parse_num(p_info.get("price"))
        if not price or price <= 0:
            return None
        low = _parse_num(entry.get("low")) or _parse_num(entry.get("min")) or _parse_num(p_info.get("min")) or price
        high = _parse_num(entry.get("high")) or _parse_num(entry.get("max")) or _parse_num(p_info.get("max")) or price
        chg = (
            _parse_num(entry.get("daily_change_price"))
            if entry.get("daily_change_price") is not None
            else (_parse_num(entry.get("change")) if entry.get("change") is not None else _parse_num(p_info.get("change")))
        )
        p_int = max(1, int(round(price)))
        return (
            p_int,
            max(1, int(round(min(low, price)))),
            max(p_int, int(round(max(high, price)))),
            round(chg or 0.0, 2),
        )

    updated = 0
    for code, candidates in BITPIN_SYMBOL_MAP.items():
        if code not in market_data:
            continue
        for sym in candidates:
            q = extract_quote(ticker_map.get(sym))
            if not q:
                continue
            price, low, high, chg = q
            spread = _compute_spread(price, 0.0025)
            item = market_data[code]
            item.price_toman = price
            item.buy_toman = max(1, price - spread)
            item.sell_toman = price + spread
            item.low_24h = low
            item.high_24h = high
            item.change_percent = chg
            updated += 1
            break

    usdt_q = extract_quote(ticker_map.get("USDT_IRT"))
    paxg_q = extract_quote(ticker_map.get("PAXG_IRT"))
    paxg_usdt_entry = ticker_map.get("PAXG_USDT")
    paxg_usdt = None
    if isinstance(paxg_usdt_entry, dict):
        p_info = paxg_usdt_entry.get("price_info") if isinstance(paxg_usdt_entry.get("price_info"), dict) else {}
        paxg_usdt = _parse_num(paxg_usdt_entry.get("price")) or _parse_num(p_info.get("price"))

    return (updated, usdt_q[0] if usdt_q else None, paxg_q[0] if paxg_q else None, paxg_usdt)


def _apply_tgju_payload(market_data: Dict[str, CurrencyPosterData], payload: object) -> int:
    if not isinstance(payload, dict) or not isinstance(payload.get("current"), dict):
        return 0
    current: Dict[str, dict] = payload["current"]
    updated = 0
    for code, (key, factor) in TGJU_FIELD_MAP.items():
        if code not in market_data:
            continue
        entry = current.get(key)
        if not isinstance(entry, dict):
            continue
        raw_p = _parse_num(entry.get("p"))
        if not raw_p or raw_p <= 0:
            continue
        price = max(1, int(round(raw_p * factor)))
        raw_h = _parse_num(entry.get("h"))
        raw_l = _parse_num(entry.get("l"))
        high = max(price, int(round(raw_h * factor))) if (raw_h and raw_h > 0) else price
        low = min(price, max(1, int(round(raw_l * factor)))) if (raw_l and raw_l > 0) else price
        dp = abs(_parse_num(entry.get("dp")) or 0.0)
        dt = str(entry.get("dt") or "").lower()
        chg = round(-dp if dt == "low" else dp, 2)
        spread = _compute_spread(price, 0.001 if code == "XAU_OZ" else 0.004)

        item = market_data[code]
        item.price_toman = price
        item.buy_toman = max(1, price - spread)
        item.sell_toman = price + spread
        item.high_24h = high
        item.low_24h = low
        item.change_percent = chg
        updated += 1
    return updated


async def _fetch_json(client: httpx.AsyncClient, url: str) -> Optional[object]:
    try:
        resp = await client.get(url)
        if resp.status_code == 200:
            return resp.json()
    except Exception as exc:
        logger.debug("Fetch failed for %s: %s", url, exc)
    return None


async def sync_live_market_data(
    market_data: Dict[str, CurrencyPosterData],
    force: bool = False,
    ttl_seconds: float = 60.0,
) -> Dict[str, bool]:
    """همگام‌سازی لحظه‌ای نرخ‌ها از بیت‌پین و TGJU با کش ۶۰ ثانیه‌ای."""
    global _last_sync_monotonic, _last_sources
    now = time.monotonic()
    if not force and _last_sync_monotonic > 0 and (now - _last_sync_monotonic) < ttl_seconds:
        return dict(_last_sources)

    async with _sync_lock:
        now = time.monotonic()
        if not force and _last_sync_monotonic > 0 and (now - _last_sync_monotonic) < ttl_seconds:
            return dict(_last_sources)

        headers = {"Accept": "application/json", "User-Agent": "StarArz/2.0"}
        async with httpx.AsyncClient(timeout=8.0, headers=headers, follow_redirects=True) as client:
            bp_raw, tg_raw = await asyncio.gather(
                _fetch_json(client, BITPIN_TICKERS_URL),
                _fetch_json(client, TGJU_PRIMARY_URL),
            )
            if bp_raw is None:
                bp_raw = await _fetch_json(client, BITPIN_MARKETS_URL)
            if tg_raw is None:
                tg_raw = await _fetch_json(client, TGJU_FALLBACK_URL)

            bp_count, usdt_irt, paxg_irt, paxg_usdt = _apply_bitpin_payload(market_data, bp_raw)
            tg_count = _apply_tgju_payload(market_data, tg_raw)
            fx_ok = False

            # اگر TGJU روی سرور مسدود یا قطع بود، ارزها و طلا را زنده از بیت‌پین (USDT_IRT + PAXG_IRT) و FX محاسبه کن
            if tg_count == 0:
                usd_base = int(round(usdt_irt * 0.985)) if usdt_irt else market_data["USD"].price_toman
                if usdt_irt and "USD" in market_data:
                    sp = _compute_spread(usd_base, 0.004)
                    u = market_data["USD"]
                    u.price_toman = usd_base
                    u.buy_toman = max(1, usd_base - sp)
                    u.sell_toman = usd_base + sp
                    u.high_24h = usd_base + sp * 2
                    u.low_24h = max(1, usd_base - sp * 2)

                if paxg_irt:
                    g24 = max(1, int(round(paxg_irt / 31.1034768)))
                    g18 = max(1, int(round(g24 * 0.75)))
                    for gcode, gval in (("GOLD24", g24), ("GOLD18", g18)):
                        if gcode in market_data:
                            sp = _compute_spread(gval, 0.004)
                            g = market_data[gcode]
                            g.price_toman = gval
                            g.buy_toman = max(1, gval - sp)
                            g.sell_toman = gval + sp
                            g.high_24h = gval + sp * 2
                            g.low_24h = max(1, gval - sp * 2)

                if paxg_usdt and "XAU_OZ" in market_data:
                    oz = max(1, int(round(paxg_usdt)))
                    x = market_data["XAU_OZ"]
                    x.price_toman = oz
                    x.buy_toman = oz - 3
                    x.sell_toman = oz + 3

                fx_payload = await _fetch_json(client, OPEN_FX_URL)
                rates = fx_payload.get("rates") if isinstance(fx_payload, dict) else None
                if isinstance(rates, dict):
                    fx_ok = True
                    skip = set(BITPIN_SYMBOL_MAP.keys()) | {
                        "USD", "GOLD18", "GOLD24", "COIN_EMAMI", "COIN_HALF", "COIN_QUARTER", "XAU_OZ"
                    }
                    for code, item in market_data.items():
                        if code in skip:
                            continue
                        per_usd = rates.get(code)
                        if isinstance(per_usd, (int, float)) and per_usd > 0:
                            mult = 100 if code in ("IQD", "AMD") else 1
                            derived = max(10, int(round((usd_base / per_usd) * mult)))
                            sp = _compute_spread(derived, 0.005)
                            item.price_toman = derived
                            item.buy_toman = max(1, derived - sp)
                            item.sell_toman = derived + sp
                            item.high_24h = derived + sp * 2
                            item.low_24h = max(1, derived - sp * 2)

            _last_sources = {"bitpin": bp_count > 0, "tgju": tg_count > 0, "fx": fx_ok}
            _last_sync_monotonic = time.monotonic()
            logger.info(
                "Market synced | Bitpin=%d | TGJU=%d | FX_fallback=%s | USD=%s | USDT=%s",
                bp_count,
                tg_count,
                fx_ok,
                market_data["USD"].price_toman if "USD" in market_data else "-",
                market_data["USDT"].price_toman if "USDT" in market_data else "-",
            )
            return dict(_last_sources)
