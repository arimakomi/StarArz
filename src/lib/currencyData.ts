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
    category: 'popular',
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
    category: 'popular',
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
    code: 'AUD',
    nameFa: 'دلار استرالیا',
    nameEn: 'Australian Dollar',
    symbol: 'A$',
    category: 'fiat',
    priceToman: 53650,
    buyToman: 53200,
    sellToman: 54050,
    changePercent: 0.44,
    high24h: 53900,
    low24h: 53100,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['دلار استرالیا', 'استرالیا', 'aud'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'JPY',
    nameFa: 'ین ژاپن',
    nameEn: 'Japanese Yen',
    symbol: '¥',
    category: 'fiat',
    priceToman: 545,
    buyToman: 535,
    sellToman: 555,
    changePercent: -0.28,
    high24h: 555,
    low24h: 540,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['ین', 'ین ژاپن', 'ژاپن', 'jpy', 'yen'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'SAR',
    nameFa: 'ریال عربستان',
    nameEn: 'Saudi Riyal',
    symbol: 'SAR',
    category: 'fiat',
    priceToman: 21980,
    buyToman: 21800,
    sellToman: 22150,
    changePercent: 0.72,
    high24h: 22100,
    low24h: 21750,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['ریال عربستان', 'عربستان', 'سعودی', 'sar'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'QAR',
    nameFa: 'ریال قطر',
    nameEn: 'Qatari Riyal',
    symbol: 'QAR',
    category: 'fiat',
    priceToman: 22640,
    buyToman: 22450,
    sellToman: 22800,
    changePercent: 0.65,
    high24h: 22750,
    low24h: 22400,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['ریال قطر', 'قطر', 'qar'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'KWD',
    nameFa: 'دینار کویت',
    nameEn: 'Kuwaiti Dinar',
    symbol: 'KWD',
    category: 'fiat',
    priceToman: 268400,
    buyToman: 266500,
    sellToman: 269900,
    changePercent: 0.91,
    high24h: 269500,
    low24h: 265800,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['دینار کویت', 'کویت', 'kwd'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'IQD',
    nameFa: 'دینار عراق (۱۰۰ دینار)',
    nameEn: 'Iraqi Dinar',
    symbol: 'IQD',
    category: 'fiat',
    priceToman: 6290,
    buyToman: 6200,
    sellToman: 6380,
    changePercent: 0.4,
    high24h: 6350,
    low24h: 6210,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['دینار عراق', 'عراق', 'دینار', 'iqd'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'OMR',
    nameFa: 'ریال عمان',
    nameEn: 'Omani Rial',
    symbol: 'OMR',
    category: 'fiat',
    priceToman: 214100,
    buyToman: 212800,
    sellToman: 215400,
    changePercent: 0.78,
    high24h: 215000,
    low24h: 212200,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['ریال عمان', 'عمان', 'omr'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'RUB',
    nameFa: 'روبل روسیه',
    nameEn: 'Russian Ruble',
    symbol: '₽',
    category: 'fiat',
    priceToman: 840,
    buyToman: 820,
    sellToman: 860,
    changePercent: -0.35,
    high24h: 860,
    low24h: 825,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['روبل', 'روبل روسیه', 'روسیه', 'rub'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'SEK',
    nameFa: 'کرون سوئد',
    nameEn: 'Swedish Krona',
    symbol: 'kr',
    category: 'fiat',
    priceToman: 7640,
    buyToman: 7550,
    sellToman: 7730,
    changePercent: 0.22,
    high24h: 7700,
    low24h: 7560,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['کرون', 'کرون سوئد', 'سوئد', 'sek'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'INR',
    nameFa: 'روپیه هند',
    nameEn: 'Indian Rupee',
    symbol: '₹',
    category: 'fiat',
    priceToman: 975,
    buyToman: 955,
    sellToman: 995,
    changePercent: 0.18,
    high24h: 990,
    low24h: 960,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['روپیه', 'روپیه هند', 'هند', 'inr'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'AFN',
    nameFa: 'افغانی افغانستان',
    nameEn: 'Afghan Afghani',
    symbol: 'AFN',
    category: 'fiat',
    priceToman: 1190,
    buyToman: 1170,
    sellToman: 1215,
    changePercent: 0.51,
    high24h: 1210,
    low24h: 1170,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['افغانی', 'افغانستان', 'afn'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'AMD',
    nameFa: 'درام ارمنستان (۱۰۰ درام)',
    nameEn: 'Armenian Dram',
    symbol: 'AMD',
    category: 'fiat',
    priceToman: 21200,
    buyToman: 20900,
    sellToman: 21500,
    changePercent: 0.34,
    high24h: 21400,
    low24h: 20950,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['درام', 'درام ارمنستان', 'ارمنستان', 'amd'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'GEL',
    nameFa: 'لاری گرجستان',
    nameEn: 'Georgian Lari',
    symbol: '₾',
    category: 'fiat',
    priceToman: 29950,
    buyToman: 29600,
    sellToman: 30300,
    changePercent: 0.47,
    high24h: 30200,
    low24h: 29650,
    unitLabelFa: 'تومان',
    posterTheme: 'navy_eur',
    keywords: ['لاری', 'لاری گرجستان', 'گرجستان', 'gel'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'AZN',
    nameFa: 'منات آذربایجان',
    nameEn: 'Azerbaijani Manat',
    symbol: '₼',
    category: 'fiat',
    priceToman: 48500,
    buyToman: 48050,
    sellToman: 48900,
    changePercent: 0.63,
    high24h: 48800,
    low24h: 48100,
    unitLabelFa: 'تومان',
    posterTheme: 'slate_usd',
    keywords: ['منات', 'منات آذربایجان', 'آذربایجان', 'azn'],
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
    code: 'GOLD24',
    nameFa: 'طلای ۲۴ عیار',
    nameEn: '24K Gold (1g)',
    symbol: 'Au24',
    category: 'gold',
    priceToman: 7789000,
    buyToman: 7745000,
    sellToman: 7825000,
    changePercent: 1.95,
    high24h: 7830000,
    low24h: 7630000,
    unitLabelFa: 'تومان / گرم',
    posterTheme: 'obsidian_gold',
    keywords: ['طلا ۲۴', 'طلا 24', 'طلای ۲۴ عیار', 'gold24'],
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
    code: 'COIN_HALF',
    nameFa: 'نیم سکه بهار آزادی',
    nameEn: 'Half Gold Coin',
    symbol: 'HALF',
    category: 'gold',
    priceToman: 36400000,
    buyToman: 36000000,
    sellToman: 36800000,
    changePercent: 1.65,
    high24h: 36900000,
    low24h: 35800000,
    unitLabelFa: 'تومان',
    posterTheme: 'obsidian_gold',
    keywords: ['نیم سکه', 'نیم‌سکه'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'COIN_QUARTER',
    nameFa: 'ربع سکه بهار آزادی',
    nameEn: 'Quarter Gold Coin',
    symbol: 'QTR',
    category: 'gold',
    priceToman: 19850000,
    buyToman: 19550000,
    sellToman: 20150000,
    changePercent: 1.4,
    high24h: 20200000,
    low24h: 19500000,
    unitLabelFa: 'تومان',
    posterTheme: 'obsidian_gold',
    keywords: ['ربع سکه', 'ربع‌سکه'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'XAU_OZ',
    nameFa: 'انس جهانی طلا',
    nameEn: 'Gold Ounce (USD)',
    symbol: 'XAU',
    category: 'gold',
    priceToman: 2658,
    buyToman: 2655,
    sellToman: 2661,
    changePercent: 0.82,
    high24h: 2672,
    low24h: 2634,
    unitLabelFa: 'دلار آمریکا',
    posterTheme: 'obsidian_gold',
    keywords: ['انس', 'انس طلا', 'انس جهانی', 'اونس', 'xau'],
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
  {
    code: 'ETH',
    nameFa: 'اتریوم',
    nameEn: 'Ethereum',
    symbol: 'ETH',
    category: 'crypto',
    priceToman: 296500000,
    buyToman: 294800000,
    sellToman: 298200000,
    changePercent: 2.28,
    high24h: 301000000,
    low24h: 289000000,
    unitLabelFa: 'تومان',
    posterTheme: 'carbon_crypto',
    keywords: ['اتریوم', 'اتريوم', 'eth', 'ethereum'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'TON',
    nameFa: 'تون‌کوین',
    nameEn: 'Toncoin',
    symbol: 'TON',
    category: 'crypto',
    priceToman: 512000,
    buyToman: 508000,
    sellToman: 516000,
    changePercent: 1.85,
    high24h: 524000,
    low24h: 498000,
    unitLabelFa: 'تومان',
    posterTheme: 'carbon_crypto',
    keywords: ['تون', 'تون کوین', 'تون‌کوین', 'ton', 'toncoin'],
    updatedAt: '۱۴:۳۵',
  },
  {
    code: 'SOL',
    nameFa: 'سولانا',
    nameEn: 'Solana',
    symbol: 'SOL',
    category: 'crypto',
    priceToman: 19650000,
    buyToman: 19500000,
    sellToman: 19800000,
    changePercent: 2.74,
    high24h: 20100000,
    low24h: 19100000,
    unitLabelFa: 'تومان',
    posterTheme: 'carbon_crypto',
    keywords: ['سولانا', 'sol', 'solana'],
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
