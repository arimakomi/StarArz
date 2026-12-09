import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GROUP_SETTINGS,
  DEFAULT_POSTER_CONFIG,
  INITIAL_CURRENCIES,
  formatToman,
  toPersianDigits,
} from './currencyData';
import {
  buildCurrencyInlineKeyboard,
  checkGroupCooldown,
  convertCurrencyAmount,
  detectCurrencyFromMessage,
  normalizePersianText,
} from './botEngine';
import {
  STARARZ_QUICK_INSTALL_CMD,
  STARARZ_QUICK_UPDATE_CMD,
  STARARZ_REPO_URL,
  generateLinuxInstallerScript,
  generateLinuxUpdaterScript,
  generatePosterPythonScript,
  generateReadmeMarkdown,
  generateTelegramBotPythonScript,
} from './pythonGenerator';

test('normalizePersianText unifies Arabic/Persian characters and digits', () => {
  assert.equal(normalizePersianText('يورو كشور و طلا ۱۸'), 'یورو کشور و طلا 18');
  assert.equal(normalizePersianText('بیت‌کوین!!!'), 'بیت کوین');
});

test('detectCurrencyFromMessage recognizes natural Persian group queries and prefers specific phrases', () => {
  const usdMatch = detectCurrencyFromMessage('بچه‌ها قیمت دلار امروز چنده؟', INITIAL_CURRENCIES);
  assert.equal(usdMatch?.currency.code, 'USD');

  const cadMatch = detectCurrencyFromMessage('دلار کانادا الان چقدره', INITIAL_CURRENCIES);
  assert.equal(cadMatch?.currency.code, 'CAD');

  const eurMatch = detectCurrencyFromMessage('يورو', INITIAL_CURRENCIES);
  assert.equal(eurMatch?.currency.code, 'EUR');

  const goldMatch = detectCurrencyFromMessage('نرخ طلای ۱۸ عیار لطفا', INITIAL_CURRENCIES);
  assert.equal(goldMatch?.currency.code, 'GOLD18');

  const customMatch = detectCurrencyFromMessage('گرینبک چنده', INITIAL_CURRENCIES, {
    USD: ['گرینبک'],
  });
  assert.equal(customMatch?.currency.code, 'USD');

  const noneMatch = detectCurrencyFromMessage('سلام بچه‌ها حال شما چطوره؟', INITIAL_CURRENCIES);
  assert.equal(noneMatch, null);
});

test('strict word and sentence matching blocks similar words, casual chatter, URLs, and quantity questions', () => {
  const falsePositives = [
    'ممنونتونم بچه‌ها حالتون چطوره؟',
    'اطلاع نداری کی میاد؟',
    'انگشتر طلایی قشنگی بود',
    'انسان باید با شانس و تلاش موفق شه',
    'عاشق الکترونیک و برنامه نویسی هستم',
    'دیشب فیلم درام و دراماتیک دیدیم',
    'اوضاع بازار خیلی درهم و برهم شده',
    'دوستم هفته پیش رفت کانادا',
    'با آقای امامی رفتیم بیرون',
    'نیم ساعت دیگه میریم خونه',
    'مهندس هندوانه خرید',
    'چند دلار تو جیبت داری؟',
    'دیروز ۱۰۰ دلار دادم بابت خرید کفش',
    'مدال طلا بردیم بچه‌ها',
    'خونه تون کجاست؟',
    'please try again later my friend',
    'this python button has a solution method',
    'try',
    'ton',
    'https://example.com قیمت دلار امروز',
  ];

  for (const msg of falsePositives) {
    assert.equal(
      detectCurrencyFromMessage(msg, INITIAL_CURRENCIES, {}, { isGroup: true, strictSentenceMatching: true }),
      null,
      `Expected NO match for casual/similar text: "${msg}"`,
    );
  }

  // Real currency inquiries MUST still match accurately in group mode
  assert.equal(
    detectCurrencyFromMessage('دلار', INITIAL_CURRENCIES, {}, { isGroup: true })?.currency.code,
    'USD',
  );
  assert.equal(
    detectCurrencyFromMessage('درهم', INITIAL_CURRENCIES, {}, { isGroup: true })?.currency.code,
    'AED',
  );
  assert.equal(
    detectCurrencyFromMessage('دلار چند شده؟', INITIAL_CURRENCIES, {}, { isGroup: true })?.currency.code,
    'USD',
  );
  assert.equal(
    detectCurrencyFromMessage('قیمت درهم امروز چنده؟', INITIAL_CURRENCIES, {}, { isGroup: true })?.currency.code,
    'AED',
  );
  assert.equal(
    detectCurrencyFromMessage('قیمت طلای امروز چنده؟', INITIAL_CURRENCIES, {}, { isGroup: true })?.currency.code,
    'GOLD18',
  );
  assert.equal(
    detectCurrencyFromMessage('قیمت تون چقدره؟', INITIAL_CURRENCIES, {}, { isGroup: true })?.currency.code,
    'TON',
  );
  assert.equal(
    detectCurrencyFromMessage('TRY', INITIAL_CURRENCIES, {}, { isGroup: true })?.currency.code,
    'TRY',
  );
});

test('checkGroupCooldown prevents spam within configured window and allows after expiry', () => {
  const map: Record<string, number> = { 'group-1:USD': 100_000 };
  const blocked = checkGroupCooldown('group-1', 'USD', 15, map, 108_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remainingSeconds, 7);

  const allowed = checkGroupCooldown('group-1', 'USD', 15, map, 116_000);
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.remainingSeconds, 0);

  const otherCurrency = checkGroupCooldown('group-1', 'EUR', 15, map, 108_000);
  assert.equal(otherCurrency.allowed, true);
});

test('buildCurrencyInlineKeyboard includes Telegram Mini App when enabled and omits it when disabled', () => {
  const usd = INITIAL_CURRENCIES[0];
  const rowsOn = buildCurrencyInlineKeyboard(usd, { ...DEFAULT_GROUP_SETTINGS, includeMiniAppButton: true }, false);
  const flatOn = rowsOn.flat();

  assert.ok(flatOn.some((btn) => btn.type === 'copy_text' && btn.copyText?.includes('دلار آمریکا')));
  assert.ok(flatOn.some((btn) => btn.type === 'web_app' && btn.webAppAction === 'USD'));
  assert.ok(flatOn.some((btn) => btn.type === 'callback' && btn.callbackData === 'rate:USD'));

  const rowsOff = buildCurrencyInlineKeyboard(usd, { ...DEFAULT_GROUP_SETTINGS, includeMiniAppButton: false }, false);
  const flatOff = rowsOff.flat();
  assert.equal(flatOff.some((btn) => btn.type === 'web_app'), false);
  assert.ok(flatOff.some((btn) => btn.type === 'copy_text'));
});

test('convertCurrencyAmount accurately converts between fiat and Toman', () => {
  const usdToIrt = convertCurrencyAmount(100, 'USD', 'IRT', INITIAL_CURRENCIES);
  assert.equal(usdToIrt.result, 8_245_000);

  const irtToUsd = convertCurrencyAmount(824_500, 'IRT', 'USD', INITIAL_CURRENCIES);
  assert.equal(irtToUsd.result, 10);

  assert.equal(formatToman(82450), '۸۲,۴۵۰');
  assert.equal(toPersianDigits('2026'), '۲۰۲۶');
});

test('pythonGenerator embeds fast pre-baked poster cache, file_id cache, background sync, and /miniapp ON/OFF toggle', () => {
  const customPoster = { ...DEFAULT_POSTER_CONFIG, width: 1080, height: 1350, channelHandle: '@TestArzBot' };
  const posterPy = generatePosterPythonScript(customPoster);
  assert.ok(posterPy.includes('DEFAULT_WIDTH = 1080'));
  assert.ok(posterPy.includes('DEFAULT_HEIGHT = 1350'));
  assert.ok(posterPy.includes('HAS_RAQM = bool(features.check("raqm"))'));
  assert.ok(posterPy.includes('direction="rtl"'));
  assert.ok(posterPy.includes('_BASE_TEMPLATE_CACHE'));
  assert.ok(posterPy.includes('@lru_cache'));
  assert.ok(posterPy.includes('prewarm_poster_templates'));
  assert.ok(posterPy.includes('quality=85, subsampling=1'));

  const botPy = generateTelegramBotPythonScript(customPoster, DEFAULT_GROUP_SETTINGS, INITIAL_CURRENCIES);
  assert.ok(botPy.includes('await app.bot.get_me()'));
  assert.ok(botPy.includes('MINI_APP_ENABLED'));
  assert.ok(botPy.includes('miniapp_command'));
  assert.ok(botPy.includes('MenuButtonDefault'));
  assert.ok(botPy.includes('_telegram_file_id_cache'));
  assert.ok(botPy.includes('_background_market_loop'));
  assert.ok(botPy.includes('concurrent_updates(32)'));
  assert.ok(botPy.includes('ReplyParameters'));
  assert.ok(botPy.includes('message_thread_id'));
  assert.ok(botPy.includes('https://t.me/{BOT_USERNAME}?start=miniapp_'));
  assert.ok(botPy.includes('CopyTextButton'));
  assert.ok(botPy.includes('GROUP_COOLDOWN_SECONDS = 10'));
});

test('expanded 33-currency catalog detects regional currencies, coins, and cryptos in Persian group text', () => {
  assert.ok(INITIAL_CURRENCIES.length >= 30);
  assert.equal(detectCurrencyFromMessage('قیمت دینار عراق الان چنده؟', INITIAL_CURRENCIES)?.currency.code, 'IQD');
  assert.equal(detectCurrencyFromMessage('ریال عمان', INITIAL_CURRENCIES)?.currency.code, 'OMR');
  assert.equal(detectCurrencyFromMessage('نیم سکه امروز', INITIAL_CURRENCIES)?.currency.code, 'COIN_HALF');
  assert.equal(detectCurrencyFromMessage('تون کوین چقدره', INITIAL_CURRENCIES)?.currency.code, 'TON');
  assert.equal(detectCurrencyFromMessage('درام ارمنستان', INITIAL_CURRENCIES)?.currency.code, 'AMD');
});

test('Linux installer and README reference StarArz GitHub repo, stararz CLI menu, Mini App toggle, and aaPanel/cPanel guide', () => {
  assert.equal(STARARZ_REPO_URL, 'https://github.com/arimakomi/StarArz');
  assert.ok(STARARZ_QUICK_INSTALL_CMD.includes('arimakomi/StarArz/main/install.sh'));
  assert.ok(STARARZ_QUICK_UPDATE_CMD.includes('arimakomi/StarArz/main/update.sh'));
  assert.ok(STARARZ_QUICK_UPDATE_CMD.includes('--http1.1'));

  const installer = generateLinuxInstallerScript(DEFAULT_POSTER_CONFIG);
  assert.ok(installer.includes('SERVICE_NAME="stararz"'));
  assert.ok(installer.includes('/usr/local/bin/stararz'));
  assert.ok(installer.includes('chmod 600'));
  assert.ok(installer.includes('Vazirmatn-Bold.ttf'));
  assert.ok(installer.includes('show_menu'));
  assert.ok(installer.includes('Acquire::Check-Date=false'));
  assert.ok(installer.includes('http.version=HTTP/1.1'));
  assert.ok(installer.includes('codeload.github.com'));
  assert.ok(installer.includes('Telegram Mini App is OPTIONAL'));
  assert.ok(installer.includes('MINI_APP_ENABLED'));
  assert.ok(installer.includes('set_miniapp_state'));
  assert.ok(installer.includes('Toggle Telegram Mini App'));
  assert.ok(installer.includes('show_miniapp_panel_guide'));
  assert.ok(installer.includes('passenger_wsgi.py'));
  assert.ok(installer.includes('aaPanel'));
  assert.ok(installer.includes('cPanel'));

  const updater = generateLinuxUpdaterScript();
  assert.ok(updater.includes('http.version=HTTP/1.1'));
  assert.ok(updater.includes('codeload.github.com'));
  assert.ok(updater.includes('archive/refs/heads/${BRANCH}.tar.gz'));
  assert.ok(updater.includes('curl -4fsSL --http1.1 --tlsv1.2'));
  assert.ok(updater.includes('chmod 600 "${ENV_FILE}"'));
  assert.ok(updater.includes('systemctl restart "${SERVICE_NAME}"'));

  const readme = generateReadmeMarkdown(DEFAULT_POSTER_CONFIG);
  assert.ok(readme.includes('StarArz'));
  assert.ok(readme.includes(STARARZ_QUICK_INSTALL_CMD));
  assert.ok(readme.includes(STARARZ_QUICK_UPDATE_CMD));
  assert.ok(readme.includes('/setprivacy'));
  assert.ok(readme.includes('stararz panel'));
  assert.ok(readme.includes('passenger_wsgi.py'));
});

test('Bitpin market parser maps USDT, BTC, GRAM_IRT (TON), and PAXG directly in Toman', async () => {
  const { applyBitpinRates } = await import('./marketSources');
  const sampleTickers = [
    { symbol: 'USDT_IRT', price: '299950', daily_change_price: 0.15, low: '299000', high: '301000' },
    { symbol: 'BTC_IRT', price: '17729280078', daily_change_price: -2.42, low: '17700000000', high: '18444000000' },
    { symbol: 'GRAM_IRT', price: '286152', daily_change_price: -1.64, low: '283452', high: '296350' },
    { symbol: 'PAXG_IRT', price: '1096341444', daily_change_price: -1.42, low: '1087727901', high: '1123766032' },
    { symbol: 'PAXG_USDT', price: '3630.87', daily_change_price: -0.88, low: '3597.47', high: '3690.78' },
  ];

  const res = applyBitpinRates(INITIAL_CURRENCIES, sampleTickers, '۲۰:۰۰');
  assert.equal(res.usdtIrt, 299950);
  assert.equal(res.paxgIrt, 1096341444);
  assert.equal(res.rates.find((c) => c.code === 'USDT')?.priceToman, 299950);
  assert.equal(res.rates.find((c) => c.code === 'BTC')?.priceToman, 17729280078);
  assert.equal(res.rates.find((c) => c.code === 'TON')?.priceToman, 286152);
  assert.equal(res.rates.find((c) => c.code === 'PAXG')?.priceToman, 1096341444);
});

test('TGJU parser converts Rial to Toman accurately, handles JPY/IQD/AMD/ons units, and respects dt direction', async () => {
  const { applyTgjuRates, applyFallbackDerivedRates, buildMiniAppUrl } = await import('./marketSources');
  const sampleTgju = {
    current: {
      price_dollar_rl: { p: '2,950,000', h: '3,000,000', l: '2,940,000', dp: '1.35', dt: 'low' },
      price_jpy: { p: '1,870,140', h: '1,881,410', l: '1,868,820', dp: '1.56', dt: 'low' },
      price_iqd: { p: '1,914', h: '1,924', l: '1,905', dp: '4.08', dt: 'high' },
      geram18: { p: '257,853,000', h: '266,046,000', l: '257,387,000', dp: '3.18', dt: 'low' },
      ons: { p: '3,638.06', h: '3,697.80', l: '3,609.41', dp: '0.16', dt: 'high' },
    },
  };

  const res = applyTgjuRates(INITIAL_CURRENCIES, sampleTgju, '۲۰:۰۰');
  assert.equal(res.usdToman, 295000);
  assert.equal(res.rates.find((c) => c.code === 'USD')?.changePercent, -1.35);
  assert.equal(res.rates.find((c) => c.code === 'JPY')?.priceToman, 1870);
  assert.equal(res.rates.find((c) => c.code === 'IQD')?.priceToman, 19140);
  assert.equal(res.rates.find((c) => c.code === 'IQD')?.changePercent, 4.08);
  assert.equal(res.rates.find((c) => c.code === 'GOLD18')?.priceToman, 25785300);
  assert.equal(res.rates.find((c) => c.code === 'XAU_OZ')?.priceToman, 3638);

  // Fallback gold & fiat derivation from Bitpin PAXG_IRT + USDT_IRT when TGJU is unavailable
  const fallback = applyFallbackDerivedRates(INITIAL_CURRENCIES, {
    fxRatesPerUsd: { EUR: 0.91 },
    anchorUsdToman: 299950,
    paxgIrt: 1096341444,
    paxgUsdt: 3630.87,
    tgjuAvailable: false,
    updatedAt: '۲۰:۰۵',
  });
  const derivedGold18 = fallback.find((c) => c.code === 'GOLD18')?.priceToman ?? 0;
  assert.ok(derivedGold18 > 25_000_000 && derivedGold18 < 28_000_000);

  // Mini App URL validator & query param merger
  assert.equal(buildMiniAppUrl('http://insecure.ir'), null);
  assert.equal(buildMiniAppUrl('https://your-domain.com/?mode=miniapp'), null);
  assert.equal(
    buildMiniAppUrl('https://starly.me/miniapp/?mode=miniapp', 'BTC'),
    'https://starly.me/miniapp/?mode=miniapp&currency=BTC',
  );
  assert.ok(generatePosterPythonScript(DEFAULT_POSTER_CONFIG).includes('stararz_logo.png'));
});

