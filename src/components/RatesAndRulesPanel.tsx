import React, { useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CurrencyCategory,
  CurrencyRate,
  GroupBotSettings,
  formatPercentFa,
  formatToman,
  toPersianDigits,
} from '../lib/currencyData';

interface RatesAndRulesPanelProps {
  currencies: CurrencyRate[];
  syncSource: 'live_market' | 'live_fx' | 'baseline';
  isRefreshing: boolean;
  onRefreshRates: () => void;
  onUpdateCurrencyPrice: (code: string, newPrice: number) => void;
  groupSettings: GroupBotSettings;
  onUpdateGroupSettings: (next: GroupBotSettings) => void;
}

export const RatesAndRulesPanel: React.FC<RatesAndRulesPanelProps> = ({
  currencies,
  syncSource,
  isRefreshing,
  onRefreshRates,
  onUpdateCurrencyPrice,
  groupSettings,
  onUpdateGroupSettings,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<CurrencyCategory | 'all'>('all');
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [editPriceText, setEditPriceText] = useState<string>('');

  const [keywordCurrency, setKeywordCurrency] = useState<string>('USD');
  const [newKeywordInput, setNewKeywordInput] = useState<string>('');

  const filteredCurrencies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return currencies.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.nameFa.includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [currencies, searchQuery, categoryFilter]);

  const handleStartEdit = (item: CurrencyRate) => {
    setEditingCode(item.code);
    setEditPriceText(String(item.priceToman));
  };

  const handleCommitEdit = (code: string) => {
    const normalized = editPriceText
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/,/g, '')
      .trim();
    const numeric = Number(normalized);
    if (Number.isFinite(numeric) && numeric > 0) {
      onUpdateCurrencyPrice(code, Math.round(numeric));
    }
    setEditingCode(null);
  };

  const handleAddKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newKeywordInput.trim();
    if (!cleaned) return;
    const existing = groupSettings.customKeywords[keywordCurrency] ?? [];
    if (existing.includes(cleaned)) {
      setNewKeywordInput('');
      return;
    }
    onUpdateGroupSettings({
      ...groupSettings,
      customKeywords: {
        ...groupSettings.customKeywords,
        [keywordCurrency]: [...existing, cleaned],
      },
    });
    setNewKeywordInput('');
  };

  const handleRemoveKeyword = (code: string, keyword: string) => {
    const existing = groupSettings.customKeywords[code] ?? [];
    onUpdateGroupSettings({
      ...groupSettings,
      customKeywords: {
        ...groupSettings.customKeywords,
        [code]: existing.filter((k) => k !== keyword),
      },
    });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Live Market Table */}
      <div className="xl:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">جدول نرخ لحظه‌ای ارزها، طلا و رمزارز</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                منبع همگام‌سازی:{' '}
                {syncSource === 'live_market'
                  ? 'نرخ زنده بیت‌پین (رمزارز و تتر) + TGJU (ارز، طلا و سکه)'
                  : syncSource === 'live_fx'
                    ? 'نرخ متقاطع زنده بازار جهانی + مرجع تهران'
                    : 'نرخ پایه بازار آزاد تهران'}{' '}
                · ویرایش دستی هر نرخ فوراً روی پوسترها اعمال می‌شود
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshRates}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isRefreshing ? 'در حال بروزرسانی...' : 'بروزرسانی نرخ‌ها'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto thin-scrollbar" role="tablist" aria-label="فیلتر دسته ارز">
              {(Object.keys(CATEGORY_LABELS) as Array<CurrencyCategory | 'all'>).map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="rate-search" className="sr-only">
                جستجوی ارز
              </label>
              <input
                id="rate-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی نام یا نماد ارز..."
                className="w-full pr-9 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-semibold">
                <th className="py-3 px-4">ارز / دارایی</th>
                <th className="py-3 px-4">نرخ لحظه‌ای</th>
                <th className="py-3 px-4">خرید / فروش</th>
                <th className="py-3 px-4">تغییر ۲۴س</th>
                <th className="py-3 px-4 text-left">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCurrencies.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    هیچ ارزی با عبارت «{searchQuery}» یافت نشد.
                  </td>
                </tr>
              ) : (
                filteredCurrencies.map((item) => {
                  const isUp = item.changePercent >= 0;
                  const isEditing = editingCode === item.code;
                  return (
                    <tr key={item.code} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{item.nameFa}</div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {item.code} · {item.keywords.slice(0, 2).join('، ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              aria-label={`ویرایش قیمت ${item.nameFa}`}
                              value={editPriceText}
                              onChange={(e) => setEditPriceText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCommitEdit(item.code);
                                if (e.key === 'Escape') setEditingCode(null);
                              }}
                              className="w-28 px-2 py-1 text-xs font-mono bg-white border border-sky-500 rounded-md focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleCommitEdit(item.code)}
                              className="px-2 py-1 text-[11px] font-semibold bg-sky-600 text-white rounded-md cursor-pointer"
                            >
                              ثبت
                            </button>
                          </div>
                        ) : (
                          <span className="font-bold text-slate-900">
                            {formatToman(item.priceToman)}{' '}
                            <span className="text-[11px] font-normal text-slate-500">{item.unitLabelFa}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-600">
                        {formatToman(item.buyToman)} / {formatToman(item.sellToman)}
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <span className={isUp ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'}>
                          {isUp ? '▲' : '▼'} {formatPercentFa(item.changePercent)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-left">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          className="text-sky-700 hover:text-sky-900 font-semibold whitespace-nowrap cursor-pointer"
                        >
                          ویرایش نرخ
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Group Rules & Keyword Triggers Column */}
      <div className="xl:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <div>
          <h3 className="text-base font-bold text-slate-900">قوانین فعالیت ربات در گروه‌ها</h3>
          <p className="text-xs text-slate-500 mt-1">
            نحوه پاسخگویی خودکار ربات وقتی کاربران اسم ارز را در گروه ارسال می‌کنند.
          </p>
        </div>

        <div className="space-y-2.5 text-xs">
          {[
            {
              key: 'enabledInGroups' as const,
              label: 'فعال‌سازی پاسخگویی خودکار در گروه‌ها',
              desc: 'تشخیص خودکار نام ارز در پیام‌های گروه و ارسال پوستر',
            },
            {
              key: 'strictGroupMatching' as const,
              label: 'حساسیت دقیق به کلمات و جملات (ضدپاسخ اشتباه)',
              desc: 'فقط کلمات مستقل یا جملات با قصد قیمت‌گیری پاسخ می‌گیرند و کلمات مشابه (مثل ممنونتون، اطلاع، انسان، try) نادیده گرفته می‌شوند',
            },
            {
              key: 'replyToMessage' as const,
              label: 'ریپلای مستقیم روی پیام کاربر',
              desc: 'پوستر و نرخ دقیقاً در پاسخ به پیام درخواست‌کننده ارسال شود',
            },
            {
              key: 'includeMiniAppButton' as const,
              label: 'نمایش دکمه اجرای مینی‌اپ زیر پوستر',
              desc: 'دکمه WebAppInfo برای باز کردن مبدل ارز در گروه',
            },
            {
              key: 'includeCopyButton' as const,
              label: 'نمایش دکمه کپی سریع (CopyTextButton)',
              desc: 'کپی تک‌کلیکی نرخ بدون خروج از چت گروه',
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={groupSettings[item.key]}
                onChange={(e) =>
                  onUpdateGroupSettings({ ...groupSettings, [item.key]: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <div>
                <div className="font-semibold text-slate-900">{item.label}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
              </div>
            </label>
          ))}
        </div>

        {/* Anti-spam Cooldown */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="cooldown-range" className="font-semibold text-slate-800">
              فاصله ضداسپم برای هر ارز (Cooldown)
            </label>
            <span className="font-mono font-bold text-sky-700 tabular-nums">
              {toPersianDigits(groupSettings.cooldownSeconds)} ثانیه
            </span>
          </div>
          <input
            id="cooldown-range"
            type="range"
            min={0}
            max={60}
            step={5}
            value={groupSettings.cooldownSeconds}
            onChange={(e) =>
              onUpdateGroupSettings({
                ...groupSettings,
                cooldownSeconds: Number(e.target.value),
              })
            }
            className="w-full accent-sky-600 cursor-pointer"
          />
          <p className="text-[11px] text-slate-500">
            برای جلوگیری از شلوغی گروه، اگر دو نفر پشت سر هم «دلار» بفرستند، ربات تا پایان این زمان صبر می‌کند.
          </p>
        </div>

        {/* Custom Trigger Keywords */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <h4 className="text-xs font-bold text-slate-900">افزودن کلمه کلیدی سفارشی در گروه</h4>
          <form onSubmit={handleAddKeyword} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <label htmlFor="kw-currency" className="sr-only">
                انتخاب ارز برای کلمه کلیدی
              </label>
              <select
                id="kw-currency"
                value={keywordCurrency}
                onChange={(e) => setKeywordCurrency(e.target.value)}
                className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
              >
                {currencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.nameFa}
                  </option>
                ))}
              </select>

              <label htmlFor="kw-text" className="sr-only">
                کلمه کلیدی جدید
              </label>
              <input
                id="kw-text"
                type="text"
                value={newKeywordInput}
                onChange={(e) => setNewKeywordInput(e.target.value)}
                placeholder="مثلاً: گرینبک یا دلار آزاد"
                className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>افزودن کلمه کلیدی به ربات</span>
            </button>
          </form>

          {Object.entries(groupSettings.customKeywords).some(([, list]) => list.length > 0) && (
            <div className="space-y-1.5 pt-1">
              {Object.entries(groupSettings.customKeywords).map(([code, list]) =>
                list.map((kw) => (
                  <div
                    key={`${code}-${kw}`}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                  >
                    <span className="text-slate-700">
                      <span className="font-semibold text-slate-900">{kw}</span>
                      <span className="mx-1.5 text-slate-400">←</span>
                      <span className="font-mono text-slate-500">{code}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveKeyword(code, kw)}
                      aria-label={`حذف کلمه کلیدی ${kw}`}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )),
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
