import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Send, X } from 'lucide-react';
import {
  CurrencyRate,
  PosterConfig,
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
  onClose?: () => void;
  onSendToChat?: (payload: { currencyCode: string; summary: string }) => void;
}

interface TelegramWebAppGlobal {
  ready?: () => void;
  expand?: () => void;
  sendData?: (data: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred?: (type: 'success' | 'warning' | 'error') => void;
  };
}

export const TelegramMiniApp: React.FC<TelegramMiniAppProps> = ({
  currencies,
  posterConfig,
  initialCurrencyCode = 'USD',
  standalone = false,
  onClose,
  onSendToChat,
}) => {
  const [selectedCode, setSelectedCode] = useState<string>(initialCurrencyCode);
  const [amountInput, setAmountInput] = useState<string>('100');
  const [fromCode, setFromCode] = useState<string>(initialCurrencyCode);
  const [toCode, setToCode] = useState<string>('IRT');
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);

  useEffect(() => {
    setSelectedCode(initialCurrencyCode);
    setFromCode(initialCurrencyCode);
  }, [initialCurrencyCode]);

  useEffect(() => {
    if (!standalone) return;
    const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebAppGlobal } }).Telegram?.WebApp;
    if (tg) {
      tg.ready?.();
      tg.expand?.();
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

  const handleCopyRate = async () => {
    const text = `${activeCurrency.nameFa}: ${formatToman(activeCurrency.priceToman)} ${activeCurrency.unitLabelFa}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard errors in restricted frames
    }
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 1800);
  };

  const handleMainAction = () => {
    const summary = formatConversionSummary(
      numericAmount,
      fromCode,
      toCode,
      conversion.result,
      currencies,
    );

    const tg = (window as unknown as { Telegram?: { WebApp?: TelegramWebAppGlobal } }).Telegram?.WebApp;
    if (standalone && tg?.sendData) {
      tg.HapticFeedback?.notificationOccurred?.('success');
      tg.sendData(JSON.stringify({ currency: activeCurrency.code, summary }));
      return;
    }

    if (onSendToChat) {
      onSendToChat({
        currencyCode: activeCurrency.code,
        summary,
      });
    }
  };

  return (
    <div
      data-testid="telegram-mini-app"
      className={`flex flex-col bg-slate-50 text-slate-900 ${
        standalone ? 'min-h-screen max-w-md mx-auto border-x border-slate-200' : 'h-full'
      }`}
    >
      {/* Native Telegram Mini App Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-slate-200 shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900 truncate">مینی‌اپ نرخ‌سنج ارزنگار</h3>
          <p className="text-[11px] text-slate-500 truncate">
            {posterConfig.channelHandle} · Telegram Mini App
          </p>
        </div>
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
      </div>

      {/* Native Telegram Mini App Bottom MainButton */}
      <div className="p-3 bg-white border-t border-slate-200 shrink-0">
        <button
          type="button"
          onClick={handleMainAction}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span>ارسال نرخ و پوستر به چت تلگرام</span>
        </button>
      </div>
    </div>
  );
};
