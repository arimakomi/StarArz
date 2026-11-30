<div align="center" dir="rtl">

# ★ StarArz — ربات تلگرام هوشمند قیمت لحظه‌ای ارز با پوستر اختصاصی

**نمایش لحظه‌ای نرخ دلار، یورو، پوند، درهم، طلا، سکه و تتر با پوستر طراحی‌شده (Pillow + فونت فارسی وزیرمتن)، پاسخگویی هوشمند در گروه‌ها و پشتیبانی کامل از قابلیت‌های جدید تلگرام (Mini App و CopyTextButton)**

[![GitHub Repo](https://img.shields.io/badge/GitHub-arimakomi%2FStarArz-0284C7?style=flat-square&logo=github)](https://github.com/arimakomi/StarArz)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://python.org)
[![Telegram Bot API](https://img.shields.io/badge/Telegram%20Bot%20API-8.0%20%7C%20Mini%20App-26A5E4?style=flat-square&logo=telegram&logoColor=white)](https://core.telegram.org/bots/api)

</div>

---

## نصب سریع یک‌خطی روی لینوکس (`stararz`)

برای نصب خودکار تمام پیش‌نیازها (پایتون، کتابخانه Pillow، فونت فارسی وزیرمتن، ساخت سرویس `systemd` و ایجاد منوی مدیریتی **`stararz`**) کافیست دستور زیر را در سرور لینوکس (Ubuntu / Debian / AlmaLinux / Rocky / CentOS) اجرا کنید:

```bash
bash <(curl -Ls https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh)
```

پس از پایان نصب، هر زمان در ترمینال لینوکس دستور زیر را تایپ کنید، **منوی تعاملی `stararz`** باز می‌شود:

```bash
stararz
```

### دستورات سریع خط فرمان (CLI)

| دستور | عملکرد |
| :--- | :--- |
| `stararz` | باز کردن منوی تعاملی کامل مدیریت ربات |
| `stararz install` | نصب یا نصب مجدد کامل و خودکار |
| `stararz start` | شروع سرویس ربات تلگرام |
| `stararz stop` | توقف سرویس ربات |
| `stararz restart` | راه‌اندازی مجدد سرویس |
| `stararz status` | مشاهده وضعیت لحظه‌ای سرویس |
| `stararz logs` | مشاهده لاگ زنده ربات |
| `stararz update` | دریافت آخرین آپدیت از گیت‌هاب `StarArz` |
| `stararz test` | تست تولید پوستر فارسی با Pillow |
| `stararz uninstall` | حذف کامل ربات و سرویس‌ها |

---

## امکانات کلیدی StarArz

- **پشتیبانی از ۳۳ ارز، واحد پول جهانی، طلا، سکه و رمزارز:** دلار، یورو، پوند، درهم، لیر ترکیه، دلار کانادا و استرالیا، فرانک سوئیس، یوان چین، ین ژاپن، ریال عربستان، قطر و عمان، دینار کویت و عراق، روبل روسیه، کرون سوئد، روپیه هند، افغانی، درام ارمنستان، لاری گرجستان، منات آذربایجان، طلای ۱۸ و ۲۴ عیار، سکه امامی/نیم/ربع، انس جهانی طلا، تتر، بیت‌کوین، اتریوم، تون‌کوین و سولانا.
- **پوستر اختصاصی فارسی و کاملاً راست‌چین (Python Pillow + Raqm/HarfBuzz):** رندر بی‌نقص حروف فارسی بدون معکوس شدن (تشخیص خودکار `libraqm`) همراه با خروجی بهینه JPEG برای ارسال سریع بدون تایم‌اوت در تلگرام.
- **دریافت خودکار آیدی ربات از توکن (`get_me`):** نیازی به نوشتن دستی آیدی ربات نیست؛ نام کاربری ربات (`@username`) به‌طور خودکار از `TELEGRAM_BOT_TOKEN` خوانده شده و روی پوسترها و کپشن‌ها درج می‌شود.
- **مینی‌اپ تلگرام کاملاً دلبخواهی (`MINI_APP_URL`):** در صورت وارد کردن آدرس HTTPS مینی‌اپ، دکمه‌های `WebAppInfo` و `MenuButtonWebApp` فعال می‌شوند؛ در غیر این صورت ربات بدون نیاز به مینی‌اپ و با دکمه‌های شیشه‌ای + `CopyTextButton` کار می‌کند.
- **فعال و هوشمند در گروه‌های تلگرام:** تشخیص خودکار نام ارز در جملات طبیعی فارسی (مثل «دلار»، «دینار عراق»، «طلا ۱۸»، «بچه‌ها قیمت یورو چنده؟») و ریپلای مستقیم با پوستر اختصاصی به همراه سیستم ضداسپم (`Cooldown`).

---

## تنظیمات ضروری در BotFather (برای کارکرد در گروه‌ها و مینی‌اپ)

1. وارد ربات **`@BotFather`** شوید و ربات خود را بسازید (`/newbot`) تا `TELEGRAM_BOT_TOKEN` را دریافت کنید.
2. **برای فعال‌سازی تشخیص نام ارز در گروه‌ها:** دستور `/setprivacy` را ارسال کرده، ربات خود را انتخاب کنید و وضعیت را روی **`Disable`** قرار دهید تا ربات بتواند پیام‌های متنی گروه مثل «دلار» و «یورو» را دریافت کند.
3. **برای تنظیم دکمه منوی مینی‌اپ:** دستور `/setmenubutton` را بزنید و آدرس مینی‌اپ (`https://your-domain.com/?mode=miniapp`) را وارد کنید.
4. ربات را به گروه تلگرام اضافه کرده و مطمئن شوید دسترسی ارسال عکس (**Send Media**) فعال است.

---

## ساختار پروژه

```text
StarArz/
├── install.sh                 # اسکریپت نصب سریع یک‌خطی لینوکس و منوی تعاملی stararz
├── README.md                  # راهنمای کامل نصب و استفاده
├── bot-python/
│   ├── bot.py                 # ربات تلگرام (python-telegram-bot v21+ با Mini App و Group Handler)
│   ├── poster_generator.py    # موتور رندر پوستر فارسی با Pillow (PIL)
│   └── requirements.txt       # وابستگی‌های پایتون
├── server.ts                  # سرور Express + همگام‌سازی نرخ‌ها + وبهوک تلگرام
└── src/                       # استودیو وب، شبیه‌ساز تلگرام، طراح پوستر و مینی‌اپ تعاملی
```

---

## اجرای دستی بدون اسکریپت نصب‌کننده

اگر مایل هستید ربات پایتون را به‌صورت دستی اجرا کنید:

```bash
git clone https://github.com/arimakomi/StarArz.git
cd StarArz/bot-python

python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# قرار دادن توکن در فایل .env
cat << 'EOF' > .env
TELEGRAM_BOT_TOKEN="YOUR_BOTFATHER_TOKEN"
MINI_APP_URL="https://your-domain.com/?mode=miniapp"
EOF
chmod 600 .env

python bot.py
```

### اجرای استودیو تحت وب و مینی‌اپ (Node.js)

```bash
npm install
npm run dev
```

نسخه مینی‌اپ تلگرام روی مسیر `/?mode=miniapp` در دسترس است.
