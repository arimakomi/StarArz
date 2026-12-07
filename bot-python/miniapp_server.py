"""
miniapp_server.py — سرور مستقل و سازگار با پنل‌های aaPanel، cPanel (Passenger WSGI)، DirectAdmin و Nginx
بدون هیچ وابستگی به TELEGRAM_BOT_TOKEN یا Pillow!
قابلیت اجرا به ۲ روش:
  1) WSGI (مناسب cPanel Setup Python App / aaPanel Python Manager با Gunicorn یا uWSGI):
       Startup File: passenger_wsgi.py (یا miniapp_server.py)
       Entry Point : application
  2) سرور HTTP مستقل + Reverse Proxy (مناسب aaPanel Website Reverse Proxy / Nginx / Caddy):
       python miniapp_server.py   -->   http://127.0.0.1:8080
"""

from __future__ import annotations

import asyncio
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable, Iterable, List, Tuple
from urllib.parse import urlparse

from market_catalog import create_initial_market_data

try:
    from market_fetcher import sync_live_market_data
except Exception:
    sync_live_market_data = None  # type: ignore[assignment]

BASE_DIR = Path(__file__).resolve().parent
PORT = int(os.environ.get("MINI_APP_PORT", "8080"))
HOST = os.environ.get("MINI_APP_HOST", "127.0.0.1")

MINIAPP_MARKET_DATA = create_initial_market_data()
_refresh_lock = threading.Lock()
_last_refresh_ts = 0.0
_refreshing = False


def _sync_rates_sync(force: bool = False) -> None:
    global _last_refresh_ts, _refreshing
    if sync_live_market_data is None:
        return
    now = time.monotonic()
    if not force and _last_refresh_ts > 0 and (now - _last_refresh_ts) < 55.0:
        return
    with _refresh_lock:
        now = time.monotonic()
        if not force and _last_refresh_ts > 0 and (now - _last_refresh_ts) < 55.0:
            return
        if _refreshing:
            return
        _refreshing = True
    try:
        asyncio.run(sync_live_market_data(MINIAPP_MARKET_DATA, force=True))
        _last_refresh_ts = time.monotonic()
    except Exception:
        pass
    finally:
        _refreshing = False


def _ensure_background_sync() -> None:
    now = time.monotonic()
    if _last_refresh_ts == 0.0 or (now - _last_refresh_ts) >= 55.0:
        if not _refreshing:
            threading.Thread(target=_sync_rates_sync, args=(False,), daemon=True).start()


def _build_rates_json_bytes(force: bool = False) -> bytes:
    if force:
        _sync_rates_sync(force=True)
    else:
        _ensure_background_sync()
    payload = {
        "rates": [
            {
                "code": d.code,
                "name_fa": d.name_fa,
                "name_en": d.name_en,
                "price_toman": d.price_toman,
                "buy_toman": d.buy_toman,
                "sell_toman": d.sell_toman,
                "change_percent": d.change_percent,
                "high_24h": d.high_24h,
                "low_24h": d.low_24h,
                "unit_label_fa": d.unit_label_fa,
            }
            for d in MINIAPP_MARKET_DATA.values()
        ]
    }
    return json.dumps(payload, ensure_ascii=False).encode("utf-8")


MINIAPP_HTML = """<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>مینی‌اپ نرخ‌سنج StarArz</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; font-family: 'Vazirmatn', Tahoma, sans-serif; }
    body { margin: 0; background: #f8fafc; color: #0f172a; }
    .app { max-width: 460px; margin: 0 auto; min-height: 100vh; display: flex; flex-direction: column; background: #f8fafc; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: #fff; border-bottom: 1px solid #e2e8f0; position: sticky; top: 0; z-index: 10; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand img { width: 36px; height: 26px; object-fit: contain; }
    .brand h1 { margin: 0; font-size: 14px; font-weight: 800; }
    .brand p { margin: 0; font-size: 11px; color: #64748b; }
    .btn-sm { border: 1px solid #e2e8f0; background: #fff; color: #0f172a; padding: 6px 10px; border-radius: 8px; font-size: 12px; cursor: pointer; }
    main { flex: 1; padding: 14px; display: flex; flex-direction: column; gap: 14px; }
    .tabs { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
    .tab { border: 1px solid #e2e8f0; background: #fff; color: #334155; padding: 7px 12px; border-radius: 10px; font-size: 12px; font-weight: 600; white-space: nowrap; cursor: pointer; }
    .tab.active { background: #0284c7; color: #fff; border-color: #0284c7; }
    .card { background: linear-gradient(145deg, #0b1320, #162338); color: #fff; border-radius: 16px; padding: 18px; position: relative; border: 1px solid rgba(255,255,255,0.12); }
    .card-top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #94a3b8; }
    .card-mid { display: flex; justify-content: space-between; align-items: center; margin: 14px 0; gap: 12px; }
    .card-mid img { width: 68px; height: 48px; object-fit: contain; filter: drop-shadow(0 4px 10px rgba(0,0,0,0.45)); }
    .price { font-size: 32px; font-weight: 800; letter-spacing: -0.5px; }
    .unit { font-size: 13px; color: #34d399; font-weight: 700; margin-top: 2px; }
    .delta-up { color: #34d399; font-weight: 700; }
    .delta-down { color: #f87171; font-weight: 700; }
    .card-meta { display: flex; justify-content: space-between; font-size: 11px; color: #cbd5e1; border-top: 1px solid rgba(255,255,255,0.12); padding-top: 10px; }
    .box { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .box h2 { margin: 0; font-size: 13px; }
    input, select { width: 100%; padding: 9px 10px; border: 1px solid #cbd5e1; border-radius: 10px; background: #f8fafc; font-size: 13px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .result { display: flex; justify-content: space-between; align-items: baseline; padding-top: 8px; border-top: 1px solid #f1f5f9; }
    .result strong { font-size: 16px; }
    .toast { display: none; padding: 8px 12px; border-radius: 10px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-size: 12px; text-align: center; }
    footer { padding: 12px 14px; background: #fff; border-top: 1px solid #e2e8f0; }
    .primary { width: 100%; padding: 12px; border: none; border-radius: 12px; background: #0284c7; color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }
  </style>
</head>
<body>
  <div class="app">
    <header>
      <div class="brand">
        <img src="./assets/stararz_logo.png" alt="StarArz" onerror="this.style.display='none'" />
        <div>
          <h1>نرخ‌سنج زنده StarArz</h1>
          <p>بیت‌پین + بازار آزاد (TGJU)</p>
        </div>
      </div>
      <button class="btn-sm" id="refreshBtn" type="button">بروزرسانی</button>
    </header>
    <main>
      <div class="tabs" id="tabs"></div>
      <section class="card">
        <div class="card-top">
          <span id="cTitle">دلار آمریکا</span>
          <span id="cDelta" dir="ltr"></span>
        </div>
        <div class="card-mid">
          <div>
            <div class="price" id="cPrice">...</div>
            <div class="unit" id="cUnit">تومان</div>
          </div>
          <img src="./assets/stararz_logo.png" alt="StarArz" onerror="this.style.display='none'" />
        </div>
        <div class="card-meta">
          <span id="cBuySell"></span>
          <span id="cCode" dir="ltr"></span>
        </div>
      </section>
      <section class="box">
        <h2>مبدل لحظه‌ای ارز و تومان</h2>
        <input id="amount" type="text" inputmode="decimal" value="100" placeholder="مقدار" />
        <div class="grid2">
          <select id="fromSel"></select>
          <select id="toSel"></select>
        </div>
        <div class="result">
          <span>معادل لحظه‌ای</span>
          <strong id="convResult">...</strong>
        </div>
      </section>
      <div class="toast" id="toast"></div>
    </main>
    <footer>
      <button class="primary" id="sendBtn" type="button">ارسال نرخ و تبدیل به چت تلگرام</button>
    </footer>
  </div>
  <script>
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg) { try { tg.ready(); tg.expand(); } catch (e) {} }
    const FA = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
    const toFa = (s) => String(s).replace(/\\d/g, d => FA[Number(d)]);
    const fmt = (n) => toFa(Math.round(n).toLocaleString('en-US'));
    const params = new URLSearchParams(location.search);
    let rates = [];
    let activeCode = (params.get('currency') || 'USD').toUpperCase();

    function renderAll() {
      const cur = rates.find(r => r.code === activeCode) || rates[0];
      if (!cur) return;
      activeCode = cur.code;
      const tabs = document.getElementById('tabs');
      tabs.innerHTML = '';
      rates.forEach(r => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tab' + (r.code === activeCode ? ' active' : '');
        b.textContent = r.name_fa;
        b.onclick = () => { activeCode = r.code; document.getElementById('fromSel').value = r.code; renderAll(); };
        tabs.appendChild(b);
      });
      document.getElementById('cTitle').textContent = cur.name_fa;
      document.getElementById('cPrice').textContent = fmt(cur.price_toman);
      document.getElementById('cUnit').textContent = cur.unit_label_fa;
      document.getElementById('cBuySell').textContent = 'خرید: ' + fmt(cur.buy_toman) + ' | فروش: ' + fmt(cur.sell_toman);
      document.getElementById('cCode').textContent = cur.code;
      const d = document.getElementById('cDelta');
      const up = cur.change_percent >= 0;
      d.className = up ? 'delta-up' : 'delta-down';
      d.textContent = (up ? '▲ +' : '▼ ') + toFa(Math.abs(cur.change_percent).toFixed(2)) + '%';
      updateConv();
    }

    function fillSelects() {
      const fromSel = document.getElementById('fromSel');
      const toSel = document.getElementById('toSel');
      const opts = '<option value="IRT">تومان ایران (IRT)</option>' +
        rates.map(r => '<option value="' + r.code + '">' + r.name_fa + ' (' + r.code + ')</option>').join('');
      fromSel.innerHTML = opts;
      toSel.innerHTML = opts;
      fromSel.value = activeCode;
      toSel.value = 'IRT';
    }

    function getUnitToman(code) {
      if (code === 'IRT') return 1;
      const f = rates.find(r => r.code === code);
      return f ? f.price_toman : 1;
    }

    function updateConv() {
      const raw = document.getElementById('amount').value.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/,/g, '');
      const amt = Math.max(0, Number(raw) || 0);
      const from = document.getElementById('fromSel').value;
      const to = document.getElementById('toSel').value;
      const res = (amt * getUnitToman(from)) / Math.max(1, getUnitToman(to));
      const toLabel = to === 'IRT' ? 'تومان' : (rates.find(r => r.code === to)?.name_fa || to);
      document.getElementById('convResult').textContent = (to === 'IRT' ? fmt(res) : toFa(res.toFixed(2))) + ' ' + toLabel;
    }

    async function loadRates(force) {
      const res = await fetch('./api/rates' + (force ? '?refresh=1' : ''));
      const data = await res.json();
      rates = data.rates || [];
      fillSelects();
      renderAll();
    }

    document.getElementById('amount').oninput = updateConv;
    document.getElementById('fromSel').onchange = updateConv;
    document.getElementById('toSel').onchange = updateConv;
    document.getElementById('refreshBtn').onclick = () => loadRates(true);
    document.getElementById('sendBtn').onclick = async () => {
      const cur = rates.find(r => r.code === activeCode) || rates[0];
      const summary = cur.name_fa + ': ' + fmt(cur.price_toman) + ' ' + cur.unit_label_fa + ' | نتیجه مبدل: ' + document.getElementById('convResult').textContent;
      if (tg && tg.sendData && tg.initData && !(tg.initDataUnsafe && tg.initDataUnsafe.query_id)) {
        try { tg.sendData(JSON.stringify({ currency: cur.code, summary })); return; } catch (e) {}
      }
      try { await navigator.clipboard.writeText(summary); } catch (e) {}
      const toast = document.getElementById('toast');
      toast.textContent = 'نرخ و نتیجه تبدیل کپی شد؛ آماده ارسال در چت تلگرام.';
      toast.style.display = 'block';
      setTimeout(() => { toast.style.display = 'none'; }, 3000);
    };
    loadRates(false);
  </script>
</body>
</html>
"""


def _dispatch_request(path: str, query: str) -> Tuple[str, List[Tuple[str, str]], bytes]:
    """مسیریاب مشترک بین WSGI (cPanel/aaPanel) و ThreadingHTTPServer."""
    clean_path = (path or "/").rstrip("/") or "/"

    if clean_path.endswith("/api/rates"):
        force = "refresh=1" in (query or "")
        body = _build_rates_json_bytes(force=force)
        headers = [
            ("Content-Type", "application/json; charset=utf-8"),
            ("Cache-Control", "no-cache"),
            ("Access-Control-Allow-Origin", "*"),
            ("Content-Length", str(len(body))),
        ]
        return "200 OK", headers, body

    if clean_path.endswith("/assets/stararz_logo.png"):
        logo_file = BASE_DIR / "assets" / "stararz_logo.png"
        if logo_file.exists():
            data = logo_file.read_bytes()
            headers = [
                ("Content-Type", "image/png"),
                ("Cache-Control", "public, max-age=86400"),
                ("Content-Length", str(len(data))),
            ]
            return "200 OK", headers, data
        return "404 Not Found", [("Content-Type", "text/plain; charset=utf-8")], b"Logo not found"

    html_bytes = MINIAPP_HTML.encode("utf-8")
    headers = [
        ("Content-Type", "text/html; charset=utf-8"),
        ("Cache-Control", "no-cache"),
        ("Content-Length", str(len(html_bytes))),
    ]
    return "200 OK", headers, html_bytes


def application(environ: dict, start_response: Callable) -> Iterable[bytes]:
    """
    نقطه ورود استاندارد Python WSGI برای پنل‌های cPanel (Passenger) و aaPanel (Gunicorn/uWSGI).
    """
    path = str(environ.get("PATH_INFO", "/"))
    query = str(environ.get("QUERY_STRING", ""))
    status, headers, body = _dispatch_request(path, query)
    start_response(status, headers)
    return [body]


class MiniAppHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        return

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        status, headers, body = _dispatch_request(parsed.path, parsed.query or "")
        code = int(status.split(" ", 1)[0])
        self.send_response(code)
        for k, v in headers:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    _ensure_background_sync()
    server = ThreadingHTTPServer((HOST, PORT), MiniAppHandler)
    print(f"StarArz Mini App server listening on http://{HOST}:{PORT} (WSGI + Reverse Proxy ready)")
    server.serve_forever()


if __name__ == "__main__":
    main()
