export type CurrencyCategory = 'popular' | 'fiat' | 'gold' | 'crypto';

export type PosterThemeId = 'slate_usd' | 'navy_eur' | 'obsidian_gold' | 'carbon_crypto';

export interface PosterTheme {
  id: PosterThemeId;
  nameFa: string;
  descriptionFa: string;
  imageUrl: string;
  accentColor: string;
  secondaryColor: string;
  gradientFallback: [string, string, string];
  borderTint: string;
}

export interface CurrencyRate {
  code: string;
  nameFa: string;
  nameEn: string;
  symbol: string;
  category: CurrencyCategory;
  priceToman: number;
  buyToman: number;
  sellToman: number;
  changePercent: number;
  high24h: number;
  low24h: number;
  unitLabelFa: string;
  posterTheme: PosterThemeId;
  keywords: string[];
  updatedAt: string;
}

export interface PosterConfig {
  width: number;
  height: number;
  channelHandle: string;
  botTitle: string;
  showBuySell: boolean;
  showHighLow: boolean;
  showJalaliTime: boolean;
  showBrandWatermark: boolean;
  themeOverride: PosterThemeId | 'auto';
  fontFamilyName: string;
}

export interface GroupBotSettings {
  enabledInGroups: boolean;
  replyToMessage: boolean;
  cooldownSeconds: number;
  includeMiniAppButton: boolean;
  includeCopyButton: boolean;
  includeRefreshButton: boolean;
  silentInGroups: boolean;
  customKeywords: Record<string, string[]>;
}

export const POSTER_THEMES: Record<PosterThemeId, PosterTheme> = {
  slate_usd: {
    id: 'slate_usd',
    nameFa: 'اسلیت مرجع (دلار و ارز پایه)',
    descriptionFa: 'پس‌زمینه تیره معماری با ته‌رنگ زمردی و خطوط تیتانیوم',
    imageUrl: '/src/assets/images/poster_bg_usd_slate_1796042741529.jpg',
    accentColor: '#34D399',
    secondaryColor: '#94A3B8',
    gradientFallback: ['#0B1315', '#132421', '#1E293B'],
    borderTint: 'rgba(52, 211, 153, 0.35)',
  },
  navy_eur: {
    id: 'navy_eur',
    nameFa: 'سرمه‌ای اروپایی (یورو و پوند)',
    descriptionFa: 'سرمه‌ای عمیق بانکی با فریم نقره‌ای ساتن',
    imageUrl: '/src/assets/images/poster_bg_eur_navy_1796042742875.jpg',
    accentColor: '#38BDF8',
    secondaryColor: '#CBD5E1',
    gradientFallback: ['#091322', '#10233F', '#1B365D'],
    borderTint: 'rgba(56, 189, 248, 0.35)',
  },
  obsidian_gold: {
    id: 'obsidian_gold',
    nameFa: 'آبسیدین طلایی (طلا و سکه)',
    descriptionFa: 'سنگ مات مشکی با لبه‌نور شامپاین طلایی',
    imageUrl: '/src/assets/images/poster_bg_gold_obsidian_1796042742979.jpg',
    accentColor: '#F59E0B',
    secondaryColor: '#FDE68A',
    gradientFallback: ['#0C0A09', '#1C1917', '#292218'],
    borderTint: 'rgba(245, 158, 11, 0.42)',
  },
  carbon_crypto: {
    id: 'carbon_crypto',
    nameFa: 'کربن دیجیتال (تتر و رمزارز)',
    descriptionFa: 'بافت گرافیت مات با شکست نور فیروزه‌ای',
    imageUrl: '/src/assets/images/poster_bg_crypto_carbon_1796042745256.jpg',
    accentColor: '#2DD4BF',
    secondaryColor: '#99F6E4',
    gradientFallback: ['#0A1012', '#0F1F21', '#182A2C'],
    borderTint: 'rgba(45, 212, 191, 0.38)',
  },
};

export const POSTER_PRESET_SIZES = [
  { id: 'telegram_16_9', label: 'استاندارد تلگرام (۱۶:۹)', width: 1200, height: 675 },
  { id: 'square_1_1', label: 'مربعی کانال و گروه (۱:۱)', width: 1080, height: 1080 },
  { id: 'portrait_4_5', label: 'عمودی موبایل (۴:۵)', width: 1080, height: 1350 },
] as const;

export const DEFAULT_POSTER_CONFIG: PosterConfig = {
  width: 1200,
  height: 675,
  channelHandle: '@ArzNegarBot',
  botTitle: 'نرخ لحظه‌ای بازار آزاد',
  showBuySell: true,
  showHighLow: true,
  showJalaliTime: true,
  showBrandWatermark: true,
  themeOverride: 'auto',
  fontFamilyName: 'Vazirmatn-Bold.ttf',
};

export const DEFAULT_GROUP_SETTINGS: GroupBotSettings = {
  enabledInGroups: true,
  replyToMessage: true,
  cooldownSeconds: 10,
  includeMiniAppButton: true,
  includeCopyButton: true,
  includeRefreshButton: true,
  silentInGroups: false,
  customKeywords: {},
};

export const CATEGORY_LABELS: Record<CurrencyCategory | 'all', string> = {
  all: 'همه بازارها',
  popular: 'ارزهای پرکاربرد',
  fiat: 'ارزهای بین‌المللی',
  gold: 'طلا و سکه',
  crypto: 'تتر و رمزارز',
};

export const INITIAL_CURRENCIES: CurrencyRate[] = [
  {
    code: 'USD',
    nameFa: 'دلار آمریکا',
    nameEn: 'US Dollar',
    symbol: '$',
    category: 'popular',
    priceToman: 82450,
    buyToman: 82100,
    sellToman: 82650,
    changePercent: 1.24,
    high24h: 82800,
    low24h: 81350,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['دلار', 'دلار امریکا', 'دلار آمریکا', 'usd', 'dollar', 'اسکناس دلار'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'EUR',
    nameFa: 'یورو اروپا',
    nameEn: 'Euro',
    symbol: '€',
    category: 'popular',
    priceToman: 89320,
    buyToman: 88900,
    sellToman: 89600,
    changePercent: 0.86,
    high24h: 89750,
    low24h: 88400,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['یورو', 'يورو', 'eur', 'euro', 'اروپا'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'GBP',
    nameFa: 'پوند انگلیس',
    nameEn: 'British Pound',
    symbol: '£',
    category: 'popular',
    priceToman: 104650,
    buyToman: 104100,
    sellToman: 105050,
    changePercent: -0.42,
    high24h: 105300,
    low24h: 104200,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['پوند', 'پوند انگلیس', 'gbp', 'pound'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'AED',
    nameFa: 'درهم امارات',
    nameEn: 'UAE Dirham',
    symbol: 'AED',
    category: 'popular',
    priceToman: 22480,
    buyToman: 22350,
    sellToman: 22580,
    changePercent: 1.08,
    high24h: 22610,
    low24h: 22190,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['درهم', 'درهم امارات', 'درهم دبی', 'aed', 'dirham'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'TRY',
    nameFa: 'لیر ترکیه',
    nameEn: 'Turkish Lira',
    symbol: '₺',
    category: 'fiat',
    priceToman: 2380,
    buyToman: 2340,
    sellToman: 2420,
    changePercent: -0.15,
    high24h: 2410,
    low24h: 2350,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['لیر', 'لير', 'لیر ترکیه', 'try', 'lira'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'CAD',
    nameFa: 'دلار کانادا',
    nameEn: 'Canadian Dollar',
    symbol: 'C$',
    category: 'fiat',
    priceToman: 58940,
    buyToman: 58500,
    sellToman: 59300,
    changePercent: 0.54,
    high24h: 59200,
    low24h: 58400,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['دلار کانادا', 'کانادا', 'cad'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'CHF',
    nameFa: 'فرانک سوئیس',
    nameEn: 'Swiss Franc',
    symbol: 'CHF',
    category: 'fiat',
    priceToman: 93800,
    buyToman: 93250,
    sellToman: 94250,
    changePercent: 0.62,
    high24h: 94150,
    low24h: 93000,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['فرانک', 'فرانک سوئیس', 'سوئیس', 'chf'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'CNY',
    nameFa: 'یوان چین',
    nameEn: 'Chinese Yuan',
    symbol: '¥',
    category: 'fiat',
    priceToman: 11420,
    buyToman: 11290,
    sellToman: 11540,
    changePercent: 0.31,
    high24h: 11500,
    low24h: 11310,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['یوان', 'يوان', 'یوان چین', 'cny', 'rmb'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'GOLD18',
    nameFa: 'طلای ۱۸ عیار',
    nameEn: '18K Gold (1g)',
    symbol: 'Au18',
    category: 'gold',
    priceToman: 5842000,
    buyToman: 5810000,
    sellToman: 5865000,
    changePercent: 1.92,
    high24h: 5870000,
    low24h: 5720000,
    unitLabelFa: 'تومان / گرم',
    posterTheme: 'obsidian_gold',
    keywords: ['طلا', 'طلا ۱۸', 'طلای ۱۸ عیار', 'طلا 18', 'گرم طلا', 'gold'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'COIN_EMAMI',
    nameFa: 'سکه امامی',
    nameEn: 'Emami Gold Coin',
    symbol: 'COIN',
    category: 'gold',
    priceToman: 66950000,
    buyToman: 66400000,
    sellToman: 67300000,
    changePercent: 2.15,
    high24h: 67400000,
    low24h: 65500000,
    unitLabelFa: 'تومان',
    posterTheme: 'obsidian_gold',
    keywords: ['سکه', 'سکه امامی', 'سکه تمام', 'امامی', 'coin'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'USDT',
    nameFa: 'تتر (دلار دیجیتال)',
    nameEn: 'Tether USDT',
    symbol: 'USDT',
    category: 'crypto',
    priceToman: 82980,
    buyToman: 82750,
    sellToman: 83150,
    changePercent: 1.38,
    high24h: 83300,
    low24h: 81700,
    unitLabelFa: 'تومان',
    posterTheme: 'carbon_crypto',
    keywords: ['تتر', 'دلار دیجیتال', 'usdt', 'tether'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'BTC',
    nameFa: 'بیت‌کوین',
    nameEn: 'Bitcoin',
    symbol: 'BTC',
    category: 'crypto',
    priceToman: 7945000000,
    buyToman: 7920000000,
    sellToman: 7970000000,
    changePercent: 3.45,
    high24h: 8010000000,
    low24h: 7680000000,
    unitLabelFa: 'تومان',
    posterTheme: 'carbon_crypto',
    keywords: ['بیت کوین', 'بیت‌کوین', 'بیتکوین', 'btc', 'bitcoin'],
    updatedAt: '۱۴:۳۵',
  },
];

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function formatToman(amount: number): string {
  const rounded = Math.round(amount);
  const formatted = rounded.toLocaleString('en-US');
  return toPersianDigits(formatted);
}

export function formatPercentFa(change: number): string {
  const sign = change > 0 ? '+' : change < 0 ? '−' : '';
  return `${sign}${toPersianDigits(Math.abs(change).toFixed(2))}٪`;
}

export function getTehranJalaliStamp(date: Date = new Date()): { dateFa: string; timeFa: string } {
  try {
    const dateFa = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: 'Asia/Tehran',
    }).format(date);

    const timeFa = new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Tehran',
    }).format(date);

    return { dateFa, timeFa };
  } catch {
    return { dateFa: '۱۴۰۵/۰۹/۰۹', timeFa: '۱۴:۳۵' };
  }
}

export function resolvePosterTheme(currency: CurrencyRate, config: PosterConfig): PosterTheme {
  if (config.themeOverride !== 'auto') {
    return POSTER_THEMES[config.themeOverride];
  }
  return POSTER_THEMES[currency.posterTheme] ?? POSTER_THEMES.slate_usd;
}
