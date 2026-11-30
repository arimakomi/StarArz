import {
  CurrencyCategory,
  CurrencyRate,
  GroupBotSettings,
  PosterConfig,
  formatPercentFa,
  formatToman,
  getTehranJalaliStamp,
  toPersianDigits,
} from './currencyData';

export type InlineButtonType = 'callback' | 'copy_text' | 'web_app' | 'switch_inline';

export interface TelegramInlineButton {
  text: string;
  type: InlineButtonType;
  callbackData?: string;
  copyText?: string;
  webAppAction?: string;
  inlineQuery?: string;
  accent?: 'primary' | 'default';
}

export interface TelegramReplyButton {
  text: string;
  action: string;
  isWebApp?: boolean;
}

export interface BotMessagePayload {
  id: string;
  sender: 'bot' | 'user' | 'group_member';
  senderName: string;
  text: string;
  timestamp: string;
  replyToText?: string;
  replyToSender?: string;
  posterCurrencyCode?: string;
  inlineKeyboard?: TelegramInlineButton[][];
  messageEffectLabel?: string;
  isCooldownNotice?: boolean;
}

export interface KeywordMatchResult {
  currency: CurrencyRate;
  matchedKeyword: string;
}

export const MAIN_REPLY_KEYBOARD: TelegramReplyButton[][] = [
  [
    { text: 'نرخ دلار و ارزهای اصلی', action: 'menu:popular' },
    { text: 'ارزهای بین‌المللی', action: 'menu:fiat' },
  ],
  [
    { text: 'طلا و سکه امامی', action: 'menu:gold' },
    { text: 'تتر و رمزارزها', action: 'menu:crypto' },
  ],
  [
    { text: 'اجرای مینی‌اپ نرخ‌سنج و مبدل', action: 'webapp:open', isWebApp: true },
  ],
  [
    { text: 'تابلو کامل قیمت‌ها', action: 'menu:board' },
    { text: 'راهنمای نصب در گروه', action: 'menu:group_help' },
  ],
];

export function normalizePersianText(input: string): string {
  return input
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/\u200c/g, ' ')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectCurrencyFromMessage(
  rawText: string,
  currencies: CurrencyRate[],
  customKeywords: Record<string, string[]> = {},
): KeywordMatchResult | null {
  const normalized = normalizePersianText(rawText);
  if (!normalized) {
    return null;
  }

  // Sort candidate keywords by descending length so specific phrases
  // ("دلار کانادا", "طلا 18") match before generic ones ("دلار", "طلا").
  const candidates: Array<{ currency: CurrencyRate; keyword: string; normKeyword: string }> = [];

  for (const currency of currencies) {
    const merged = [
      ...currency.keywords,
      ...(customKeywords[currency.code] ?? []),
      currency.code,
      currency.nameFa,
    ];

    for (const kw of merged) {
      const normKeyword = normalizePersianText(kw);
      if (normKeyword.length >= 2) {
        candidates.push({ currency, keyword: kw, normKeyword });
      }
    }
  }

  candidates.sort((a, b) => b.normKeyword.length - a.normKeyword.length);

  const paddedMessage = ` ${normalized} `;
  for (const item of candidates) {
    if (
      normalized === item.normKeyword ||
      paddedMessage.includes(` ${item.normKeyword} `) ||
      (item.normKeyword.length >= 3 && normalized.includes(item.normKeyword))
    ) {
      return {
        currency: item.currency,
        matchedKeyword: item.keyword,
      };
    }
  }

  return null;
}

export function checkGroupCooldown(
  chatId: string,
  currencyCode: string,
  cooldownSeconds: number,
  lastRepliedMap: Record<string, number>,
  nowMs: number = Date.now(),
): { allowed: boolean; remainingSeconds: number } {
  if (cooldownSeconds <= 0) {
    return { allowed: true, remainingSeconds: 0 };
  }
  const key = `${chatId}:${currencyCode}`;
  const lastTs = lastRepliedMap[key];
  if (!lastTs) {
    return { allowed: true, remainingSeconds: 0 };
  }
  const elapsedSec = (nowMs - lastTs) / 1000;
  if (elapsedSec >= cooldownSeconds) {
    return { allowed: true, remainingSeconds: 0 };
  }
  return {
    allowed: false,
    remainingSeconds: Math.ceil(cooldownSeconds - elapsedSec),
  };
}

export function buildCurrencyCaption(
  currency: CurrencyRate,
  posterConfig: PosterConfig,
  isGroup: boolean,
): string {
  const { dateFa, timeFa } = getTehranJalaliStamp();
  const trendText =
    currency.changePercent > 0
      ? `صعودی (${formatPercentFa(currency.changePercent)})`
      : currency.changePercent < 0
        ? `نزولی (${formatPercentFa(currency.changePercent)})`
        : 'بدون تغییر (۰٪)';

  const lines = [
    `${currency.nameFa} (${currency.code})`,
    `قیمت لحظه‌ای: ${formatToman(currency.priceToman)} ${currency.unitLabelFa}`,
    `خرید صرافی: ${formatToman(currency.buyToman)}  |  فروش: ${formatToman(currency.sellToman)}`,
    `تغییر ۲۴ ساعته: ${trendText}`,
    `بازه امروز: کف ${formatToman(currency.low24h)} تا سقف ${formatToman(currency.high24h)}`,
    `بروزرسانی: ${dateFa} ساعت ${timeFa} · ${posterConfig.channelHandle}`,
  ];

  if (isGroup) {
    lines.push('برای استعلام ارز دیگر، کافیست نام آن (مثلاً یورو، درهم، طلا یا تتر) را در گروه ارسال کنید.');
  }

  return lines.join('\n');
}

export function buildCurrencyInlineKeyboard(
  currency: CurrencyRate,
  settings: GroupBotSettings,
  isGroup: boolean,
): TelegramInlineButton[][] {
  const rows: TelegramInlineButton[][] = [];

  const firstRow: TelegramInlineButton[] = [];
  if (!isGroup || settings.includeRefreshButton) {
    firstRow.push({
      text: 'بروزرسانی لحظه‌ای',
      type: 'callback',
      callbackData: `rate:${currency.code}`,
    });
  }
  if (!isGroup || settings.includeCopyButton) {
    firstRow.push({
      text: 'کپی قیمت (CopyText)',
      type: 'copy_text',
      copyText: `${currency.nameFa}: ${formatToman(currency.priceToman)} ${currency.unitLabelFa}`,
    });
  }
  if (firstRow.length > 0) {
    rows.push(firstRow);
  }

  if (!isGroup || settings.includeMiniAppButton) {
    rows.push([
      {
        text: `اجرای مینی‌اپ نرخ‌سنج و مبدل ${currency.nameFa}`,
        type: 'web_app',
        webAppAction: currency.code,
        accent: 'primary',
      },
    ]);
  }

  if (!isGroup) {
    rows.push([
      {
        text: 'ارسال این نرخ در گروه (Inline)',
        type: 'switch_inline',
        inlineQuery: currency.nameFa,
      },
      {
        text: 'بازگشت به فهرست ارزها',
        type: 'callback',
        callbackData: 'menu:popular',
      },
    ]);
  }

  return rows;
}

export function buildCategoryMenuPayload(
  category: CurrencyCategory,
  currencies: CurrencyRate[],
  nowTime: string,
): BotMessagePayload {
  const filtered = currencies.filter((c) => c.category === category);
  const titleMap: Record<CurrencyCategory, string> = {
    popular: 'ارزهای پرکاربرد بازار آزاد',
    fiat: 'ارزهای بین‌المللی',
    gold: 'بازار طلا و سکه',
    crypto: 'تتر و رمزارزهای شاخص',
  };

  const rows: TelegramInlineButton[][] = [];
  for (let i = 0; i < filtered.length; i += 2) {
    const pair = filtered.slice(i, i + 2).map<TelegramInlineButton>((c) => ({
      text: `${c.nameFa} — ${formatToman(c.priceToman)}`,
      type: 'callback',
      callbackData: `rate:${c.code}`,
    }));
    rows.push(pair);
  }

  rows.push([
    {
      text: 'باز کردن مینی‌اپ کامل (WebApp)',
      type: 'web_app',
      webAppAction: filtered[0]?.code ?? 'USD',
      accent: 'primary',
    },
  ]);

  return {
    id: `bot-cat-${category}-${Date.now()}`,
    sender: 'bot',
    senderName: 'ارزنگار',
    text: `${titleMap[category]}\nروی هر ارز بزنید تا پوستر طراحی‌شده همراه با جزئیات خرید، فروش و ابزارهای تعاملی تلگرام ارسال شود.`,
    timestamp: nowTime,
    inlineKeyboard: rows,
  };
}

export function buildMarketBoardPayload(
  currencies: CurrencyRate[],
  posterConfig: PosterConfig,
  nowTime: string,
): BotMessagePayload {
  const { dateFa, timeFa } = getTehranJalaliStamp();
  const topRates = currencies.slice(0, 8);
  const lines = [
    `تابلو خلاصه بازار — ${dateFa} ساعت ${timeFa}`,
    '',
    ...topRates.map(
      (c) => `${c.nameFa} (${c.code}): ${formatToman(c.priceToman)} تومان (${formatPercentFa(c.changePercent)})`,
    ),
    '',
    `برای دریافت پوستر اختصاصی هر ارز روی دکمه‌های زیر بزنید · ${posterConfig.channelHandle}`,
  ];

  return {
    id: `bot-board-${Date.now()}`,
    sender: 'bot',
    senderName: 'ارزنگار',
    text: lines.join('\n'),
    timestamp: nowTime,
    inlineKeyboard: [
      [
        { text: 'پوستر دلار', type: 'callback', callbackData: 'rate:USD' },
        { text: 'پوستر یورو', type: 'callback', callbackData: 'rate:EUR' },
        { text: 'پوستر طلا ۱۸', type: 'callback', callbackData: 'rate:GOLD18' },
      ],
      [
        {
          text: 'کپی کل تابلو قیمت (CopyText)',
          type: 'copy_text',
          copyText: topRates.map((c) => `${c.nameFa}: ${formatToman(c.priceToman)} تومان`).join('\n'),
        },
      ],
      [
        {
          text: 'اجرای مینی‌اپ تابلو زنده و مبدل',
          type: 'web_app',
          webAppAction: 'USD',
          accent: 'primary',
        },
      ],
    ],
  };
}

export function buildWelcomePayload(posterConfig: PosterConfig, nowTime: string): BotMessagePayload {
  return {
    id: 'bot-welcome-init',
    sender: 'bot',
    senderName: 'ارزنگار',
    text: [
      `به ربات ${posterConfig.channelHandle} خوش آمدید.`,
      'قیمت لحظه‌ای دلار، یورو، پوند، درهم، طلا، سکه و تتر را همراه با پوستر اختصاصی دریافت کنید.',
      'همچنین می‌توانید این ربات را به گروه‌های تلگرامی اضافه کنید تا با ارسال نام هر ارز (مثلاً «دلار» یا «یورو»)، پوستر و نرخ لحظه‌ای به‌صورت خودکار پاسخ داده شود.',
    ].join('\n\n'),
    timestamp: nowTime,
    inlineKeyboard: [
      [
        { text: 'دلار آمریکا', type: 'callback', callbackData: 'rate:USD' },
        { text: 'یورو اروپا', type: 'callback', callbackData: 'rate:EUR' },
      ],
      [
        { text: 'درهم امارات', type: 'callback', callbackData: 'rate:AED' },
        { text: 'پوند انگلیس', type: 'callback', callbackData: 'rate:GBP' },
      ],
      [
        { text: 'طلای ۱۸ عیار', type: 'callback', callbackData: 'rate:GOLD18' },
        { text: 'تتر (USDT)', type: 'callback', callbackData: 'rate:USDT' },
      ],
      [
        {
          text: 'اجرای مینی‌اپ نرخ‌سنج و مبدل ارز',
          type: 'web_app',
          webAppAction: 'USD',
          accent: 'primary',
        },
      ],
    ],
  };
}

export function buildGroupHelpPayload(posterConfig: PosterConfig, nowTime: string): BotMessagePayload {
  return {
    id: `bot-group-help-${Date.now()}`,
    sender: 'bot',
    senderName: 'ارزنگار',
    text: [
      'راهنمای فعال‌سازی ربات در گروه‌های تلگرام:',
      '۱. در BotFather دستور /setprivacy را بزنید و وضعیت Group Privacy را روی Disable قرار دهید تا ربات پیام‌های گروه را ببیند.',
      '۲. ربات را به گروه اضافه کنید و دسترسی ارسال عکس (Send Media) را فعال نگه دارید.',
      `۳. هر عضوی در گروه پیام «دلار»، «یورو»، «طلا»، «سکه» یا «قیمت دلار چنده؟» بفرستد، ربات ${posterConfig.channelHandle} بلافاصله پوستر اختصاصی را روی همان پیام ریپلای می‌کند.`,
    ].join('\n'),
    timestamp: nowTime,
    inlineKeyboard: [
      [
        {
          text: 'کپی دستور BotFather',
          type: 'copy_text',
          copyText: '/setprivacy',
        },
        {
          text: 'اجرای مینی‌اپ تست',
          type: 'web_app',
          webAppAction: 'USD',
          accent: 'primary',
        },
      ],
    ],
  };
}

export function convertCurrencyAmount(
  amount: number,
  fromCode: string,
  toCode: string,
  currencies: CurrencyRate[],
): { result: number; unitPriceToman: number } {
  if (!Number.isFinite(amount) || amount < 0) {
    return { result: 0, unitPriceToman: 0 };
  }

  if (fromCode === toCode) {
    return { result: amount, unitPriceToman: 1 };
  }

  const getTomanValue = (code: string): number => {
    if (code === 'IRT') return 1;
    const found = currencies.find((c) => c.code === code);
    return found ? found.priceToman : 0;
  };

  const fromToman = getTomanValue(fromCode);
  const toToman = getTomanValue(toCode);

  if (fromToman <= 0 || toToman <= 0) {
    return { result: 0, unitPriceToman: 0 };
  }

  const totalToman = amount * fromToman;
  return {
    result: totalToman / toToman,
    unitPriceToman: fromToman,
  };
}

export function formatConversionSummary(
  amount: number,
  fromCode: string,
  toCode: string,
  result: number,
  currencies: CurrencyRate[],
): string {
  const fromName =
    fromCode === 'IRT' ? 'تومان' : currencies.find((c) => c.code === fromCode)?.nameFa ?? fromCode;
  const toName =
    toCode === 'IRT' ? 'تومان' : currencies.find((c) => c.code === toCode)?.nameFa ?? toCode;

  const formattedInput = toPersianDigits(amount.toLocaleString('en-US'));
  const formattedResult =
    toCode === 'IRT'
      ? formatToman(result)
      : toPersianDigits(result.toLocaleString('en-US', { maximumFractionDigits: 2 }));

  return `محاسبه مینی‌اپ: ${formattedInput} ${fromName} = ${formattedResult} ${toName}`;
}
