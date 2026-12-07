import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Terminal } from 'lucide-react';
import { CurrencyRate, GroupBotSettings, PosterConfig } from '../lib/currencyData';
import {
  STARARZ_QUICK_INSTALL_CMD,
  STARARZ_QUICK_UPDATE_CMD,
  STARARZ_REPO_URL,
  generateLinuxInstallerScript,
  generateLinuxUpdaterScript,
  generatePosterPythonScript,
  generateReadmeMarkdown,
  generateRequirementsTxt,
  generateTelegramBotPythonScript,
} from '../lib/pythonGenerator';

interface PythonCodeStudioProps {
  currencies: CurrencyRate[];
  posterConfig: PosterConfig;
  groupSettings: GroupBotSettings;
  botStatus: {
    tokenConfigured: boolean;
    miniAppUrl: string;
    webhookPath: string;
  };
}

type CodeTabId = 'installer' | 'updater' | 'readme' | 'poster' | 'bot' | 'requirements' | 'guide';

export const PythonCodeStudio: React.FC<PythonCodeStudioProps> = ({
  currencies,
  posterConfig,
  groupSettings,
  botStatus,
}) => {
  const [activeTab, setActiveTab] = useState<CodeTabId>('installer');
  const [copiedTab, setCopiedTab] = useState<CodeTabId | null>(null);
  const [copiedQuickCmd, setCopiedQuickCmd] = useState<boolean>(false);
  const [copiedUpdateCmd, setCopiedUpdateCmd] = useState<boolean>(false);

  const installerCode = useMemo(() => generateLinuxInstallerScript(posterConfig), [posterConfig]);
  const updaterCode = useMemo(() => generateLinuxUpdaterScript(), []);
  const readmeCode = useMemo(() => generateReadmeMarkdown(posterConfig), [posterConfig]);
  const posterCode = useMemo(() => generatePosterPythonScript(posterConfig), [posterConfig]);
  const botCode = useMemo(
    () => generateTelegramBotPythonScript(posterConfig, groupSettings, currencies),
    [posterConfig, groupSettings, currencies],
  );
  const requirementsCode = useMemo(() => generateRequirementsTxt(), []);

  const currentFile = useMemo(() => {
    switch (activeTab) {
      case 'installer':
        return { filename: 'install.sh', pathLabel: 'install.sh', langLabel: 'UTF-8 · Bash (Ubuntu / Debian / RHEL)', content: installerCode };
      case 'updater':
        return { filename: 'update.sh', pathLabel: 'update.sh', langLabel: 'UTF-8 · Bash (OpenSSL Tarball Fallback)', content: updaterCode };
      case 'readme':
        return { filename: 'README.md', pathLabel: 'README.md', langLabel: 'UTF-8 · Markdown (GitHub)', content: readmeCode };
      case 'poster':
        return { filename: 'poster_generator.py', pathLabel: 'bot-python/poster_generator.py', langLabel: 'UTF-8 · Python 3.11+', content: posterCode };
      case 'bot':
        return { filename: 'bot.py', pathLabel: 'bot-python/bot.py', langLabel: 'UTF-8 · Python 3.11+', content: botCode };
      default:
        return { filename: 'requirements.txt', pathLabel: 'bot-python/requirements.txt', langLabel: 'UTF-8 · Pip Requirements', content: requirementsCode };
    }
  }, [activeTab, installerCode, updaterCode, readmeCode, posterCode, botCode, requirementsCode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentFile.content);
    } catch {
      // ignore clipboard errors in restricted frames
    }
    setCopiedTab(activeTab);
    setTimeout(() => setCopiedTab(null), 1800);
  };

  const handleCopyQuickCommand = async () => {
    try {
      await navigator.clipboard.writeText(STARARZ_QUICK_INSTALL_CMD);
    } catch {
      // ignore clipboard errors in restricted frames
    }
    setCopiedQuickCmd(true);
    setTimeout(() => setCopiedQuickCmd(false), 1800);
  };

  const handleCopyUpdateCommand = async () => {
    try {
      await navigator.clipboard.writeText(STARARZ_QUICK_UPDATE_CMD);
    } catch {
      // ignore clipboard errors in restricted frames
    }
    setCopiedUpdateCmd(true);
    setTimeout(() => setCopiedUpdateCmd(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([currentFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = currentFile.filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Quick One-Line Linux Installer Banner */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              نصب سریع یک‌خطی روی لینوکس (دستور منودار <span dir="ltr" className="font-mono text-sky-700">stararz</span>)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              مخزن گیت‌هاب:{' '}
              <span dir="ltr" className="font-mono text-slate-700 inline-block">
                {STARARZ_REPO_URL}
              </span>{' '}
              · نصب خودکار پایتون، Pillow، فونت فارسی وزیرمتن، سرویس systemd و منوی تعاملی
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyQuickCommand}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedQuickCmd ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>دستور نصب کپی شد</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>کپی دستور نصب لینوکس</span>
              </>
            )}
          </button>
        </div>

        <pre
          dir="ltr"
          data-testid="quick-install-command"
          className="px-4 py-3 rounded-xl bg-slate-950 text-emerald-300 font-mono text-xs overflow-x-auto"
        >
          <code>{STARARZ_QUICK_INSTALL_CMD}</code>
        </pre>

        {/* Quick One-Line Updater (Bypasses Ubuntu Git/GnuTLS Handshake Errors) */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                بروزرسانی سریع یک‌خطی (<span dir="ltr" className="font-mono text-emerald-700">update.sh</span> — رفع خطای Git / GnuTLS)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                جایگزین سریع گزینه ۷ در صورت خطای <span dir="ltr" className="font-mono text-slate-700">gnutls_handshake() failed</span> · دریافت امن با OpenSSL و حفظ کامل <span dir="ltr" className="font-mono">.env</span> و <span dir="ltr" className="font-mono">.venv</span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyUpdateCommand}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedUpdateCmd ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>لینک آپدیت کپی شد</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>کپی دستور آپدیت سریع</span>
                </>
              )}
            </button>
          </div>
          <pre
            dir="ltr"
            data-testid="quick-update-command"
            className="px-4 py-3 rounded-xl bg-slate-950 text-sky-300 font-mono text-xs overflow-x-auto"
          >
            <code>{STARARZ_QUICK_UPDATE_CMD}</code>
          </pre>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span>اجرای منوی تعاملی پس از نصب: <strong dir="ltr" className="font-mono text-slate-800">stararz</strong></span>
          <span aria-hidden="true">·</span>
          <span>مشخصات مینی‌اپ برای aaPanel / cPanel: <strong dir="ltr" className="font-mono text-sky-700">stararz panel</strong></span>
          <span aria-hidden="true">·</span>
          <span>خاموش/روشن مینی‌اپ: <span dir="ltr" className="font-mono text-slate-700">stararz miniapp on / off</span></span>
        </div>
      </section>

      {/* Main Code & Docs Studio */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              فایل‌های پروژه StarArz (اسکریپت نصب لینوکس، README و سورس پایتون Pillow)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              هماهنگ‌شده با ابعاد پوستر ({posterConfig.width}×{posterConfig.height})، فونت فارسی ({posterConfig.fontFamilyName}) و قوانین گروه شما.
            </p>
          </div>

          {activeTab !== 'guide' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedTab === activeTab ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>کپی شد</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>کپی کد</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>دانلود {currentFile.filename}</span>
              </button>
            </div>
          )}
        </div>

        {/* Segmented File Switcher */}
        <div
          className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto thin-scrollbar"
          role="tablist"
          aria-label="فایل‌های پروژه و نصب"
        >
          {[
            { id: 'installer' as const, label: 'install.sh (نصب‌کننده لینوکس stararz)' },
            { id: 'updater' as const, label: 'update.sh (آپدیت سریع بدون خطای Git)' },
            { id: 'readme' as const, label: 'README.md (گیت‌هاب)' },
            { id: 'poster' as const, label: 'poster_generator.py (Pillow فارسی)' },
            { id: 'bot' as const, label: 'bot.py (ربات + مینی‌اپ + گروه)' },
            { id: 'requirements' as const, label: 'requirements.txt' },
            { id: 'guide' as const, label: 'راهنمای پنل مینی‌اپ (aaPanel / cPanel)' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 border border-slate-200 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Code Viewer or Setup Guide */}
        {activeTab === 'guide' ? (
          <div className="p-6 space-y-6 text-xs leading-6 text-slate-700">
            {/* Exact Paths & Code Type Summary Table */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  مشخصات و مسیر فایل‌های مینی‌اپ روی سرور (قابل مشاهده در ترمینال با <span dir="ltr" className="font-mono text-sky-700">stararz panel</span>)
                </h4>
                <span dir="ltr" className="font-mono text-[11px] font-semibold text-emerald-700">
                  Python 3 · WSGI + HTTP
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                  <span className="text-slate-500">نوع کد / فریم‌ورک:</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900">Python 3 WSGI (Standard)</span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                  <span className="text-slate-500">مسیر پوشه کد مینی‌اپ:</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900">/opt/stararz/bot-python</span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                  <span className="text-slate-500">فایل اصلی (HTTP + WSGI):</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900">miniapp_server.py</span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                  <span className="text-slate-500">فایل شروع cPanel (Passenger):</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900">passenger_wsgi.py</span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                  <span className="text-slate-500">نقطه ورود (Entry Point):</span>
                  <span dir="ltr" className="font-mono font-semibold text-sky-700">application</span>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 pb-1.5">
                  <span className="text-slate-500">پورت سرویس داخلی / پیش‌نیاز:</span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-900">127.0.0.1:8080 · pip install httpx</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* aaPanel Guide */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <h4 className="text-sm font-bold text-slate-900">۱. تنظیم مینی‌اپ در aaPanel (دو روش آماده)</h4>
                <div className="space-y-2">
                  <p className="font-semibold text-sky-800">روش اول — Reverse Proxy (ساده‌ترین و پیشنهادی):</p>
                  <ol className="space-y-1.5 list-decimal list-inside">
                    <li>
                      در سرور دستور <span dir="ltr" className="font-mono text-slate-900">systemctl enable --now stararz-miniapp</span> را بزنید تا مینی‌اپ روی پورت <span dir="ltr" className="font-mono">127.0.0.1:8080</span> فعال شود.
                    </li>
                    <li>
                      در aaPanel به <span className="font-semibold">Website → Add Site</span> بروید، دامنه را بسازید و <span className="font-semibold">SSL (Let&apos;s Encrypt)</span> را روشن کنید.
                    </li>
                    <li>
                      وارد <span className="font-semibold">Reverse Proxy → Add Reverse Proxy</span> شوید و وارد کنید:
                      <span dir="ltr" className="block mt-1 font-mono bg-slate-950 text-emerald-300 rounded-lg px-3 py-2 text-[11px]">
                        Target URL: http://127.0.0.1:8080 | Sent Domain: $host | Dir: /
                      </span>
                    </li>
                  </ol>
                </div>
                <div className="pt-2 border-t border-slate-100 space-y-1">
                  <p className="font-semibold text-slate-900">روش دوم — Python Project Manager در aaPanel:</p>
                  <p>
                    نوع پروژه: <span dir="ltr" className="font-mono">Python WSGI (Gunicorn/uWSGI)</span> · مسیر:{' '}
                    <span dir="ltr" className="font-mono">/opt/stararz/bot-python</span> · فایل اجرا:{' '}
                    <span dir="ltr" className="font-mono">miniapp_server.py</span> · نقطه ورود:{' '}
                    <span dir="ltr" className="font-mono">miniapp_server:application</span> · پورت <span dir="ltr" className="font-mono">8080</span>.
                  </p>
                </div>
              </div>

              {/* cPanel & BotFather Guide */}
              <div className="space-y-4 rounded-xl border border-slate-200 p-4">
                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-slate-900">۲. تنظیم مینی‌اپ در cPanel (Setup Python App)</h4>
                  <ol className="space-y-1.5 list-decimal list-inside">
                    <li>
                      این ۵ فایل را در یک پوشه (مثلاً <span dir="ltr" className="font-mono">stararz-miniapp</span>) آپلود کنید:{' '}
                      <span dir="ltr" className="font-mono text-[11px]">miniapp_server.py, passenger_wsgi.py, market_catalog.py, market_fetcher.py, assets/stararz_logo.png</span>
                    </li>
                    <li>
                      در <span className="font-semibold">Setup Python App</span> مقدار <span dir="ltr" className="font-mono">Python 3.10+</span>، فایل شروع{' '}
                      <span dir="ltr" className="font-mono text-emerald-700 font-semibold">passenger_wsgi.py</span> و Entry Point را{' '}
                      <span dir="ltr" className="font-mono text-emerald-700 font-semibold">application</span> بگذارید و فقط{' '}
                      <span dir="ltr" className="font-mono">pip install httpx</span> بزنید (مینی‌اپ نیازی به Pillow یا توکن بات ندارد).
                    </li>
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <h4 className="text-sm font-bold text-slate-900">۳. نکات ضروری گروه‌های تلگرام (BotFather)</h4>
                  <ul className="space-y-1.5 list-disc list-inside">
                    <li>
                      در <span dir="ltr" className="font-mono">@BotFather</span> دستور <span dir="ltr" className="font-mono">/setprivacy</span> را روی{' '}
                      <span dir="ltr" className="font-mono font-semibold">Disable</span> بگذارید (یا در گروه از دستور <span dir="ltr" className="font-mono">/arz دلار</span> استفاده کنید).
                    </li>
                    <li>
                      آدرس HTTPS نهایی مینی‌اپ را در گزینه ۲ منوی <span dir="ltr" className="font-mono">stararz</span> ثبت کنید (مقدار پیش‌فرض محیط فعلی:{' '}
                      <span dir="ltr" className="font-mono break-all">{botStatus.miniAppUrl}</span> | وضعیت توکن:{' '}
                      {botStatus.tokenConfigured ? 'فعال' : 'تنظیم‌نشده'}).
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="relative bg-[#0B1220] text-slate-100">
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-800 text-[11px] font-mono text-slate-400">
              <span dir="ltr" className="inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                {currentFile.pathLabel}
              </span>
              <span dir="ltr">{currentFile.langLabel}</span>
            </div>
            <pre
              dir={activeTab === 'readme' ? 'rtl' : 'ltr'}
              data-testid="python-code-viewer"
              className={`p-5 overflow-x-auto max-h-[560px] thin-scrollbar text-[12.5px] leading-6 text-slate-100 ${
                activeTab === 'readme' ? 'font-sans whitespace-pre-wrap' : 'font-mono'
              }`}
            >
              <code>{currentFile.content}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
