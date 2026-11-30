import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Terminal } from 'lucide-react';
import { CurrencyRate, GroupBotSettings, PosterConfig } from '../lib/currencyData';
import {
  STARARZ_QUICK_INSTALL_CMD,
  STARARZ_REPO_URL,
  generateLinuxInstallerScript,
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

type CodeTabId = 'installer' | 'readme' | 'poster' | 'bot' | 'requirements' | 'guide';

export const PythonCodeStudio: React.FC<PythonCodeStudioProps> = ({
  currencies,
  posterConfig,
  groupSettings,
  botStatus,
}) => {
  const [activeTab, setActiveTab] = useState<CodeTabId>('installer');
  const [copiedTab, setCopiedTab] = useState<CodeTabId | null>(null);
  const [copiedQuickCmd, setCopiedQuickCmd] = useState<boolean>(false);

  const installerCode = useMemo(() => generateLinuxInstallerScript(posterConfig), [posterConfig]);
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
      case 'readme':
        return { filename: 'README.md', pathLabel: 'README.md', langLabel: 'UTF-8 · Markdown (GitHub)', content: readmeCode };
      case 'poster':
        return { filename: 'poster_generator.py', pathLabel: 'bot-python/poster_generator.py', langLabel: 'UTF-8 · Python 3.11+', content: posterCode };
      case 'bot':
        return { filename: 'bot.py', pathLabel: 'bot-python/bot.py', langLabel: 'UTF-8 · Python 3.11+', content: botCode };
      default:
        return { filename: 'requirements.txt', pathLabel: 'bot-python/requirements.txt', langLabel: 'UTF-8 · Pip Requirements', content: requirementsCode };
    }
  }, [activeTab, installerCode, readmeCode, posterCode, botCode, requirementsCode]);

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

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span>اجرای منوی تعاملی پس از نصب: <strong dir="ltr" className="font-mono text-slate-800">stararz</strong></span>
          <span aria-hidden="true">·</span>
          <span>دستورات سریع: <span dir="ltr" className="font-mono text-slate-700">stararz start / stop / restart / logs / update</span></span>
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
            { id: 'readme' as const, label: 'README.md (گیت‌هاب)' },
            { id: 'poster' as const, label: 'poster_generator.py (Pillow فارسی)' },
            { id: 'bot' as const, label: 'bot.py (ربات + مینی‌اپ + گروه)' },
            { id: 'requirements' as const, label: 'requirements.txt' },
            { id: 'guide' as const, label: 'راهنمای BotFather' },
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
          <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs leading-6 text-slate-700">
            <div className="space-y-4">
              <h4 className="text-sm font-bold text-slate-900">۱. نصب خودکار با منوی stararz روی سرور لینوکس</h4>
              <pre
                dir="ltr"
                className="p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-[12px] overflow-x-auto leading-6"
              >
{`${STARARZ_QUICK_INSTALL_CMD}

# پس از نصب، هر زمان خواستید منوی مدیریت را باز کنید:
stararz`}
              </pre>
              <p>
                اسکریپت <span dir="ltr" className="font-mono text-slate-900">install.sh</span> تمام پیش‌نیازهای سیستم، محیط مجازی پایتون، کتابخانه Pillow، فونت فارسی وزیرمتن و سرویس <span dir="ltr" className="font-mono text-slate-900">systemd</span> را به‌صورت خودکار نصب و فایل <span dir="ltr" className="font-mono text-slate-900">.env</span> را با سطح دسترسی امن <span dir="ltr" className="font-mono text-slate-900">600</span> ذخیره می‌کند.
              </p>
            </div>

            <div className="space-y-4">
              <h4 className="text-sm font-bold text-slate-900">۲. تنظیمات ضروری در BotFather برای گروه و مینی‌اپ</h4>
              <ol className="space-y-2.5 list-decimal list-inside">
                <li>
                  <span className="font-semibold text-slate-900">فعال‌سازی خواندن پیام‌های گروه:</span> در{' '}
                  <span dir="ltr" className="font-mono inline-block">@BotFather</span> دستور{' '}
                  <span dir="ltr" className="font-mono inline-block">/setprivacy</span> را بزنید و وضعیت را روی{' '}
                  <span dir="ltr" className="font-mono inline-block">Disable</span> قرار دهید تا ربات کلمات «دلار» و «یورو» را در گروه‌ها تشخیص دهد.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">اتصال المان تعاملی (Mini App):</span> دستور{' '}
                  <span dir="ltr" className="font-mono inline-block">/setmenubutton</span> را بزنید و آدرس مینی‌اپ (
                  <span dir="ltr" className="font-mono break-all">{botStatus.miniAppUrl}</span>) را وارد کنید.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">اجرای مستقیم وبهوک روی همین سرور:</span> در تنظیمات محیطی (Secrets) متغیر{' '}
                  <span dir="ltr" className="font-mono inline-block">TELEGRAM_BOT_TOKEN</span> را ثبت کنید (وضعیت فعلی:{' '}
                  {botStatus.tokenConfigured ? 'توکن روی سرور فعال است' : 'در انتظار ثبت توکن در Secrets'}).
                </li>
              </ol>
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
