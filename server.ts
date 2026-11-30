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

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// In-memory live rate state hydrated from initial baseline and synced with open FX API
let cachedRates: CurrencyRate[] = INITIAL_CURRENCIES.map((item) => ({ ...item }));
let lastMarketSyncIso = new Date().toISOString();
let syncSource: 'live_fx' | 'baseline' = 'baseline';

async function syncLiveCrossRates(): Promise<{ rates: CurrencyRate[]; source: 'live_fx' | 'baseline'; syncedAt: string }> {
  const { timeFa } = getTehranJalaliStamp();
  const usdBase = cachedRates.find((c) => c.code === 'USD')?.priceToman ?? 82450;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3800);
    // Hardcoded public FX allowlist URL (no user-supplied URLs)
    const response = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timeout);

    if (response.ok) {
      const json = (await response.json()) as { result?: string; rates?: Record<string, number> };
      if (json.result === 'success' && json.rates) {
        const fx = json.rates;
        const nonFiatCodes = new Set([
          'USD', 'USDT', 'BTC', 'ETH', 'TON', 'SOL',
          'GOLD18', 'GOLD24', 'COIN_EMAMI', 'COIN_HALF', 'COIN_QUARTER', 'XAU_OZ',
        ]);
        cachedRates = cachedRates.map((item) => {
          if (nonFiatCodes.has(item.code)) {
            return { ...item, updatedAt: timeFa };
          }
          const unitsPerUsd = fx[item.code];
          if (typeof unitsPerUsd === 'number' && unitsPerUsd > 0) {
            const multiplier = item.code === 'IQD' || item.code === 'AMD' ? 100 : 1;
            const derivedToman = Math.max(10, Math.round(((usdBase / unitsPerUsd) * multiplier) / 5) * 5);
            const spread = Math.max(10, Math.round((derivedToman * 0.005) / 5) * 5);
            return {
              ...item,
              priceToman: derivedToman,
              buyToman: Math.max(1, derivedToman - spread),
              sellToman: derivedToman + spread,
              high24h: Math.max(item.high24h, derivedToman + spread * 2),
              low24h: Math.min(item.low24h, Math.max(1, derivedToman - spread * 2)),
              updatedAt: timeFa,
            };
          }
          return { ...item, updatedAt: timeFa };
        });
        syncSource = 'live_fx';
        lastMarketSyncIso = new Date().toISOString();
        return { rates: cachedRates, source: syncSource, syncedAt: lastMarketSyncIso };
      }
    }
  } catch {
    // Graceful deterministic fallback in offline/hermetic environments
  }

  cachedRates = cachedRates.map((item) => ({ ...item, updatedAt: timeFa }));
  lastMarketSyncIso = new Date().toISOString();
  return { rates: cachedRates, source: syncSource, syncedAt: lastMarketSyncIso };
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

  app.get('/api/rates', (_req: Request, res: Response) => {
    res.json({
      rates: cachedRates,
      source: syncSource,
      syncedAt: lastMarketSyncIso,
    });
  });

  app.post('/api/rates/refresh', async (_req: Request, res: Response) => {
    const result = await syncLiveCrossRates();
    res.json(result);
  });

  app.get('/api/bot/status', (_req: Request, res: Response) => {
    const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    res.json({
      tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      webhookProtected: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET),
      miniAppUrl: appUrl ? `${appUrl}/?mode=miniapp` : '/?mode=miniapp',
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
          const match = detectCurrencyFromMessage(text, cachedRates, DEFAULT_GROUP_SETTINGS.customKeywords);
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
