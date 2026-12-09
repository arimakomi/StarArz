import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Check,
  Copy,
  CornerUpLeft,
  Keyboard,
  RefreshCw,
  Send,
  Share2,
  Users,
  MessageSquare,
  Power,
} from 'lucide-react';
import {
  CurrencyCategory,
  CurrencyRate,
  GroupBotSettings,
  PosterConfig,
  getTehranJalaliStamp,
  toPersianDigits,
} from '../lib/currencyData';
import {
  BotMessagePayload,
  MAIN_REPLY_KEYBOARD,
  TelegramInlineButton,
  buildCategoryMenuPayload,
  buildCurrencyCaption,
  buildCurrencyInlineKeyboard,
  buildGroupHelpPayload,
  buildMarketBoardPayload,
  buildWelcomePayload,
  checkGroupCooldown,
  detectCurrencyFromMessage,
} from '../lib/botEngine';
import { CurrencyPosterCanvas } from './CurrencyPosterCanvas';
import { TelegramMiniApp } from './TelegramMiniApp';

interface TelegramSimulatorProps {
  currencies: CurrencyRate[];
  posterConfig: PosterConfig;
  groupSettings: GroupBotSettings;
  onSelectCurrencyForStudio: (code: string) => void;
  onToggleMiniApp?: (enabled: boolean) => void;
}

type ChatRoom = 'private' | 'group';

const GROUP_QUICK_PROMPTS = [
  'بچه‌ها دلار امروز چنده؟',
  'یورو',
  'طلا ۱۸',
  'سکه امامی',
  'تتر',
  'درهم امارات',
];

export const TelegramSimulator: React.FC<TelegramSimulatorProps> = ({
  currencies,
  posterConfig,
  groupSettings,
  onSelectCurrencyForStudio,
  onToggleMiniApp,
}) => {
  const [activeRoom, setActiveRoom] = useState<ChatRoom>('private');
  const [inputValue, setInputValue] = useState<string>('');
  const [showReplyKeyboard, setShowReplyKeyboard] = useState<boolean>(true);
  const [miniAppOpen, setMiniAppOpen] = useState<boolean>(false);
  const [miniAppCurrency, setMiniAppCurrency] = useState<string>('USD');
  const [toastText, setToastText] = useState<string | null>(null);
  const [groupCooldownMap, setGroupCooldownMap] = useState<Record<string, number>>({});

  const initialTime = getTehranJalaliStamp().timeFa;

  const [privateMessages, setPrivateMessages] = useState<BotMessagePayload[]>(() => [
    buildWelcomePayload(posterConfig, initialTime),
  ]);

  const [groupMessages, setGroupMessages] = useState<BotMessagePayload[]>(() => {
    const usd = currencies[0];
    return [
      {
        id: 'grp-seed-1',
        sender: 'group_member',
        senderName: 'مهدی کریمی',
        text: 'سلام دوستان، بازار فردوسی باز شده؟ قیمت دلار الان چنده؟',
        timestamp: initialTime,
      },
      {
        id: 'grp-seed-2',
        sender: 'bot',
        senderName: 'ارزنگار',
        replyToSender: 'مهدی کریمی',
        replyToText: 'سلام دوستان، بازار فردوسی باز شده؟ قیمت دلار الان چنده؟',
        posterCurrencyCode: usd.code,
        text: buildCurrencyCaption(usd, posterConfig, true),
        timestamp: initialTime,
        inlineKeyboard: buildCurrencyInlineKeyboard(usd, groupSettings, true),
      },
    ];
  });

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const activeMessages = activeRoom === 'private' ? privateMessages : groupMessages;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, activeRoom]);

  useEffect(() => {
    if (!groupSettings.includeMiniAppButton && miniAppOpen) {
      setMiniAppOpen(false);
    }
  }, [groupSettings.includeMiniAppButton, miniAppOpen]);

  const handleToggleMiniAppState = (nextEnabled: boolean) => {
    onToggleMiniApp?.(nextEnabled);
    if (!nextEnabled) {
      setMiniAppOpen(false);
    }
    showToast(
      nextEnabled
        ? 'مینی‌اپ تلگرام فعال شد (دکمه‌های وب‌اپ و منوی چت نمایش داده می‌شوند).'
        : 'مینی‌اپ تلگرام خاموش شد (دکمه‌های وب‌اپ از منو و کیبورد حذف شدند).',
    );
  };

  const currencyByCode = useMemo(() => {
    const map = new Map<string, CurrencyRate>();
    for (const c of currencies) {
      map.set(c.code, c);
    }
    return map;
  }, [currencies]);

  const showToast = (msg: string) => {
    setToastText(msg);
    setTimeout(() => {
      setToastText((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const pushMessage = (room: ChatRoom, message: BotMessagePayload) => {
    if (room === 'private') {
      setPrivateMessages((prev) => [...prev, message]);
    } else {
      setGroupMessages((prev) => [...prev, message]);
    }
  };

  const sendCurrencyPosterReply = (
    room: ChatRoom,
    currency: CurrencyRate,
    replyContext?: { senderName: string; text: string },
  ) => {
    const isGroup = room === 'group';
    const nowTime = getTehranJalaliStamp().timeFa;
    onSelectCurrencyForStudio(currency.code);

    const botMsg: BotMessagePayload = {
      id: `bot-rate-${currency.code}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'bot',
      senderName: 'ارزنگار',
      posterCurrencyCode: currency.code,
      text: buildCurrencyCaption(currency, posterConfig, isGroup),
      timestamp: nowTime,
      replyToSender: isGroup && groupSettings.replyToMessage ? replyContext?.senderName : undefined,
      replyToText: isGroup && groupSettings.replyToMessage ? replyContext?.text : undefined,
      inlineKeyboard: buildCurrencyInlineKeyboard(currency, groupSettings, isGroup),
    };
    pushMessage(room, botMsg);
  };

  const handleUserSendText = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    const nowTime = getTehranJalaliStamp().timeFa;
    const isGroup = activeRoom === 'group';

    pushMessage(activeRoom, {
      id: `usr-${Date.now()}`,
      sender: 'user',
      senderName: 'شما',
      text: trimmed,
      timestamp: nowTime,
    });
    setInputValue('');

    // Check slash commands in private chat
    if (!isGroup && trimmed === '/start') {
      pushMessage('private', buildWelcomePayload(posterConfig, nowTime));
      return;
    }

    if (!isGroup && trimmed.toLowerCase().startsWith('/miniapp')) {
      const arg = trimmed.toLowerCase().replace('/miniapp', '').trim();
      if (arg === 'on' || arg === 'enable' || arg === 'فعال') {
        handleToggleMiniAppState(true);
        pushMessage('private', {
          id: `bot-miniapp-on-${Date.now()}`,
          sender: 'bot',
          senderName: 'ارزنگار',
          text: 'مینی‌اپ تلگرام فعال شد. دکمه‌های وب‌اپ و منوی پایین چت مجدداً فعال هستند.',
          timestamp: nowTime,
        });
        return;
      }
      if (arg === 'off' || arg === 'disable' || arg === 'خاموش') {
        handleToggleMiniAppState(false);
        pushMessage('private', {
          id: `bot-miniapp-off-${Date.now()}`,
          sender: 'bot',
          senderName: 'ارزنگار',
          text: 'مینی‌اپ تلگرام خاموش شد. دکمه‌های وب‌اپ از کیبورد، زیر پوسترها و منوی چت حذف شدند.',
          timestamp: nowTime,
        });
        return;
      }
      pushMessage('private', {
        id: `bot-miniapp-st-${Date.now()}`,
        sender: 'bot',
        senderName: 'ارزنگار',
        text: `وضعیت فعلی مینی‌اپ: ${groupSettings.includeMiniAppButton ? 'فعال' : 'خاموش'}\nبرای تغییر وضعیت ارسال کنید:\n/miniapp on\n/miniapp off`,
        timestamp: nowTime,
      });
      return;
    }

    // Detect currency keyword in natural Persian or English text (strict word & sentence intent)
    const match = detectCurrencyFromMessage(trimmed, currencies, groupSettings.customKeywords, {
      isGroup,
      strictSentenceMatching: groupSettings.strictGroupMatching,
    });

    if (match) {
      if (isGroup) {
        if (!groupSettings.enabledInGroups) {
          showToast('پاسخگویی خودکار ربات در گروه غیرفعال شده است.');
          return;
        }
        const cooldown = checkGroupCooldown(
          'demo-group-1',
          match.currency.code,
          groupSettings.cooldownSeconds,
          groupCooldownMap,
          Date.now(),
        );
        if (!cooldown.allowed) {
          showToast(
            `محافظ ضداسپم گروه: استعلام مجدد ${match.currency.nameFa} تا ${toPersianDigits(
              cooldown.remainingSeconds,
            )} ثانیه دیگر مجاز است.`,
          );
          return;
        }
        setGroupCooldownMap((prev) => ({
          ...prev,
          [`demo-group-1:${match.currency.code}`]: Date.now(),
        }));
      }

      sendCurrencyPosterReply(activeRoom, match.currency, {
        senderName: 'شما',
        text: trimmed,
      });
      return;
    }

    if (!isGroup) {
      pushMessage('private', {
        id: `bot-fallback-${Date.now()}`,
        sender: 'bot',
        senderName: 'ارزنگار',
        text: 'ارز مورد نظر شناسایی نشد. می‌توانید نام ارز (مثل دلار، یورو، پوند، درهم، طلا یا تتر) را ارسال کنید یا از دکمه‌های منو استفاده نمایید.',
        timestamp: nowTime,
      });
    }
  };

  const handleReplyButtonClick = (action: string, label: string) => {
    const nowTime = getTehranJalaliStamp().timeFa;
    if (action === 'webapp:open') {
      setMiniAppOpen(true);
      return;
    }

    pushMessage('private', {
      id: `usr-rk-${Date.now()}`,
      sender: 'user',
      senderName: 'شما',
      text: label,
      timestamp: nowTime,
    });

    if (action === 'menu:board') {
      pushMessage('private', buildMarketBoardPayload(currencies, posterConfig, nowTime));
      return;
    }
    if (action === 'menu:group_help') {
      pushMessage('private', buildGroupHelpPayload(posterConfig, nowTime));
      return;
    }
    if (action.startsWith('menu:')) {
      const cat = action.replace('menu:', '') as CurrencyCategory;
      pushMessage('private', buildCategoryMenuPayload(cat, currencies, nowTime));
    }
  };

  const handleInlineButtonClick = async (btn: TelegramInlineButton) => {
    const nowTime = getTehranJalaliStamp().timeFa;

    if (btn.type === 'copy_text' && btn.copyText) {
      try {
        await navigator.clipboard.writeText(btn.copyText);
      } catch {
        // fallback toast still displays
      }
      showToast('قیمت از طریق CopyTextButton در حافظه کپی شد.');
      return;
    }

    if (btn.type === 'web_app') {
      setMiniAppCurrency(btn.webAppAction || 'USD');
      setMiniAppOpen(true);
      return;
    }

    if (btn.type === 'switch_inline' && btn.inlineQuery) {
      setActiveRoom('group');
      setInputValue(btn.inlineQuery);
      showToast(`آماده ارسال استعلام «${btn.inlineQuery}» در گروه بازار ارز`);
      return;
    }

    if (btn.type === 'callback' && btn.callbackData) {
      if (btn.callbackData.startsWith('rate:')) {
        const code = btn.callbackData.slice(5);
        const target = currencyByCode.get(code);
        if (target) {
          sendCurrencyPosterReply(activeRoom, target);
        }
      } else if (btn.callbackData.startsWith('menu:')) {
        const cat = btn.callbackData.replace('menu:', '') as CurrencyCategory;
        pushMessage(activeRoom, buildCategoryMenuPayload(cat, currencies, nowTime));
      }
    }
  };

  const handleMiniAppSendData = (payload: { currencyCode: string; summary: string }) => {
    setMiniAppOpen(false);
    const nowTime = getTehranJalaliStamp().timeFa;
    pushMessage(activeRoom, {
      id: `usr-webapp-${Date.now()}`,
      sender: 'user',
      senderName: 'شما',
      text: payload.summary,
      timestamp: nowTime,
    });
    const target = currencyByCode.get(payload.currencyCode);
    if (target) {
      sendCurrencyPosterReply(activeRoom, target, {
        senderName: 'شما',
        text: payload.summary,
      });
    }
    showToast('داده مینی‌اپ (WebApp.sendData) با موفقیت به چت ارسال شد.');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Interactive Telegram Client Column */}
      <div className="xl:col-span-7 flex flex-col bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {/* Room Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg" role="tablist" aria-label="حالت چت تلگرام">
            <button
              type="button"
              role="tab"
              aria-selected={activeRoom === 'private'}
              onClick={() => setActiveRoom('private')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeRoom === 'private'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>پی‌وی ربات</span>
              <span dir="ltr" className="text-[11px] font-mono opacity-75">({posterConfig.channelHandle})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeRoom === 'group'}
              onClick={() => setActiveRoom('group')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeRoom === 'group'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>گروه بازار ارز (پاسخ خودکار)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-pressed={groupSettings.includeMiniAppButton}
              onClick={() => handleToggleMiniAppState(!groupSettings.includeMiniAppButton)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                groupSettings.includeMiniAppButton
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
              }`}
            >
              <Power className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{groupSettings.includeMiniAppButton ? 'مینی‌اپ: فعال' : 'مینی‌اپ: خاموش'}</span>
            </button>

            {groupSettings.includeMiniAppButton && (
              <button
                type="button"
                onClick={() => setMiniAppOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <AppWindow className="w-3.5 h-3.5" aria-hidden="true" />
                <span>اجرای مینی‌اپ</span>
              </button>
            )}
          </div>
        </div>

        {/* Telegram Chat Frame */}
        <div className="relative flex flex-col h-[710px] bg-[#E7EEF5]">
          {/* Chat Header */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-white border-b border-slate-200 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                {activeRoom === 'private' ? 'ارز' : 'گروه'}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  {activeRoom === 'private' ? 'ربات قیمت ارزنگار' : 'گروه تحلیل بازار ارز تهران'}
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  {activeRoom === 'private'
                    ? 'ربات رسمی نرخ لحظه‌ای و پوستر ارز'
                    : '۴۸۲ عضو · تشخیص خودکار ارز در گروه فعال است'}
                </p>
              </div>
            </div>
            <span dir="ltr" className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
              {activeRoom === 'group'
                ? groupSettings.enabledInGroups
                  ? `Cooldown ${groupSettings.cooldownSeconds}s`
                  : 'Group Paused'
                : 'Bot API 8.0'}
            </span>
          </div>

          {/* Toast Feedback Banner */}
          {toastText && (
            <div
              role="status"
              className="absolute top-16 left-4 right-4 z-20 flex items-center justify-center pointer-events-none"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900/95 rounded-lg shadow-lg">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>{toastText}</span>
              </div>
            </div>
          )}

          {/* Messages Stream */}
          <div
            data-testid={`chat-stream-${activeRoom}`}
            className="flex-1 overflow-y-auto thin-scrollbar px-3.5 py-4 space-y-3"
          >
            {activeMessages.map((msg) => {
              const isUser = msg.sender === 'user';
              const posterCurrency = msg.posterCurrencyCode
                ? currencyByCode.get(msg.posterCurrencyCode)
                : undefined;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[84%] rounded-2xl overflow-hidden border ${
                      isUser
                        ? 'bg-sky-600 text-white border-sky-600 rounded-tr-sm'
                        : 'bg-white text-slate-900 border-slate-200/90 rounded-tl-sm shadow-2xs'
                    }`}
                  >
                    {/* Sender label in group */}
                    {!isUser && activeRoom === 'group' && (
                      <div className="px-3 pt-2 pb-0.5 text-[11px] font-bold text-sky-700">
                        {msg.senderName}
                      </div>
                    )}

                    {/* Reply Quote in Group */}
                    {msg.replyToText && (
                      <div className="mx-2.5 mt-2 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px]">
                        <div className="flex items-center gap-1 font-semibold text-sky-700">
                          <CornerUpLeft className="w-3 h-3" aria-hidden="true" />
                          <span>{msg.replyToSender}</span>
                        </div>
                        <p className="text-slate-600 truncate mt-0.5">{msg.replyToText}</p>
                      </div>
                    )}

                    {/* Designed Currency Poster ABOVE Caption */}
                    {posterCurrency && (
                      <div className="p-2 pb-1 max-w-[390px]">
                        <CurrencyPosterCanvas
                          currency={posterCurrency}
                          config={posterConfig}
                          compact
                        />
                      </div>
                    )}

                    {/* Caption / Message Text */}
                    <div className="px-3 py-1.5 text-[11.5px] leading-5 whitespace-pre-line tabular-nums">
                      {msg.text}
                    </div>

                    <div
                      className={`px-3 pb-2 text-[10px] tabular-nums text-left ${
                        isUser ? 'text-sky-100' : 'text-slate-400'
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>

                  {/* Telegram Inline Keyboard Attached Directly Below Message */}
                  {msg.inlineKeyboard && msg.inlineKeyboard.length > 0 && (
                    <div className="mt-1.5 w-[92%] sm:w-[84%] space-y-1">
                      {msg.inlineKeyboard
                        .map((row) =>
                          groupSettings.includeMiniAppButton
                            ? row
                            : row.filter((btn) => btn.type !== 'web_app'),
                        )
                        .filter((row) => row.length > 0)
                        .map((row, rowIdx) => (
                          <div
                            key={`${msg.id}-row-${rowIdx}`}
                            className="grid gap-1"
                            style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
                          >
                            {row.map((btn, btnIdx) => (
                              <button
                                key={`${msg.id}-btn-${rowIdx}-${btnIdx}`}
                                type="button"
                                onClick={() => handleInlineButtonClick(btn)}
                                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer truncate ${
                                  btn.accent === 'primary'
                                    ? 'bg-sky-600 hover:bg-sky-700 text-white border-sky-600'
                                    : 'bg-white/95 hover:bg-slate-50 text-slate-800 border-slate-300/80'
                                }`}
                              >
                                {btn.type === 'copy_text' && (
                                  <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                                )}
                                {btn.type === 'web_app' && (
                                  <AppWindow className="w-3 h-3 shrink-0" aria-hidden="true" />
                                )}
                                {btn.type === 'switch_inline' && (
                                  <Share2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                )}
                                {btn.type === 'callback' && btn.callbackData?.startsWith('rate:') && (
                                  <RefreshCw className="w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
                                )}
                                <span className="truncate">{btn.text}</span>
                              </button>
                            ))}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={scrollEndRef} />
          </div>

          {/* Group Quick Trigger Prompts */}
          {activeRoom === 'group' && (
            <div className="px-3 py-2 bg-white/90 border-t border-slate-200 flex items-center gap-1.5 overflow-x-auto thin-scrollbar shrink-0">
              <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 ml-1">
                تست سریع گروه:
              </span>
              {GROUP_QUICK_PROMPTS.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => handleUserSendText(phrase)}
                  className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {phrase}
                </button>
              ))}
            </div>
          )}

          {/* Telegram Input Bar with MenuButtonWebApp */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleUserSendText(inputValue);
            }}
            className="flex items-center gap-2 px-3 py-2.5 bg-white border-t border-slate-200 shrink-0"
          >
            {activeRoom === 'private' && groupSettings.includeMiniAppButton && (
              <button
                type="button"
                onClick={() => setMiniAppOpen(true)}
                aria-label="باز کردن منو مینی‌اپ"
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <AppWindow className="w-3.5 h-3.5" aria-hidden="true" />
                <span>منو اپ</span>
              </button>
            )}

            <label htmlFor="telegram-chat-input" className="sr-only">
              پیام تلگرام
            </label>
            <input
              id="telegram-chat-input"
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                activeRoom === 'group'
                  ? 'نام ارز را در گروه بنویسید (مثلاً دلار، یورو، طلا، سکه...)'
                  : 'نام ارز را تایپ کنید (مثلاً دلار، درهم، پوند، تتر...)'
              }
              className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-100 border border-transparent focus:border-sky-500 focus:bg-white rounded-lg focus:outline-none"
            />

            {activeRoom === 'private' && (
              <button
                type="button"
                onClick={() => setShowReplyKeyboard((v) => !v)}
                aria-label="نمایش یا مخفی کردن کیبورد ربات"
                className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                  showReplyKeyboard
                    ? 'bg-slate-100 border-slate-300 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-900'
                }`}
              >
                <Keyboard className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="submit"
              aria-label="ارسال پیام"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-sky-600 hover:bg-sky-700 text-white transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {/* Persistent Private Reply Keyboard */}
          {activeRoom === 'private' && showReplyKeyboard && (
            <div className="p-1.5 bg-slate-100 border-t border-slate-200 space-y-1 shrink-0">
              {MAIN_REPLY_KEYBOARD.map((row) =>
                groupSettings.includeMiniAppButton ? row : row.filter((btn) => !btn.isWebApp),
              )
                .filter((row) => row.length > 0)
                .map((row, idx) => (
                  <div
                    key={`rk-row-${idx}`}
                    className="grid gap-1"
                    style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
                  >
                    {row.map((btn) => (
                      <button
                        key={btn.action}
                        type="button"
                        onClick={() => handleReplyButtonClick(btn.action, btn.text)}
                        className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-medium rounded-lg border transition-colors cursor-pointer truncate ${
                          btn.isWebApp
                            ? 'bg-sky-600 hover:bg-sky-700 text-white border-sky-600 font-semibold'
                            : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
                        }`}
                      >
                        {btn.isWebApp && <AppWindow className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                        <span className="truncate">{btn.text}</span>
                      </button>
                    ))}
                  </div>
                ))}
            </div>
          )}

          {/* Telegram Mini App Slide-Up Sheet Overlay */}
          {miniAppOpen && (
            <div className="absolute inset-0 z-30 bg-slate-950/45 flex flex-col justify-end">
              <div className="h-[92%] rounded-t-2xl overflow-hidden shadow-2xl border-t border-slate-200 bg-slate-50">
                <TelegramMiniApp
                  currencies={currencies}
                  posterConfig={posterConfig}
                  initialCurrencyCode={miniAppCurrency}
                  onClose={() => setMiniAppOpen(false)}
                  onSendToChat={handleMiniAppSendData}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Context Column: Architecture & Interactive Telegram Capabilities Guide */}
      <div className="xl:col-span-5 space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">چیدمان کامل بات و قابلیت‌های جدید تلگرام</h3>
            <p className="mt-1 text-xs leading-6 text-slate-600">
              تمام دکمه‌های پی‌وی، پاسخگویی خودکار گروه و المان‌های جدید Bot API 8.0 به‌صورت واقعی در شبیه‌ساز سمت راست و کد پایتون پیاده‌سازی شده‌اند.
            </p>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-3 flex items-start justify-between gap-4">
              <div>
                <p className="font-semibold text-slate-900">اجرای مینی‌اپ داخل تلگرام (WebAppInfo)</p>
                <p className="mt-0.5 text-slate-600 leading-5">
                  هر زمان می‌توانید مینی‌اپ را از اینجا، با دستور <span dir="ltr" className="font-mono">/miniapp on|off</span> در تلگرام یا گزینه ۱۰ منوی <span dir="ltr" className="font-mono">stararz</span> روشن یا خاموش کنید.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-pressed={groupSettings.includeMiniAppButton}
                  onClick={() => handleToggleMiniAppState(!groupSettings.includeMiniAppButton)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    groupSettings.includeMiniAppButton
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                      : 'text-slate-700 bg-slate-100 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {groupSettings.includeMiniAppButton ? 'خاموش کردن' : 'فعال کردن'}
                </button>
                {groupSettings.includeMiniAppButton && (
                  <button
                    type="button"
                    onClick={() => setMiniAppOpen(true)}
                    className="px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    آزمایش
                  </button>
                )}
              </div>
            </div>

            <div className="py-3 flex items-start justify-between gap-4">
              <div>
                <p className="font-semibold text-slate-900">دکمه کپی تک‌کلیکی (CopyTextButton)</p>
                <p className="mt-0.5 text-slate-600 leading-5">
                  زیر هر پوستر ارز، دکمه جدید CopyText تلگرام قرار دارد تا کاربر با یک لمس قیمت دقیق را بدون انتخاب دستی کپی کند.
                </p>
              </div>
              <span dir="ltr" className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                API 7.11+
              </span>
            </div>

            <div className="py-3 flex items-start justify-between gap-4">
              <div>
                <p className="font-semibold text-slate-900">تشخیص هوشمند نام ارز در گروه‌ها</p>
                <p className="mt-0.5 text-slate-600 leading-5">
                  کافیست کاربری در گروه بنویسد «دلار»، «یورو»، «طلا» یا حتی «بچه‌ها دلار چنده؟»؛ ربات با رعایت زمان ضداسپم روی همان پیام پوستر ریپلای می‌کند.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRoom('group')}
                className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                تست گروه
              </button>
            </div>

            <div className="py-3 flex items-start justify-between gap-4">
              <div>
                <p className="font-semibold text-slate-900">پوستر اختصاصی بالای هر پیام قیمت</p>
                <p className="mt-0.5 text-slate-600 leading-5">
                  هیچ قیمتی صرفاً متن ساده نیست؛ برای هر دسته (دلار، یورو، طلا، رمزارز) پوستر پایه اختصاصی با قیمت لحظه‌ای و تاریخ شمسی رندر می‌شود.
                </p>
              </div>
              <span dir="ltr" className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                {posterConfig.width}×{posterConfig.height}
              </span>
            </div>
          </div>
        </section>

        {/* Quick Currency Shortcuts */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">تست سریع ارسال پوستر ارزها</h3>
            <span className="text-xs text-slate-500">ارسال مستقیم در چت فعال</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {currencies
              .filter((c) => ['USD', 'EUR', 'GBP', 'AED', 'GOLD18', 'USDT'].includes(c.code))
              .map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => handleUserSendText(item.nameFa)}
                  className="px-3 py-2 text-right rounded-lg border border-slate-200 hover:border-sky-400 hover:bg-sky-50/40 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-slate-900 truncate">{item.nameFa}</div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">{item.code}</div>
                </button>
              ))}
          </div>
        </section>
      </div>
    </div>
  );
};
