import React from 'react';
import {
  CurrencyRate,
  POSTER_PRESET_SIZES,
  POSTER_THEMES,
  PosterConfig,
  PosterThemeId,
  formatToman,
} from '../lib/currencyData';
import { CurrencyPosterCanvas } from './CurrencyPosterCanvas';

interface PosterStudioProps {
  currencies: CurrencyRate[];
  selectedCurrencyCode: string;
  onSelectCurrency: (code: string) => void;
  posterConfig: PosterConfig;
  onUpdatePosterConfig: (next: PosterConfig) => void;
}

export const PosterStudio: React.FC<PosterStudioProps> = ({
  currencies,
  selectedCurrencyCode,
  onSelectCurrency,
  posterConfig,
  onUpdatePosterConfig,
}) => {
  const activeCurrency =
    currencies.find((c) => c.code === selectedCurrencyCode) ?? currencies[0];

  const updateField = <K extends keyof PosterConfig>(key: K, value: PosterConfig[K]) => {
    onUpdatePosterConfig({ ...posterConfig, [key]: value });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Live High-DPI Poster Preview Column */}
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              پیش‌نمایش زنده پوستر ({activeCurrency.nameFa})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              ابعاد خروجی: {posterConfig.width}×{posterConfig.height} پیکسل · هماهنگ با اسکریپت Pillow
            </p>
          </div>
          <div className="text-xs font-mono text-slate-500 tabular-nums">
            {activeCurrency.code} · {formatToman(activeCurrency.priceToman)} {activeCurrency.unitLabelFa}
          </div>
        </div>

        <div className="bg-slate-950/95 rounded-xl p-4 flex items-center justify-center">
          <div className="w-full max-w-[680px]">
            <CurrencyPosterCanvas
              currency={activeCurrency}
              config={posterConfig}
              showDownloadButton
            />
          </div>
        </div>

        {/* Currency Switcher Strip */}
        <div className="pt-2 border-t border-slate-100">
          <p className="text-xs font-semibold text-slate-700 mb-2.5">انتخاب ارز برای پیش‌نمایش پوستر</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {currencies.map((c) => {
              const isSelected = c.code === activeCurrency.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => onSelectCurrency(c.code)}
                  className={`px-3 py-2 text-right rounded-lg border text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-sky-50 border-sky-500 text-sky-900 font-bold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="truncate">{c.nameFa}</div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                    {formatToman(c.priceToman)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Poster Dimensions, Base Template & Typography Controls */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <div>
          <h3 className="text-base font-bold text-slate-900">تنظیمات پوستر پایه و رندر</h3>
          <p className="text-xs text-slate-500 mt-1">
            هر تغییری اینجا بدهید، هم در شبیه‌ساز تلگرام و هم در کد پایتون <span className="font-mono">poster_generator.py</span> اعمال می‌شود.
          </p>
        </div>

        {/* Preset Dimensions */}
        <div className="space-y-2.5">
          <span className="block text-xs font-semibold text-slate-700">ابعاد پوستر پایه</span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {POSTER_PRESET_SIZES.map((preset) => {
              const active =
                posterConfig.width === preset.width && posterConfig.height === preset.height;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdatePosterConfig({
                      ...posterConfig,
                      width: preset.width,
                      height: preset.height,
                    })
                  }
                  className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors text-right cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="truncate">{preset.label}</div>
                  <div className={`text-[11px] font-mono mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {preset.width}×{preset.height}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label htmlFor="poster-width" className="block text-[11px] font-medium text-slate-600 mb-1">
                عرض سفارشی (px)
              </label>
              <input
                id="poster-width"
                type="number"
                min={600}
                max={2000}
                step={10}
                value={posterConfig.width}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) updateField('width', Math.max(600, Math.min(2000, val)));
                }}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label htmlFor="poster-height" className="block text-[11px] font-medium text-slate-600 mb-1">
                ارتفاع سفارشی (px)
              </label>
              <input
                id="poster-height"
                type="number"
                min={400}
                max={2000}
                step={10}
                value={posterConfig.height}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) updateField('height', Math.max(400, Math.min(2000, val)));
                }}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>
        </div>

        {/* Base Poster Theme Selector */}
        <div className="space-y-2.5 pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">قالب پوستر پایه</span>
            <button
              type="button"
              onClick={() => updateField('themeOverride', 'auto')}
              className={`text-[11px] font-medium cursor-pointer ${
                posterConfig.themeOverride === 'auto'
                  ? 'text-sky-700 font-bold'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              انتخاب خودکار بر اساس نوع ارز
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(Object.keys(POSTER_THEMES) as PosterThemeId[]).map((themeId) => {
              const t = POSTER_THEMES[themeId];
              const isSelected = posterConfig.themeOverride === themeId;
              return (
                <button
                  key={themeId}
                  type="button"
                  onClick={() => updateField('themeOverride', themeId)}
                  className={`group text-right rounded-xl overflow-hidden border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-sky-600 ring-2 ring-sky-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="aspect-video w-full bg-slate-900 overflow-hidden">
                    <img
                      src={t.imageUrl}
                      alt={t.nameFa}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  </div>
                  <div className="p-2 bg-white">
                    <div className="text-[11px] font-bold text-slate-900 truncate">{t.nameFa}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Brand & Copy Fields */}
        <div className="space-y-3 pt-3 border-t border-slate-100">
          <div>
            <label htmlFor="poster-title" className="block text-[11px] font-medium text-slate-600 mb-1">
              عنوان بالای پوستر
            </label>
            <input
              id="poster-title"
              type="text"
              value={posterConfig.botTitle}
              onChange={(e) => updateField('botTitle', e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="poster-handle" className="block text-[11px] font-medium text-slate-600 mb-1">
                آیدی ربات یا کانال
              </label>
              <input
                id="poster-handle"
                type="text"
                dir="ltr"
                value={posterConfig.channelHandle}
                onChange={(e) => updateField('channelHandle', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label htmlFor="poster-font" className="block text-[11px] font-medium text-slate-600 mb-1">
                فایل فونت فارسی (Pillow)
              </label>
              <select
                id="poster-font"
                value={posterConfig.fontFamilyName}
                onChange={(e) => updateField('fontFamilyName', e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
              >
                <option value="Vazirmatn-Bold.ttf">Vazirmatn-Bold.ttf</option>
                <option value="IRANSansX-Bold.ttf">IRANSansX-Bold.ttf</option>
                <option value="YekanBakh-Bold.ttf">YekanBakh-Bold.ttf</option>
                <option value="Dana-Bold.ttf">Dana-Bold.ttf</option>
              </select>
            </div>
          </div>

          {/* Element Visibility Toggles */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            {[
              { key: 'showBrandLogo' as const, label: 'نمایش لوگو روی پوستر' },
              { key: 'showBuySell' as const, label: 'نمایش نرخ خرید و فروش' },
              { key: 'showHighLow' as const, label: 'نمایش کف و سقف روزانه' },
              { key: 'showJalaliTime' as const, label: 'تاریخ شمسی و ساعت' },
              { key: 'showBrandWatermark' as const, label: 'واترمارک آیدی ربات' },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 cursor-pointer hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={posterConfig[item.key]}
                  onChange={(e) => updateField(item.key, e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
