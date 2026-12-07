"""
passenger_wsgi.py — نقطه ورود استاندارد مینی‌اپ StarArz برای cPanel (Setup Python App / Passenger) و aaPanel (WSGI)
مشخصات تنظیم در cPanel:
  - Application Startup File : passenger_wsgi.py
  - Application Entry Point  : application
"""

from __future__ import annotations

import os
import sys

APP_DIR = os.path.dirname(os.path.abspath(__file__))
if APP_DIR not in sys.path:
    sys.path.insert(0, APP_DIR)

from miniapp_server import application  # noqa: E402, F401
