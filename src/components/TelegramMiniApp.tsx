import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, RefreshCw, Send, Share2, X } from 'lucide-react';
import {
  CurrencyRate,
  PosterConfig,
  STARARZ_LOGO_URL,
  formatPercentFa,
  formatToman,
  toPersianDigits,
} from '../lib/currencyData';
import { convertCurrencyAmount, formatConversionSummary } from '../lib/botEngine';
import { CurrencyPosterCanvas } from './CurrencyPosterCanvas';

interface TelegramMiniAppProps {
  currencies: CurrencyRate[];
  posterConfig: PosterConfig;
  initialCurrencyCode?: string;
  standalone?: boolean;
  isRefreshing?: boolean;
  onRefreshRates?: () => void;
  onClose?: () => void;
  onSendToChat?: (payload: { currencyCode: string; summary: string }) => void;
}

interface TelegramWebAppGlobal {
  initData?: string;
  initDataUnsafe?: { query_id?: string; user?: { id?: number } };
  ready?: () => void;
  expand?: () => void;
  close?: () => void;
  sendData?: (data: string) => void;
  switchInlineQuery?: (query: string, chooseChatTypes?: string[]) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred?: (type: 'success' | 'warning' | 'error') => void;
  };
}

function getTelegramWebApp(): TelegramWebAppGlobal | undefined {
  return (window as unknown as { Telegram?: { WebApp?: TelegramWebAppGlobal } }).Telegram?.WebApp;
}

export const TelegramMiniApp: React.FC<TelegramMiniAppProps> = ({
  currencies,
  posterConfig,
  initialCurrencyCode = 'USD',
  standalone = false,
  isRefreshing = false,
  onRefreshRates,
  onClose,
  onSendToChat,
}) => {
  const safeInitial = useMemo(() => {
    const upper = initialCurrencyCode.toUpperCase();
    return currencies.some((c) => c.code === upper) ? upper : (currencies[0]?.code ?? 'USD');
  }, [currencies, initialCurrencyCode]);

  const [selectedCode, setSelectedCode] = useState<string>(safeInitial);
  const [amountInput, setAmountInput] = useState<string>('100');
  const [fromCode, setFromCode] = useState<string>(safeInitial);
  const [toCode, setToCode] = useState<string>('IRT');
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCode(safeInitial);
    setFromCode(safeInitial);
  }, [safeInitial]);

  useEffect(() => {
    if (!standalone) return;
    const tg = getTelegramWebApp();
    if (tg) {
      try {
        tg.ready?.();
        tg.expand?.();
        tg.setHeaderColor?.('#ffffff');
        tg.setBackgroundColor?.('#f8fafc');
      } catch {
        // Safe fallback on older Telegram WebViews
      }
    }
  }, [standalone]);

  const activeCurrency = useMemo(
    () => currencies.find((c) => c.code === selectedCode) ?? currencies[0],
    [currencies, selectedCode],
  );

  const numericAmount = useMemo(() => {
    const normalized = amountInput
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/,/g, '')
      .trim();
    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [amountInput]);

  const conversion = useMemo(
    () => convertCurrencyAmount(numericAmount, fromCode, toCode, currencies),
    [numericAmount, fromCode, toCode, currencies],
  );

  if (!activeCurrency) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        در حال بارگذاری نرخ‌های زنده بازار...
      </div>
    );
  }

  const formattedConversionResult =
    toCode === 'IRT'
      ? `${formatToman(conversion.result)} تومان`
      : `${toPersianDigits(conversion.result.toLocaleString('en-US', { maximumFractionDigits: 2 }))} ${
          currencies.find((c) => c.code === toCode)?.nameFa ?? toCode
        }`;

  const handleSwap = () => {
    setFromCode(toCode);
    setToCode(fromCode);
  };

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
        return true;
      } catch {
        return false;
      }
    }
  };

  const handleCopyRate = async () => {
    const text = `${activeCurrency.nameFa}: ${formatToman(activeCurrency.priceToman)} ${activeCurrency.unitLabelFa}`;
    await copyTextSafely(text);
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 1800);
  };

  const handleMainAction = async () => {
    const summary = formatConversionSummary(
      numericAmount,
      fromCode,
      toCode,
      conversion.result,
      currencies,
    );

    if (onSendToChat) {
      onSendToChat({
        currencyCode: activeCurrency.code,
        summary,
      });
      return;
    }

    const tg = getTelegramWebApp();
    // Telegram WebApp sendData ONLY works when opened via a ReplyKeyboard web_app button
    // (where initDataUnsafe.query_id is NOT set). In Inline/Menu mode, copy & show confirmation cleanly.
    const openedFromKeyboard = Boolean(standalone && tg?.sendData && tg.initData && !tg.initDataUnsafe?.query_id);
    if (openedFromKeyboard && tg?.sendData) {
      try {
        tg.HapticFeedback?.notificationOccurred?.('success');
        tg.sendData(JSON.stringify({ currency: activeCurrency.code, summary }));
        return;
      } catch {
        // Fall through to clipboard + inline share
      }
    }

    const shareLine = `${activeCurrency.nameFa}: ${formatToman(activeCurrency.priceToman)} ${activeCurrency.unitLabelFa}\n${summary}`;
    await copyTextSafely(shareLine);
    tg?.HapticFeedback?.notificationOccurred?.('success');
    setActionFeedback('نرخ و نتیجه تبدیل کپی شد؛ آماده ارسال در چت یا گروه.');
    setTimeout(() => setActionFeedback(null), 3200);
  };

  const handleInlineShare = () => {
    const tg = getTelegramWebApp();
    if (tg?.switchInlineQuery) {
      try {
        tg.switchInlineQuery(activeCurrency.nameFa, ['users', 'groups', 'channels']);
        return;
      } catch {
        // ignore if unsupported
      }
    }
    void handleCopyRate();
  };

  return (
    <div
      data-testid="telegram-mini-app"
      className={`flex flex-col bg-slate-50 text-slate-900 ${
        standalone ? 'min-h-screen max-w-md mx-auto border-x border-slate-200' : 'h-full'
      }`}
    >
      {/* Native Telegram Mini App Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 bg-white border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={STARARZ_LOGO_URL}
            alt="StarArz"
            className="w-8 h-6 object-contain shrink-0"
          />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">مینی‌اپ نرخ‌سنج StarArz</h3>
            <p className="text-[11px] text-slate-500 truncate" dir="ltr">
              {posterConfig.channelHandle} · Bitpin + TGJU
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {onRefreshRates && (
            <button
              type="button"
              onClick={onRefreshRates}
              disabled={isRefreshing}
              aria-label="بروزرسانی نرخ‌های زنده"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-600 hover:text-sky-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن مینی‌اپ"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Mini App Body */}
      <div className="flex-1 overflow-y-auto thin-scrollbar p-3.5 space-y-4">
        {/* Currency Quick Selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 thin-scrollbar" role="tablist" aria-label="انتخاب ارز مینی‌اپ">
          {currencies.map((item) => {
            const isActive = item.code === activeCurrency.code;
            return (
              <button
                key={item.code}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setSelectedCode(item.code);
                  if (fromCode !== 'IRT') setFromCode(item.code);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-sky-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.nameFa}
              </button>
            );
          })}
        </div>

        {/* Live Poster Inside Mini App */}
        <div className="bg-white border border-slate-200 rounded-xl p-2.5">
          <CurrencyPosterCanvas
            currency={activeCurrency}
            config={posterConfig}
            compact
          />
          <div className="mt-2.5 flex items-center justify-between gap-2 px-1 text-xs">
            <div className="text-slate-600 tabular-nums">
              <span>خرید {formatToman(activeCurrency.buyToman)}</span>
              <span className="mx-1.5 text-slate-300">/</span>
              <span>فروش {formatToman(activeCurrency.sellToman)}</span>
            </div>
            <button
              type="button"
              onClick={handleCopyRate}
              className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-800 font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>کپی شد</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>کپی نرخ</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Interactive Multi-Currency Calculator */}
        <section className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3" aria-label="ماشین حساب مبدل ارز">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900">مبدل لحظه‌ای ارز و تومان</h4>
            <span className="text-[11px] text-slate-500 tabular-nums">
              تغییر امروز: {formatPercentFa(activeCurrency.changePercent)}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <div>
              <label htmlFor="miniapp-amount" className="block text-[11px] font-medium text-slate-600 mb-1">
                مقدار
              </label>
              <input
                id="miniapp-amount"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-semibold tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                placeholder="مثلاً ۱۰۰"
              />
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
              <div>
                <label htmlFor="miniapp-from" className="block text-[11px] font-medium text-slate-600 mb-1">
                  از ارز
                </label>
                <select
                  id="miniapp-from"
                  value={fromCode}
                  onChange={(e) => setFromCode(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                >
                  <option value="IRT">تومان ایران (IRT)</option>
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.nameFa} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleSwap}
                aria-label="جابجایی ارز مبدا و مقصد"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <div>
                <label htmlFor="miniapp-to" className="block text-[11px] font-medium text-slate-600 mb-1">
                  به ارز
                </label>
                <select
                  id="miniapp-to"
                  value={toCode}
                  onChange={(e) => setToCode(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                >
                  <option value="IRT">تومان ایران (IRT)</option>
                  {currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.nameFa} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-baseline justify-between">
            <span className="text-xs text-slate-500">معادل لحظه‌ای</span>
            <span
              data-testid="miniapp-conversion-result"
              className="text-base font-extrabold text-slate-900 tabular-nums"
            >
              {formattedConversionResult}
            </span>
          </div>
        </section>

        {actionFeedback && (
          <div
            role="status"
            className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium text-center"
          >
            {actionFeedback}
          </div>
        )}
      </div>

      {/* Native Telegram Mini App Bottom MainButton */}
      <div className="p-3 bg-white border-t border-slate-200 shrink-0 flex items-center gap-2">
        <button
          type="button"
          onClick={handleMainAction}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span>ارسال نرخ و پوستر به چت تلگرام</span>
        </button>
        {standalone && (
          <button
            type="button"
            onClick={handleInlineShare}
            aria-label="اشتراک‌گذاری در گروه"
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <Share2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};
