/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AppWindow,
  Code2,
  Image as ImageIcon,
  Menu,
  MessageCircle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CurrencyRate,
  DEFAULT_GROUP_SETTINGS,
  DEFAULT_POSTER_CONFIG,
  GroupBotSettings,
  INITIAL_CURRENCIES,
  PosterConfig,
  STARARZ_LOGO_URL,
  formatPercentFa,
  formatToman,
} from './lib/currencyData';
import { TelegramSimulator } from './components/TelegramSimulator';
import { PosterStudio } from './components/PosterStudio';
import { PythonCodeStudio } from './components/PythonCodeStudio';
import { RatesAndRulesPanel } from './components/RatesAndRulesPanel';
import { TelegramMiniApp } from './components/TelegramMiniApp';

type WorkspaceView = 'simulator' | 'poster' | 'python' | 'rates';

interface NavItem {
  id: WorkspaceView;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'simulator',
    label: 'شبیه‌ساز بات و گروه',
    breadcrumb: 'استودیو ارزنگار / شبیه‌ساز پی‌وی و گروه تلگرام',
    icon: MessageCircle,
  },
  {
    id: 'poster',
    label: 'استودیو پوستر قیمت',
    breadcrumb: 'استودیو ارزنگار / طراح پوستر پایه و خروجی PNG',
    icon: ImageIcon,
  },
  {
    id: 'python',
    label: 'نصب لینوکس، پایتون و README',
    breadcrumb: 'استودیو ارزنگار / نصب سریع لینوکس (stararz)، README و کد پایتون',
    icon: Code2,
  },
  {
    id: 'rates',
    label: 'نرخ‌ها و قوانین گروه',
    breadcrumb: 'استودیو ارزنگار / جدول نرخ‌ها و کلمات کلیدی گروه',
    icon: SlidersHorizontal,
  },
];

export default function App() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const isStandaloneMiniApp = urlParams.get('mode') === 'miniapp';
  const urlCurrency = urlParams.get('currency') || 'USD';

  const [activeView, setActiveView] = useState<WorkspaceView>('simulator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [miniAppModalOpen, setMiniAppModalOpen] = useState<boolean>(false);

  const [currencies, setCurrencies] = useState<CurrencyRate[]>(INITIAL_CURRENCIES);
  const [syncSource, setSyncSource] = useState<'live_market' | 'live_fx' | 'baseline'>('baseline');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [selectedStudioCurrency, setSelectedStudioCurrency] = useState<string>('USD');
  const [posterConfig, setPosterConfig] = useState<PosterConfig>(DEFAULT_POSTER_CONFIG);
  const [groupSettings, setGroupSettings] = useState<GroupBotSettings>(DEFAULT_GROUP_SETTINGS);
  const [botStatus, setBotStatus] = useState({
    tokenConfigured: false,
    miniAppUrl: `${window.location.origin}/?mode=miniapp`,
    webhookPath: '/api/telegram/webhook',
  });

  useEffect(() => {
    let active = true;
    async function hydrateFromServer() {
      try {
        const [ratesRes, statusRes] = await Promise.all([
          fetch('/api/rates'),
          fetch('/api/bot/status'),
        ]);
        if (active && ratesRes.ok) {
          const data = (await ratesRes.json()) as {
            rates?: CurrencyRate[];
            source?: 'live_market' | 'live_fx' | 'baseline';
          };
          if (data.rates && data.rates.length > 0) {
            setCurrencies(data.rates);
          }
          if (data.source) {
            setSyncSource(data.source);
          }
        }
        if (active && statusRes.ok) {
          const st = (await statusRes.json()) as {
            tokenConfigured: boolean;
            miniAppUrl: string;
            webhookPath: string;
          };
          setBotStatus({
            tokenConfigured: st.tokenConfigured,
            miniAppUrl: st.miniAppUrl.startsWith('http')
              ? st.miniAppUrl
              : `${window.location.origin}${st.miniAppUrl}`,
            webhookPath: st.webhookPath,
          });
        }
      } catch {
        // Fallback to deterministic seed data cleanly
      }
    }
    hydrateFromServer();
    return () => {
      active = false;
    };
  }, []);

  const handleRefreshRates = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/rates/refresh', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as {
          rates?: CurrencyRate[];
          source?: 'live_market' | 'live_fx' | 'baseline';
        };
        if (data.rates && data.rates.length > 0) {
          setCurrencies(data.rates);
        }
        if (data.source) {
          setSyncSource(data.source);
        }
      }
    } catch {
      // Keep existing rates on network errors
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleUpdateCurrencyPrice = (code: string, newPrice: number) => {
    setCurrencies((prev) =>
      prev.map((item) => {
        if (item.code !== code) return item;
        const spread = Math.max(40, Math.round((newPrice * 0.004) / 10) * 10);
        return {
          ...item,
          priceToman: newPrice,
          buyToman: Math.max(100, newPrice - spread),
          sellToman: newPrice + spread,
          high24h: Math.max(item.high24h, newPrice),
          low24h: Math.min(item.low24h, newPrice),
        };
      }),
    );
  };

  // Dedicated Telegram Mini App route (`/?mode=miniapp`) for running directly inside Telegram
  if (isStandaloneMiniApp) {
    return (
      <TelegramMiniApp
        currencies={currencies}
        posterConfig={posterConfig}
        initialCurrencyCode={urlCurrency}
        standalone
        isRefreshing={isRefreshing}
        onRefreshRates={handleRefreshRates}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];
  const topMarketStrip = currencies.slice(0, 4);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar Navigation (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-l border-slate-200">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <img
            src={STARARZ_LOGO_URL}
            alt="StarArz"
            className="w-8 h-6 object-contain shrink-0"
          />
          <span className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            ارزنگار
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="ناوبری اصلی">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-sky-50 text-sky-800 font-bold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quiet Sidebar Summary */}
        <div className="p-4 border-t border-slate-200 space-y-2.5 text-xs">
          <div className="font-semibold text-slate-800">نرخ‌های مرجع</div>
          <div className="space-y-1.5 tabular-nums">
            {topMarketStrip.map((c) => (
              <div key={c.code} className="flex items-center justify-between text-slate-600">
                <span>{c.nameFa}</span>
                <span className="font-semibold text-slate-900">{formatToman(c.priceToman)}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] bg-white h-full border-l border-slate-200 flex flex-col shadow-xl">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-extrabold text-slate-900">ارزنگار</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="بستن منو"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <nav className="p-3 space-y-1" aria-label="منوی موبایل">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-50 text-sky-800 font-bold'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
          <button
            type="button"
            aria-label="بستن پس‌زمینه منو"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-950/40"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Header Contract */}
        <header className="h-16 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="باز کردن منوی ناوبری"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <h1 className="text-sm font-semibold text-slate-700 truncate">
              {activeNav.breadcrumb}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setMiniAppModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AppWindow className="w-3.5 h-3.5" aria-hidden="true" />
            <span>پیش‌نمایش مینی‌اپ تلگرام</span>
          </button>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {/* Compact Top Market Strip (Unboxed clean hairline divider grid) */}
          <section
            aria-label="خلاصه نرخ‌های شاخص بازار"
            className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200"
          >
            {topMarketStrip.map((item) => {
              const isUp = item.changePercent >= 0;
              return (
                <div key={item.code} className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 truncate">
                      {item.nameFa} · {item.code}
                    </div>
                    <div className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                      {formatToman(item.priceToman)}
                      <span className="text-[11px] font-medium text-slate-500 mr-1">تومان</span>
                    </div>
                  </div>
                  <div
                    className={`text-xs font-bold tabular-nums whitespace-nowrap shrink-0 ${
                      isUp ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {isUp ? '▲' : '▼'} {formatPercentFa(item.changePercent)}
                  </div>
                </div>
              );
            })}
          </section>

          {/* Active Workspace View */}
          {activeView === 'simulator' && (
            <TelegramSimulator
              currencies={currencies}
              posterConfig={posterConfig}
              groupSettings={groupSettings}
              onSelectCurrencyForStudio={setSelectedStudioCurrency}
              onToggleMiniApp={(enabled) =>
                setGroupSettings((prev) => ({ ...prev, includeMiniAppButton: enabled }))
              }
            />
          )}

          {activeView === 'poster' && (
            <PosterStudio
              currencies={currencies}
              selectedCurrencyCode={selectedStudioCurrency}
              onSelectCurrency={setSelectedStudioCurrency}
              posterConfig={posterConfig}
              onUpdatePosterConfig={setPosterConfig}
            />
          )}

          {activeView === 'python' && (
            <PythonCodeStudio
              currencies={currencies}
              posterConfig={posterConfig}
              groupSettings={groupSettings}
              botStatus={botStatus}
            />
          )}

          {activeView === 'rates' && (
            <RatesAndRulesPanel
              currencies={currencies}
              syncSource={syncSource}
              isRefreshing={isRefreshing}
              onRefreshRates={handleRefreshRates}
              onUpdateCurrencyPrice={handleUpdateCurrencyPrice}
              groupSettings={groupSettings}
              onUpdateGroupSettings={setGroupSettings}
            />
          )}
        </main>
      </div>

      {/* Standalone Mini App Modal Preview */}
      {miniAppModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="پیش‌نمایش مینی‌اپ تلگرام"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm h-[640px] max-h-[90vh] rounded-2xl overflow-hidden shadow-2xl border border-slate-200 bg-slate-50">
            <TelegramMiniApp
              currencies={currencies}
              posterConfig={posterConfig}
              initialCurrencyCode={selectedStudioCurrency}
              isRefreshing={isRefreshing}
              onRefreshRates={handleRefreshRates}
              onClose={() => setMiniAppModalOpen(false)}
              onSendToChat={() => {
                setMiniAppModalOpen(false);
                setActiveView('simulator');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
