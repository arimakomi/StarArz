import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  CurrencyRate,
  DEFAULT_GROUP_SETTINGS,
  DEFAULT_POSTER_CONFIG,
  INITIAL_CURRENCIES,
  formatToman,
  getTehranJalaliStamp,
} from './src/lib/currencyData';
import { buildCurrencyCaption, detectCurrencyFromMessage } from './src/lib/botEngine';
import {
  MarketSyncStatus,
  applyBitpinRates,
  applyFallbackDerivedRates,
  applyTgjuRates,
  buildMiniAppUrl,
} from './src/lib/marketSources';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Hardcoded public allowlisted endpoints (zero SSRF risk)
const BITPIN_TICKERS_URL = 'https://api.bitpin.ir/api/v1/mkt/tickers/';
const BITPIN_MARKETS_URL = 'https://api.bitpin.ir/v1/mkt/markets/';
const TGJU_PRIMARY_URL = 'https://call.tgju.org/ajax.json';
const TGJU_FALLBACK_URL = 'https://call1.tgju.org/ajax.json';
const OPEN_FX_URL = 'https://open.er-api.com/v6/latest/USD';

let cachedRates: CurrencyRate[] = INITIAL_CURRENCIES.map((item) => ({ ...item }));
let lastMarketSyncIso = new Date().toISOString();
let lastSyncMs = 0;
let syncSource: 'live_market' | 'live_fx' | 'baseline' = 'baseline';
let syncDetails: MarketSyncStatus = { bitpin: false, tgju: false, fx: false };
let inFlightSync: Promise<{
  rates: CurrencyRate[];
  source: 'live_market' | 'live_fx' | 'baseline';
  sources: MarketSyncStatus;
  syncedAt: string;
}> | null = null;

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'StarArz/2.0',
      },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function syncLiveMarketRates(force = false): Promise<{
  rates: CurrencyRate[];
  source: 'live_market' | 'live_fx' | 'baseline';
  sources: MarketSyncStatus;
  syncedAt: string;
}> {
  if (!force && lastSyncMs > 0 && Date.now() - lastSyncMs < 60_000) {
    return {
      rates: cachedRates,
      source: syncSource,
      sources: syncDetails,
      syncedAt: lastMarketSyncIso,
    };
  }
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    const { timeFa } = getTehranJalaliStamp();
    let workingRates = cachedRates.map((item) => ({ ...item }));

    // Fetch Bitpin (crypto + USDT + PAXG) and TGJU (Iran fiat, gold, coins) in parallel
    const [bitpinTickers, tgjuPrimary] = await Promise.all([
      fetchJsonWithTimeout(BITPIN_TICKERS_URL, 6000),
      fetchJsonWithTimeout(TGJU_PRIMARY_URL, 6500),
    ]);

    const bitpinData = bitpinTickers ?? (await fetchJsonWithTimeout(BITPIN_MARKETS_URL, 6000));
    const tgjuData = tgjuPrimary ?? (await fetchJsonWithTimeout(TGJU_FALLBACK_URL, 6000));

    let bitpinOk = false;
    let tgjuOk = false;
    let fxOk = false;

    const bpResult = applyBitpinRates(workingRates, bitpinData, timeFa);
    if (bpResult.updatedCount > 0) {
      workingRates = bpResult.rates;
      bitpinOk = true;
    }

    const tgResult = applyTgjuRates(workingRates, tgjuData, timeFa);
    if (tgResult.updatedCount > 0) {
      workingRates = tgResult.rates;
      tgjuOk = true;
    }

    // Fallback cross-rates anchored to Bitpin USDT_IRT / PAXG_IRT if TGJU is unreachable
    if (!tgjuOk) {
      const fxJson = (await fetchJsonWithTimeout(OPEN_FX_URL, 4500)) as {
        result?: string;
        rates?: Record<string, number>;
      } | null;
      const fxRates = fxJson?.result === 'success' ? fxJson.rates ?? null : null;
      if (fxRates) fxOk = true;

      workingRates = applyFallbackDerivedRates(workingRates, {
        fxRatesPerUsd: fxRates,
        anchorUsdToman: bpResult.usdtIrt,
        paxgIrt: bpResult.paxgIrt,
        paxgUsdt: bpResult.paxgUsdt,
        tgjuAvailable: false,
        updatedAt: timeFa,
      });
    }

    cachedRates = workingRates;
    syncDetails = { bitpin: bitpinOk, tgju: tgjuOk, fx: fxOk };
    syncSource = bitpinOk || tgjuOk ? 'live_market' : fxOk ? 'live_fx' : 'baseline';
    lastMarketSyncIso = new Date().toISOString();
    lastSyncMs = Date.now();

    return {
      rates: cachedRates,
      source: syncSource,
      sources: syncDetails,
      syncedAt: lastMarketSyncIso,
    };
  })().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
}

function verifyTelegramSecret(headerValue: string | undefined, expectedSecret: string): boolean {
  if (!headerValue) return false;
  const a = Buffer.from(headerValue);
  const b = Buffer.from(expectedSecret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function callTelegramApi(method: string, body: Record<string, unknown>): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`;
  await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Warm live Bitpin + TGJU cache immediately in background
  void syncLiveMarketRates(true);

  app.get('/api/rates', async (_req: Request, res: Response) => {
    const result = await syncLiveMarketRates(false);
    res.json(result);
  });

  app.post('/api/rates/refresh', async (_req: Request, res: Response) => {
    const result = await syncLiveMarketRates(true);
    res.json(result);
  });

  app.get('/api/bot/status', (_req: Request, res: Response) => {
    const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    const resolvedMiniApp = appUrl ? buildMiniAppUrl(`${appUrl}/?mode=miniapp`) : null;
    res.json({
      tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      webhookProtected: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET),
      miniAppUrl: resolvedMiniApp || '/?mode=miniapp',
      webhookPath: '/api/telegram/webhook',
    });
  });

  // Live Telegram Bot Webhook supporting private chats, group keyword auto-reply, WebAppInfo & CopyTextButton
  app.post('/api/telegram/webhook', async (req: Request, res: Response) => {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (expectedSecret) {
      const provided = req.header('X-Telegram-Bot-Api-Secret-Token');
      if (!verifyTelegramSecret(provided, expectedSecret)) {
        res.status(401).json({ ok: false, error: 'Unauthorized webhook request' });
        return;
      }
    }

    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      res.status(200).json({ ok: true, mode: 'dry_run' });
      return;
    }

    try {
      const update = req.body as {
        message?: {
          message_id: number;
          text?: string;
          chat: { id: number; type: string };
        };
        callback_query?: {
          id: string;
          data?: string;
          message?: { message_id: number; chat: { id: number; type: string } };
        };
      };

      const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
      const miniAppBase = appUrl ? `${appUrl}/?mode=miniapp` : '';

      if (update.message?.text) {
        const chatId = update.message.chat.id;
        const isGroup = update.message.chat.type === 'group' || update.message.chat.type === 'supergroup';
        const text = update.message.text.trim();

        if (text === '/start' && !isGroup) {
          const inlineRows: Array<Array<Record<string, unknown>>> = [
            [
              { text: 'دلار آمریکا', callback_data: 'rate:USD' },
              { text: 'یورو اروپا', callback_data: 'rate:EUR' },
            ],
            [
              { text: 'طلای ۱۸ عیار', callback_data: 'rate:GOLD18' },
              { text: 'تتر (USDT)', callback_data: 'rate:USDT' },
            ],
          ];
          if (miniAppBase) {
            inlineRows.push([{ text: 'اجرای مینی‌اپ نرخ‌سنج و مبدل', web_app: { url: miniAppBase } }]);
          }
          await callTelegramApi('sendMessage', {
            chat_id: chatId,
            text: 'به ربات ارزنگار خوش آمدید. ارز مورد نظر را انتخاب کنید یا نام ارز را ارسال نمایید.',
            reply_markup: { inline_keyboard: inlineRows },
          });
        } else {
          const match = detectCurrencyFromMessage(text, cachedRates, DEFAULT_GROUP_SETTINGS.customKeywords, {
            isGroup,
            strictSentenceMatching: true,
          });
          if (match) {
            const currency = match.currency;
            const caption = buildCurrencyCaption(currency, DEFAULT_POSTER_CONFIG, isGroup);
            const inlineRows: Array<Array<Record<string, unknown>>> = [
              [
                { text: 'بروزرسانی لحظه‌ای', callback_data: `rate:${currency.code}` },
                {
                  text: 'کپی قیمت',
                  copy_text: { text: `${currency.nameFa}: ${formatToman(currency.priceToman)} ${currency.unitLabelFa}` },
                },
              ],
            ];
            if (miniAppBase) {
              inlineRows.push([
                { text: `مینی‌اپ مبدل ${currency.nameFa}`, web_app: { url: `${miniAppBase}&currency=${currency.code}` } },
              ]);
            }
            await callTelegramApi('sendMessage', {
              chat_id: chatId,
              text: caption,
              reply_to_message_id: isGroup ? update.message.message_id : undefined,
              reply_markup: { inline_keyboard: inlineRows },
            });
          }
        }
      } else if (update.callback_query?.data?.startsWith('rate:') && update.callback_query.message) {
        const code = update.callback_query.data.slice(5);
        const currency = cachedRates.find((c) => c.code === code);
        await callTelegramApi('answerCallbackQuery', { callback_query_id: update.callback_query.id });
        if (currency) {
          const isGroup =
            update.callback_query.message.chat.type === 'group' ||
            update.callback_query.message.chat.type === 'supergroup';
          const caption = buildCurrencyCaption(currency, DEFAULT_POSTER_CONFIG, isGroup);
          await callTelegramApi('sendMessage', {
            chat_id: update.callback_query.message.chat.id,
            text: caption,
          });
        }
      }

      res.status(200).json({ ok: true });
    } catch {
      res.status(200).json({ ok: false });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ArzNegar server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
