import { CurrencyRate } from './currencyData';

export interface BitpinTickerItem {
  symbol?: string;
  code?: string;
  price?: string | number;
  daily_change_price?: string | number;
  change?: string | number;
  low?: string | number;
  high?: string | number;
  min?: string | number;
  max?: string | number;
  price_info?: {
    price?: string | number;
    change?: string | number;
    min?: string | number;
    max?: string | number;
  };
}

export interface TgjuEntry {
  p?: string | number;
  h?: string | number;
  l?: string | number;
  dp?: string | number;
  dt?: string;
}

export interface MarketSyncStatus {
  bitpin: boolean;
  tgju: boolean;
  fx: boolean;
}

const BITPIN_SYMBOL_MAP: Record<string, string[]> = {
  USDT: ['USDT_IRT'],
  BTC: ['BTC_IRT'],
  ETH: ['ETH_IRT'],
  TON: ['TON_IRT', 'GRAM_IRT'],
  SOL: ['SOL_IRT'],
  TRX: ['TRX_IRT'],
  DOGE: ['DOGE_IRT'],
  BNB: ['BNB_IRT'],
  XRP: ['XRP_IRT'],
  PAXG: ['PAXG_IRT'],
};

interface TgjuFieldRule {
  key: string;
  /** Factor applied to TGJU raw number to obtain display unit (default 0.1 = Rial -> Toman) */
  factor: number;
}

const TGJU_FIELD_MAP: Record<string, TgjuFieldRule> = {
  USD: { key: 'price_dollar_rl', factor: 0.1 },
  EUR: { key: 'price_eur', factor: 0.1 },
  GBP: { key: 'price_gbp', factor: 0.1 },
  AED: { key: 'price_aed', factor: 0.1 },
  TRY: { key: 'price_try', factor: 0.1 },
  CAD: { key: 'price_cad', factor: 0.1 },
  CHF: { key: 'price_chf', factor: 0.1 },
  CNY: { key: 'price_cny', factor: 0.1 },
  AUD: { key: 'price_aud', factor: 0.1 },
  // TGJU quotes 100 Japanese Yen in Rial -> divide by 1000 for 1 Yen in Toman
  JPY: { key: 'price_jpy', factor: 0.001 },
  SAR: { key: 'price_sar', factor: 0.1 },
  QAR: { key: 'price_qar', factor: 0.1 },
  KWD: { key: 'price_kwd', factor: 0.1 },
  // TGJU quotes 1 Iraqi Dinar in Rial -> multiply by 10 for 100 Dinars in Toman
  IQD: { key: 'price_iqd', factor: 10 },
  OMR: { key: 'price_omr', factor: 0.1 },
  RUB: { key: 'price_rub', factor: 0.1 },
  SEK: { key: 'price_sek', factor: 0.1 },
  INR: { key: 'price_inr', factor: 0.1 },
  AFN: { key: 'price_afn', factor: 0.1 },
  // TGJU quotes 1 Armenian Dram in Rial -> multiply by 10 for 100 Drams in Toman
  AMD: { key: 'price_amd', factor: 10 },
  GEL: { key: 'price_gel', factor: 0.1 },
  AZN: { key: 'price_azn', factor: 0.1 },
  GOLD18: { key: 'geram18', factor: 0.1 },
  GOLD24: { key: 'geram24', factor: 0.1 },
  COIN_EMAMI: { key: 'sekee', factor: 0.1 },
  COIN_HALF: { key: 'nim', factor: 0.1 },
  COIN_QUARTER: { key: 'rob', factor: 0.1 },
  // World gold ounce is already in USD
  XAU_OZ: { key: 'ons', factor: 1 },
};

export function parseNumericString(val: string | number | undefined | null): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/,/g, '').replace(/[^\d.-]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function normalizeBitpinPayload(payload: unknown): Map<string, BitpinTickerItem> {
  const result = new Map<string, BitpinTickerItem>();
  const list: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { results?: unknown[] }).results)
      ? (payload as { results: unknown[] }).results
      : [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as BitpinTickerItem;
    const sym = String(item.symbol || item.code || '').toUpperCase();
    if (sym) {
      result.set(sym, item);
    }
  }
  return result;
}

function extractBitpinQuote(item: BitpinTickerItem): {
  price: number;
  low: number;
  high: number;
  change: number;
} | null {
  const price =
    parseNumericString(item.price) ?? parseNumericString(item.price_info?.price);
  if (price === null || price <= 0) return null;

  const low =
    parseNumericString(item.low) ??
    parseNumericString(item.min) ??
    parseNumericString(item.price_info?.min) ??
    price;
  const high =
    parseNumericString(item.high) ??
    parseNumericString(item.max) ??
    parseNumericString(item.price_info?.max) ??
    price;
  const change =
    parseNumericString(item.daily_change_price) ??
    parseNumericString(item.change) ??
    parseNumericString(item.price_info?.change) ??
    0;

  return {
    price: Math.round(price),
    low: Math.round(Math.min(low, price)),
    high: Math.round(Math.max(high, price)),
    change: Number(change.toFixed(2)),
  };
}

function computeSpread(price: number, ratio = 0.004): number {
  if (price >= 1_000_000) return Math.max(1000, Math.round((price * ratio) / 1000) * 1000);
  if (price >= 50_000) return Math.max(100, Math.round((price * ratio) / 50) * 50);
  if (price >= 1_000) return Math.max(10, Math.round((price * ratio) / 10) * 10);
  return Math.max(1, Math.round(price * ratio));
}

export function applyBitpinRates(
  rates: CurrencyRate[],
  bitpinPayload: unknown,
  updatedAt: string,
): {
  rates: CurrencyRate[];
  updatedCount: number;
  usdtIrt: number | null;
  paxgIrt: number | null;
  paxgUsdt: number | null;
} {
  const tickerMap = normalizeBitpinPayload(bitpinPayload);
  let updatedCount = 0;

  const usdtQuote = tickerMap.get('USDT_IRT') ? extractBitpinQuote(tickerMap.get('USDT_IRT')!) : null;
  const paxgIrtQuote = tickerMap.get('PAXG_IRT') ? extractBitpinQuote(tickerMap.get('PAXG_IRT')!) : null;
  const paxgUsdtRaw = tickerMap.get('PAXG_USDT');
  const paxgUsdt = paxgUsdtRaw
    ? parseNumericString(paxgUsdtRaw.price) ?? parseNumericString(paxgUsdtRaw.price_info?.price)
    : null;

  const nextRates = rates.map((item) => {
    const candidateSymbols = BITPIN_SYMBOL_MAP[item.code];
    if (!candidateSymbols) return item;

    for (const sym of candidateSymbols) {
      const raw = tickerMap.get(sym);
      if (!raw) continue;
      const q = extractBitpinQuote(raw);
      if (!q) continue;

      const spread = computeSpread(q.price, 0.0025);
      updatedCount += 1;
      return {
        ...item,
        priceToman: q.price,
        buyToman: Math.max(1, q.price - spread),
        sellToman: q.price + spread,
        low24h: q.low,
        high24h: q.high,
        changePercent: q.change,
        updatedAt,
      };
    }
    return item;
  });

  return {
    rates: nextRates,
    updatedCount,
    usdtIrt: usdtQuote?.price ?? null,
    paxgIrt: paxgIrtQuote?.price ?? null,
    paxgUsdt,
  };
}

export function applyTgjuRates(
  rates: CurrencyRate[],
  tgjuPayload: unknown,
  updatedAt: string,
): { rates: CurrencyRate[]; updatedCount: number; usdToman: number | null } {
  const current =
    tgjuPayload &&
    typeof tgjuPayload === 'object' &&
    (tgjuPayload as { current?: Record<string, TgjuEntry> }).current
      ? (tgjuPayload as { current: Record<string, TgjuEntry> }).current
      : null;

  if (!current) {
    return { rates, updatedCount: 0, usdToman: null };
  }

  let updatedCount = 0;
  let usdToman: number | null = null;

  const nextRates = rates.map((item) => {
    const rule = TGJU_FIELD_MAP[item.code];
    if (!rule) return item;
    const entry = current[rule.key];
    if (!entry) return item;

    const rawPrice = parseNumericString(entry.p);
    if (rawPrice === null || rawPrice <= 0) return item;

    const price = Math.max(1, Math.round(rawPrice * rule.factor));
    const rawHigh = parseNumericString(entry.h);
    const rawLow = parseNumericString(entry.l);
    const high = rawHigh && rawHigh > 0 ? Math.max(price, Math.round(rawHigh * rule.factor)) : price;
    const low = rawLow && rawLow > 0 ? Math.min(price, Math.max(1, Math.round(rawLow * rule.factor))) : price;

    const rawDp = parseNumericString(entry.dp) ?? 0;
    const dt = String(entry.dt || '').toLowerCase();
    const changePercent = Number((dt === 'low' ? -Math.abs(rawDp) : Math.abs(rawDp)).toFixed(2));
    const spread = computeSpread(price, item.code === 'XAU_OZ' ? 0.001 : 0.004);

    if (item.code === 'USD') {
      usdToman = price;
    }
    updatedCount += 1;
    return {
      ...item,
      priceToman: price,
      buyToman: Math.max(1, price - spread),
      sellToman: price + spread,
      high24h: high,
      low24h: low,
      changePercent,
      updatedAt,
    };
  });

  return { rates: nextRates, updatedCount, usdToman };
}

/**
 * Fallback derivation when TGJU is unreachable (e.g., restricted VPS):
 * - Anchors all fiat rates via open.er-api.com against live Bitpin USDT_IRT
 * - Derives 24K/18K gold & world ounce from Bitpin's live PAXG_IRT / PAXG_USDT
 */
export function applyFallbackDerivedRates(
  rates: CurrencyRate[],
  options: {
    fxRatesPerUsd?: Record<string, number> | null;
    anchorUsdToman?: number | null;
    paxgIrt?: number | null;
    paxgUsdt?: number | null;
    tgjuAvailable: boolean;
    updatedAt: string;
  },
): CurrencyRate[] {
  const { fxRatesPerUsd, anchorUsdToman, paxgIrt, paxgUsdt, tgjuAvailable, updatedAt } = options;
  if (tgjuAvailable) return rates;

  const usdBase = anchorUsdToman && anchorUsdToman > 0 ? Math.round(anchorUsdToman * 0.985) : null;
  const gold24PerGram = paxgIrt && paxgIrt > 0 ? Math.round(paxgIrt / 31.1034768) : null;
  const gold18PerGram = gold24PerGram ? Math.round(gold24PerGram * 0.75) : null;

  return rates.map((item) => {
    if (item.code === 'USD' && usdBase) {
      const spread = computeSpread(usdBase, 0.004);
      return {
        ...item,
        priceToman: usdBase,
        buyToman: Math.max(1, usdBase - spread),
        sellToman: usdBase + spread,
        high24h: usdBase + spread * 2,
        low24h: Math.max(1, usdBase - spread * 2),
        updatedAt,
      };
    }
    if (item.code === 'GOLD24' && gold24PerGram) {
      const spread = computeSpread(gold24PerGram, 0.004);
      return {
        ...item,
        priceToman: gold24PerGram,
        buyToman: gold24PerGram - spread,
        sellToman: gold24PerGram + spread,
        high24h: gold24PerGram + spread * 2,
        low24h: Math.max(1, gold24PerGram - spread * 2),
        updatedAt,
      };
    }
    if (item.code === 'GOLD18' && gold18PerGram) {
      const spread = computeSpread(gold18PerGram, 0.004);
      return {
        ...item,
        priceToman: gold18PerGram,
        buyToman: gold18PerGram - spread,
        sellToman: gold18PerGram + spread,
        high24h: gold18PerGram + spread * 2,
        low24h: Math.max(1, gold18PerGram - spread * 2),
        updatedAt,
      };
    }
    if (item.code === 'XAU_OZ' && paxgUsdt && paxgUsdt > 0) {
      const oz = Math.round(paxgUsdt);
      return {
        ...item,
        priceToman: oz,
        buyToman: oz - 3,
        sellToman: oz + 3,
        high24h: oz + 12,
        low24h: Math.max(1, oz - 12),
        updatedAt,
      };
    }
    if (usdBase && fxRatesPerUsd && (item.category === 'popular' || item.category === 'fiat')) {
      const perUsd = fxRatesPerUsd[item.code];
      if (typeof perUsd === 'number' && perUsd > 0) {
        const mult = item.code === 'IQD' || item.code === 'AMD' ? 100 : 1;
        const derived = Math.max(10, Math.round((usdBase / perUsd) * mult));
        const spread = computeSpread(derived, 0.005);
        return {
          ...item,
          priceToman: derived,
          buyToman: Math.max(1, derived - spread),
          sellToman: derived + spread,
          high24h: derived + spread * 2,
          low24h: Math.max(1, derived - spread * 2),
          updatedAt,
        };
      }
    }
    return item;
  });
}

export function buildMiniAppUrl(rawUrl: string, currencyCode?: string): string | null {
  const cleaned = rawUrl.trim();
  if (!cleaned || !cleaned.startsWith('https://')) return null;
  if (cleaned.includes('your-domain.com') || cleaned.includes('example.com')) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    if (currencyCode) {
      parsed.searchParams.set('currency', currencyCode.toUpperCase());
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
