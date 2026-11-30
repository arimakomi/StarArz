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
  STARARZ_REPO_URL,
  generateLinuxInstallerScript,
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

test('buildCurrencyInlineKeyboard includes Telegram Mini App (web_app) and CopyTextButton', () => {
  const usd = INITIAL_CURRENCIES[0];
  const rows = buildCurrencyInlineKeyboard(usd, DEFAULT_GROUP_SETTINGS, false);
  const flat = rows.flat();

  assert.ok(flat.some((btn) => btn.type === 'copy_text' && btn.copyText?.includes('دلار آمریکا')));
  assert.ok(flat.some((btn) => btn.type === 'web_app' && btn.webAppAction === 'USD'));
  assert.ok(flat.some((btn) => btn.type === 'callback' && btn.callbackData === 'rate:USD'));
});

test('convertCurrencyAmount accurately converts between fiat and Toman', () => {
  const usdToIrt = convertCurrencyAmount(100, 'USD', 'IRT', INITIAL_CURRENCIES);
  assert.equal(usdToIrt.result, 8_245_000);

  const irtToUsd = convertCurrencyAmount(824_500, 'IRT', 'USD', INITIAL_CURRENCIES);
  assert.equal(irtToUsd.result, 10);

  assert.equal(formatToman(82450), '۸۲,۴۵۰');
  assert.equal(toPersianDigits('2026'), '۲۰۲۶');
});

test('pythonGenerator embeds custom poster dimensions, HAS_RAQM Persian RTL fix, auto get_me handle, and optional Mini App', () => {
  const customPoster = { ...DEFAULT_POSTER_CONFIG, width: 1080, height: 1350, channelHandle: '@TestArzBot' };
  const posterPy = generatePosterPythonScript(customPoster);
  assert.ok(posterPy.includes('DEFAULT_WIDTH = 1080'));
  assert.ok(posterPy.includes('DEFAULT_HEIGHT = 1350'));
  assert.ok(posterPy.includes('HAS_RAQM = bool(features.check("raqm"))'));
  assert.ok(posterPy.includes('direction="rtl"'));
  assert.ok(posterPy.includes('from PIL import Image'));

  const botPy = generateTelegramBotPythonScript(customPoster, DEFAULT_GROUP_SETTINGS, INITIAL_CURRENCIES);
  assert.ok(botPy.includes('await app.bot.get_me()'));
  assert.ok(botPy.includes('MINI_APP_ENABLED'));
  assert.ok(botPy.includes('media_write_timeout(60.0)'));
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

test('Linux installer and README reference StarArz GitHub repo, stararz CLI menu, and secure .env', () => {
  assert.equal(STARARZ_REPO_URL, 'https://github.com/arimakomi/StarArz');
  assert.ok(STARARZ_QUICK_INSTALL_CMD.includes('arimakomi/StarArz/main/install.sh'));

  const installer = generateLinuxInstallerScript(DEFAULT_POSTER_CONFIG);
  assert.ok(installer.includes('SERVICE_NAME="stararz"'));
  assert.ok(installer.includes('/usr/local/bin/stararz'));
  assert.ok(installer.includes('chmod 600'));
  assert.ok(installer.includes('Vazirmatn-Bold.ttf'));
  assert.ok(installer.includes('show_menu'));
  assert.ok(installer.includes('Acquire::Check-Date=false'));
  assert.ok(installer.includes('Telegram Mini App is OPTIONAL'));

  const readme = generateReadmeMarkdown(DEFAULT_POSTER_CONFIG);
  assert.ok(readme.includes('StarArz'));
  assert.ok(readme.includes(STARARZ_QUICK_INSTALL_CMD));
  assert.ok(readme.includes('/setprivacy'));
});
