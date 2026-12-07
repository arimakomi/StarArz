#!/usr/bin/env bash
# ==============================================================================
# StarArz — Quick Linux Installer & Interactive Management CLI (stararz)
# Repository: https://github.com/arimakomi/StarArz
# Usage: bash <(curl -Ls https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh)
# ==============================================================================

set -euo pipefail

REPO_OWNER="arimakomi"
REPO_NAME="StarArz"
REPO_URL="https://github.com/${REPO_OWNER}/${REPO_NAME}.git"
RAW_INSTALLER_URL="https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main/install.sh"
TARBALL_URLS=(
  "https://codeload.github.com/${REPO_OWNER}/${REPO_NAME}/tar.gz/refs/heads/main"
  "https://github.com/${REPO_OWNER}/${REPO_NAME}/archive/refs/heads/main.tar.gz"
)
INSTALL_DIR="/opt/stararz"
BOT_DIR="${INSTALL_DIR}/bot-python"
VENV_DIR="${INSTALL_DIR}/.venv"
ENV_FILE="${BOT_DIR}/.env"
SERVICE_NAME="stararz"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
BIN_LINK="/usr/local/bin/stararz"

VAZIR_BOLD_URL="https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Bold.ttf"
VAZIR_REG_URL="https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Regular.ttf"

# ANSI Colors (only when attached to a TTY)
if [[ -t 1 ]]; then
  RED='\033[0;31m'
  GREEN='\033[0;32m'
  YELLOW='\033[1;33m'
  BLUE='\033[0;34m'
  CYAN='\033[0;36m'
  BOLD='\033[1m'
  DIM='\033[2m'
  NC='\033[0m'
else
  RED=''; GREEN=''; YELLOW=''; BLUE=''; CYAN=''; BOLD=''; DIM=''; NC=''
fi

log_info()  { echo -e "${CYAN}[INFO]${NC} $*"; }
log_ok()    { echo -e "${GREEN}[OK]${NC} $*"; }
log_warn()  { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_err()   { echo -e "${RED}[ERROR]${NC} $*" >&2; }

require_root() {
  if [[ "${EUID}" -ne 0 ]]; then
    log_err "This command requires root privileges. Please run with sudo or as root."
    exit 1
  fi
}

detect_pkg_manager() {
  if command -v apt-get >/dev/null 2>&1; then
    echo "apt"
  elif command -v dnf >/dev/null 2>&1; then
    echo "dnf"
  elif command -v yum >/dev/null 2>&1; then
    echo "yum"
  else
    echo "unknown"
  fi
}

install_system_packages() {
  local pm
  pm="$(detect_pkg_manager)"
  log_info "Installing required Linux packages (${pm})..."

  case "${pm}" in
    apt)
      export DEBIAN_FRONTEND=noninteractive
      if command -v timedatectl >/dev/null 2>&1; then
        timedatectl set-ntp true >/dev/null 2>&1 || true
      fi
      if ! apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Check-Date=false update -qq; then
        log_warn "One or more third-party apt repositories returned an error; continuing with available Ubuntu package lists..."
      fi
      apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Check-Date=false install -y -qq --fix-missing \
        git curl ca-certificates \
        python3 python3-venv python3-pip \
        libjpeg-dev zlib1g-dev libfreetype6-dev \
        libfribidi-dev libharfbuzz-dev fonts-dejavu-core
      ;;
    dnf)
      dnf install -y -q \
        git curl ca-certificates \
        python3 python3-pip \
        libjpeg-turbo-devel zlib-devel freetype-devel \
        fribidi-devel harfbuzz-devel dejavu-sans-fonts
      ;;
    yum)
      yum install -y -q \
        git curl ca-certificates \
        python3 python3-pip \
        libjpeg-turbo-devel zlib-devel freetype-devel \
        fribidi-devel harfbuzz-devel dejavu-sans-fonts
      ;;
    *)
      log_warn "Unsupported package manager. Ensure git, curl, python3, pip, venv, and Pillow build libs are installed."
      ;;
  esac
  log_ok "System dependencies installed."
}

sync_repository() {
  local tmp_dir
  tmp_dir="$(mktemp -d)"
  local has_env_backup=0

  if [[ -f "${ENV_FILE}" ]]; then
    cp -p "${ENV_FILE}" "${tmp_dir}/.env.bak"
    chmod 600 "${tmp_dir}/.env.bak"
    has_env_backup=1
  fi

  local synced=0
  if [[ -d "${INSTALL_DIR}/.git" ]]; then
    log_info "Updating existing StarArz repository in ${INSTALL_DIR} (HTTP/1.1)..."
    if git -C "${INSTALL_DIR}" \
        -c http.version=HTTP/1.1 \
        -c http.postBuffer=524288000 \
        -c http.lowSpeedLimit=1000 \
        -c http.lowSpeedTime=15 \
        fetch --depth 1 origin main --quiet 2>/dev/null; then
      git -C "${INSTALL_DIR}" reset --hard origin/main --quiet
      synced=1
    fi
  elif [[ ! -d "${INSTALL_DIR}" ]]; then
    log_info "Cloning StarArz from ${REPO_URL} (HTTP/1.1)..."
    if git -c http.version=HTTP/1.1 \
        -c http.postBuffer=524288000 \
        -c http.lowSpeedLimit=1000 \
        -c http.lowSpeedTime=15 \
        clone --depth 1 "${REPO_URL}" "${INSTALL_DIR}" 2>/dev/null; then
      synced=1
    fi
  fi

  if [[ "${synced}" -ne 1 ]]; then
    log_warn "Git TLS/GnuTLS handshake failed — falling back to OpenSSL curl tarball download (IPv4 + HTTP/1.1)..."
    local archive="${tmp_dir}/stararz.tar.gz"
    local downloaded=0
    local url
    for url in "${TARBALL_URLS[@]}"; do
      log_info "Downloading from ${url} ..."
      if curl -4fsSL --http1.1 --tlsv1.2 --connect-timeout 15 --max-time 90 --retry 3 --retry-delay 2 "${url}" -o "${archive}"; then
        if tar -tzf "${archive}" >/dev/null 2>&1; then
          downloaded=1
          break
        fi
      fi
    done

    if [[ "${downloaded}" -ne 1 ]]; then
      rm -rf "${tmp_dir}"
      log_err "Could not download StarArz from GitHub. Try: bash <(curl -4Ls --http1.1 https://raw.githubusercontent.com/arimakomi/StarArz/main/update.sh)"
      return 1
    fi

    local extract_dir="${tmp_dir}/extracted"
    mkdir -p "${extract_dir}"
    tar -xzf "${archive}" -C "${extract_dir}"
    local src_root
    src_root="$(find "${extract_dir}" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
    if [[ -z "${src_root}" || ! -d "${src_root}/bot-python" ]]; then
      rm -rf "${tmp_dir}"
      log_err "Downloaded GitHub archive is incomplete."
      return 1
    fi

    mkdir -p "${INSTALL_DIR}" "${BOT_DIR}"
    cp -af "${src_root}/install.sh" "${INSTALL_DIR}/install.sh"
    [[ -f "${src_root}/update.sh" ]] && cp -af "${src_root}/update.sh" "${INSTALL_DIR}/update.sh"
    [[ -f "${src_root}/README.md" ]] && cp -af "${src_root}/README.md" "${INSTALL_DIR}/README.md"
    cp -af "${src_root}/bot-python/." "${BOT_DIR}/"
    if [[ -d "${src_root}/src/assets/images" ]]; then
      mkdir -p "${INSTALL_DIR}/src/assets/images"
      cp -af "${src_root}/src/assets/images/." "${INSTALL_DIR}/src/assets/images/"
    fi
    log_ok "Files synced cleanly via HTTPS tarball (preserving .venv and .env)."
  fi

  if [[ "${has_env_backup}" -eq 1 ]]; then
    mkdir -p "${BOT_DIR}"
    cp -p "${tmp_dir}/.env.bak" "${ENV_FILE}"
    chmod 600 "${ENV_FILE}"
  fi
  rm -rf "${tmp_dir}"
  [[ -f "${INSTALL_DIR}/update.sh" ]] && chmod +x "${INSTALL_DIR}/update.sh"
  log_ok "Repository ready at ${INSTALL_DIR}."
}

setup_python_env() {
  log_info "Setting up Python virtual environment at ${VENV_DIR}..."
  python3 -m venv "${VENV_DIR}"
  "${VENV_DIR}/bin/pip" install --upgrade pip --quiet
  if [[ -f "${BOT_DIR}/requirements.txt" ]]; then
    "${VENV_DIR}/bin/pip" install -r "${BOT_DIR}/requirements.txt" --quiet
  else
    "${VENV_DIR}/bin/pip" install --quiet \
      "python-telegram-bot>=21.6" "Pillow>=10.4.0" "arabic-reshaper>=3.0.0" \
      "python-bidi>=0.6.0" "jdatetime>=5.0.0" "python-dotenv>=1.0.1" "httpx>=0.27.0"
  fi
  log_ok "Python dependencies installed."
}

download_persian_fonts() {
  local font_dir="${BOT_DIR}/fonts"
  mkdir -p "${font_dir}"

  if [[ ! -f "${font_dir}/Vazirmatn-Bold.ttf" ]]; then
    log_info "Downloading Vazirmatn-Bold.ttf Persian font..."
    curl -4fsSL --http1.1 "${VAZIR_BOLD_URL}" -o "${font_dir}/Vazirmatn-Bold.ttf" || log_warn "Could not download Vazirmatn-Bold.ttf; fallback font will be used."
  fi

  if [[ ! -f "${font_dir}/Vazirmatn-Regular.ttf" ]]; then
    log_info "Downloading Vazirmatn-Regular.ttf Persian font..."
    curl -4fsSL --http1.1 "${VAZIR_REG_URL}" -o "${font_dir}/Vazirmatn-Regular.ttf" || log_warn "Could not download Vazirmatn-Regular.ttf; fallback font will be used."
  fi

  # Copy generated base posters if present in repo assets
  local assets_dir="${BOT_DIR}/assets"
  mkdir -p "${assets_dir}"
  if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_usd_*.jpg" >/dev/null 2>&1; then
    cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_usd_*.jpg "${assets_dir}/base_poster_usd.jpg"
  fi
  if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_eur_*.jpg" >/dev/null 2>&1; then
    cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_eur_*.jpg "${assets_dir}/base_poster_eur.jpg"
  fi
  if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_gold_*.jpg" >/dev/null 2>&1; then
    cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_gold_*.jpg "${assets_dir}/base_poster_gold.jpg"
  fi
  if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_crypto_*.jpg" >/dev/null 2>&1; then
    cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_crypto_*.jpg "${assets_dir}/base_poster_crypto.jpg"
  fi
  if [[ -f "${INSTALL_DIR}/src/assets/images/stararz_logo.png" ]]; then
    cp -f "${INSTALL_DIR}/src/assets/images/stararz_logo.png" "${assets_dir}/stararz_logo.png"
  fi

  log_ok "Fonts, StarArz logo, and base poster assets configured."
}

configure_env() {
  mkdir -p "${BOT_DIR}"
  local current_token=""
  local current_miniapp=""
  local current_miniapp_enabled="false"
  local current_admins=""

  if [[ -f "${ENV_FILE}" ]]; then
    current_token="$(grep -E '^TELEGRAM_BOT_TOKEN=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
    current_miniapp="$(grep -E '^MINI_APP_URL=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
    current_miniapp_enabled="$(grep -E '^MINI_APP_ENABLED=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
    current_admins="$(grep -E '^ADMIN_USER_IDS=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
  fi

  echo ""
  echo -e "${BOLD}${CYAN}--- StarArz Configuration ---${NC}"
  echo -e "${DIM}Bot @username is detected automatically from your Telegram Bot Token.${NC}"
  read -rsp "Enter Telegram Bot Token from @BotFather (hidden; Enter to keep existing): " input_token
  echo ""
  if [[ -n "${input_token}" ]]; then
    current_token="${input_token}"
  fi

  if [[ -z "${current_token}" ]]; then
    log_warn "No TELEGRAM_BOT_TOKEN set yet. You can set it later via 'stararz' -> Option 2."
  fi

  echo -e "${DIM}Telegram Mini App can be toggled ON/OFF anytime via 'stararz' -> Option 10 or '/miniapp on|off'.${NC}"
  read -rp "Enable Telegram Mini App? [y/N] (current: ${current_miniapp_enabled:-false}): " enable_choice
  if [[ "${enable_choice,,}" == "y" || "${enable_choice,,}" == "yes" ]]; then
    current_miniapp_enabled="true"
    read -rp "Enter Mini App HTTPS URL [${current_miniapp:-https://your-domain/miniapp/}]: " input_miniapp
    if [[ -n "${input_miniapp}" ]]; then
      current_miniapp="${input_miniapp}"
    fi
  elif [[ "${enable_choice,,}" == "n" || "${enable_choice,,}" == "no" ]]; then
    current_miniapp_enabled="false"
  elif [[ -z "${current_miniapp_enabled}" ]]; then
    if [[ -n "${current_miniapp}" ]]; then
      current_miniapp_enabled="true"
    else
      current_miniapp_enabled="false"
    fi
  fi

  read -rp "Admin Telegram User IDs for /miniapp command (optional, comma-separated) [${current_admins}]: " input_admins
  if [[ -n "${input_admins}" ]]; then
    current_admins="${input_admins}"
  fi

  umask 077
  cat > "${ENV_FILE}" <<EOF
TELEGRAM_BOT_TOKEN="${current_token}"
MINI_APP_ENABLED="${current_miniapp_enabled}"
MINI_APP_URL="${current_miniapp}"
ADMIN_USER_IDS="${current_admins}"
EOF
  chmod 600 "${ENV_FILE}"
  log_ok "Configuration saved securely to ${ENV_FILE} (chmod 600)."
}

install_systemd_service() {
  log_info "Installing systemd service (${SERVICE_NAME})..."
  cat > "${SERVICE_FILE}" <<EOF
[Unit]
Description=StarArz Telegram Currency Poster & Group Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${BOT_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${VENV_DIR}/bin/python ${BOT_DIR}/bot.py
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable "${SERVICE_NAME}" >/dev/null 2>&1 || true

  # Optional lightweight Mini App backend service (binds to 127.0.0.1:8080 for Nginx/Caddy HTTPS proxy)
  cat > "/etc/systemd/system/${SERVICE_NAME}-miniapp.service" <<EOF
[Unit]
Description=StarArz Telegram Mini App Local HTTP Server (Proxy via HTTPS)
After=network-online.target

[Service]
Type=simple
WorkingDirectory=${BOT_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${VENV_DIR}/bin/python ${BOT_DIR}/miniapp_server.py
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  if grep -qE '^MINI_APP_URL="https://.+"$' "${ENV_FILE}" 2>/dev/null; then
    systemctl enable --now "${SERVICE_NAME}-miniapp" >/dev/null 2>&1 || true
  fi
  log_ok "Systemd services configured."
}

install_cli_shortcut() {
  if [[ -f "${INSTALL_DIR}/install.sh" ]]; then
    chmod +x "${INSTALL_DIR}/install.sh"
    [[ -f "${INSTALL_DIR}/update.sh" ]] && chmod +x "${INSTALL_DIR}/update.sh"
    ln -sf "${INSTALL_DIR}/install.sh" "${BIN_LINK}"
  else
    curl -4fsSL --http1.1 "${RAW_INSTALLER_URL}" -o "${BIN_LINK}"
    chmod +x "${BIN_LINK}"
  fi
  log_ok "Global command '${BOLD}stararz${NC}' installed. Run '${CYAN}stararz${NC}' anytime to open this menu."
}

start_service() {
  if [[ ! -f "${ENV_FILE}" ]] || ! grep -qE '^TELEGRAM_BOT_TOKEN=".+"$' "${ENV_FILE}"; then
    log_warn "TELEGRAM_BOT_TOKEN is empty. Please configure it first (Option 2)."
    return 1
  fi
  systemctl restart "${SERVICE_NAME}"
  sleep 1
  if systemctl is-active --quiet "${SERVICE_NAME}"; then
    log_ok "StarArz bot is now running."
  else
    log_err "Service failed to start. Check logs with: journalctl -u ${SERVICE_NAME} -n 30 --no-pager"
  fi
}

stop_service() {
  systemctl stop "${SERVICE_NAME}" 2>/dev/null || true
  log_ok "StarArz bot stopped."
}

show_status_badge() {
  if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
    echo -e "${GREEN}● ACTIVE (Running)${NC}"
  elif [[ -d "${INSTALL_DIR}" ]]; then
    echo -e "${YELLOW}○ STOPPED${NC}"
  else
    echo -e "${DIM}○ NOT INSTALLED${NC}"
  fi
}

show_miniapp_badge() {
  if [[ -f "${ENV_FILE}" ]] && grep -qE '^MINI_APP_ENABLED="?(true|1|on|yes)"?$' "${ENV_FILE}" 2>/dev/null; then
    local url
    url="$(grep -E '^MINI_APP_URL=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
    if [[ "${url}" == https://* ]]; then
      echo -e "${GREEN}● ENABLED${NC} ${DIM}(${url})${NC}"
      return
    fi
  fi
  echo -e "${YELLOW}○ DISABLED${NC}"
}

set_miniapp_state() {
  require_root
  local target="${1:-toggle}"
  if [[ ! -f "${ENV_FILE}" ]]; then
    log_err "Configuration file ${ENV_FILE} not found. Run Option 1 or 2 first."
    return 1
  fi

  local cur_enabled="false"
  local cur_url=""
  cur_enabled="$(grep -E '^MINI_APP_ENABLED=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
  cur_url="$(grep -E '^MINI_APP_URL=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"

  local next_enabled="false"
  if [[ "${target}" == "on" ]]; then
    next_enabled="true"
  elif [[ "${target}" == "off" ]]; then
    next_enabled="false"
  else
    if [[ "${cur_enabled}" == "true" ]]; then
      next_enabled="false"
    else
      next_enabled="true"
    fi
  fi

  if [[ "${next_enabled}" == "true" && "${cur_url}" != https://* ]]; then
    read -rp "Enter Mini App HTTPS URL (e.g. https://your-domain.ir/miniapp/): " cur_url
    if [[ "${cur_url}" != https://* ]]; then
      log_err "Mini App requires a valid https:// URL. Keeping Mini App OFF."
      return 1
    fi
  fi

  local cur_token cur_admins
  cur_token="$(grep -E '^TELEGRAM_BOT_TOKEN=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
  cur_admins="$(grep -E '^ADMIN_USER_IDS=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"

  umask 077
  cat > "${ENV_FILE}" <<EOF
TELEGRAM_BOT_TOKEN="${cur_token}"
MINI_APP_ENABLED="${next_enabled}"
MINI_APP_URL="${cur_url}"
ADMIN_USER_IDS="${cur_admins}"
EOF
  chmod 600 "${ENV_FILE}"

  if [[ "${next_enabled}" == "true" ]]; then
    systemctl enable --now "${SERVICE_NAME}-miniapp" >/dev/null 2>&1 || true
    log_ok "Telegram Mini App is now ENABLED (${cur_url})."
    echo -e "${DIM}Tip: Run '${CYAN}stararz panel${NC}${DIM}' (or Option 11) to view aaPanel / cPanel / Nginx setup paths & fields.${NC}"
  else
    systemctl disable --now "${SERVICE_NAME}-miniapp" >/dev/null 2>&1 || true
    log_ok "Telegram Mini App is now DISABLED."
  fi
  systemctl restart "${SERVICE_NAME}" 2>/dev/null || true
}

show_miniapp_panel_guide() {
  local miniapp_status="STOPPED"
  if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet "${SERVICE_NAME}-miniapp" 2>/dev/null; then
    miniapp_status="RUNNING (http://127.0.0.1:8080)"
  fi
  local cur_url=""
  if [[ -f "${ENV_FILE}" ]]; then
    cur_url="$(grep -E '^MINI_APP_URL=' "${ENV_FILE}" | cut -d'=' -f2- | tr -d '"' || true)"
  fi

  echo ""
  echo -e "${BOLD}${BLUE}====================================================================${NC}"
  echo -e "${BOLD}${CYAN}  ★ StarArz Mini App — Panel Setup Guide (aaPanel / cPanel / Nginx)${NC}"
  echo -e "${BOLD}${BLUE}====================================================================${NC}"
  echo -e "${BOLD}[1] Exact Code Paths & Type on This Server:${NC}"
  echo -e "  • Code Type / Runtime   : ${GREEN}Python 3 (WSGI + Built-in HTTP Server)${NC}"
  echo -e "  • App Root Directory    : ${CYAN}${BOT_DIR}${NC}"
  echo -e "  • Main Mini App File    : ${CYAN}${BOT_DIR}/miniapp_server.py${NC}"
  echo -e "  • cPanel WSGI Startup   : ${CYAN}${BOT_DIR}/passenger_wsgi.py${NC}"
  echo -e "  • WSGI Entry Callable   : ${YELLOW}application${NC}  ${DIM}(or miniapp_server:application)${NC}"
  echo -e "  • Required Files (Copy) : ${DIM}miniapp_server.py, passenger_wsgi.py, market_catalog.py, market_fetcher.py, assets/stararz_logo.png${NC}"
  echo -e "  • Python Virtualenv     : ${CYAN}${VENV_DIR}/bin/python${NC}"
  echo -e "  • Local HTTP Endpoint   : ${CYAN}http://127.0.0.1:8080${NC}  ${DIM}(Service: ${miniapp_status})${NC}"
  echo -e "  • Pip Requirement Only  : ${YELLOW}httpx${NC}  ${DIM}(No Pillow or Telegram token needed for Mini App!)${NC}"
  echo -e "  • Configured Public URL : ${CYAN}${cur_url:-Not set yet (set in Option 2 after SSL)}${NC}"
  echo ""
  echo -e "${BOLD}[2] aaPanel — Method A: Reverse Proxy (Easiest & Recommended):${NC}"
  echo -e "  1. First start local service: ${CYAN}systemctl enable --now stararz-miniapp${NC}"
  echo -e "  2. In aaPanel -> ${BOLD}Website${NC} -> Add Site (your domain, e.g. ${CYAN}mini.yourdomain.com${NC}) -> Enable ${BOLD}SSL (Let's Encrypt)${NC}"
  echo -e "  3. Open Site Settings -> ${BOLD}Reverse Proxy${NC} -> Add Reverse Proxy:"
  echo -e "       • Proxy Name  : ${YELLOW}stararz-miniapp${NC}"
  echo -e "       • Target URL  : ${GREEN}http://127.0.0.1:8080${NC}"
  echo -e "       • Sent Domain : ${GREEN}\$host${NC}"
  echo -e "       • Proxy Dir   : ${GREEN}/${NC}  ${DIM}(or /miniapp/ if sharing an existing website)${NC}"
  echo -e "  4. Put ${CYAN}https://mini.yourdomain.com/${NC} in ${CYAN}stararz${NC} -> Option 2 & run ${CYAN}stararz miniapp on${NC}"
  echo ""
  echo -e "${BOLD}[3] aaPanel — Method B: Python Project Manager (WSGI):${NC}"
  echo -e "  • Project Type / Mode   : ${GREEN}Python WSGI (Gunicorn / uWSGI)${NC}"
  echo -e "  • Path / Project Dir    : ${CYAN}${BOT_DIR}${NC}"
  echo -e "  • Startup File          : ${CYAN}miniapp_server.py${NC}  ${DIM}(or passenger_wsgi.py)${NC}"
  echo -e "  • WSGI Module:Callable  : ${YELLOW}miniapp_server:application${NC}"
  echo -e "  • Python Version        : ${YELLOW}Python 3.10+${NC}  ${DIM}(or venv: ${VENV_DIR})${NC}"
  echo -e "  • Port                  : ${YELLOW}8080${NC}  |  Map Domain + Enable SSL (HTTPS required by Telegram)"
  echo ""
  echo -e "${BOLD}[4] cPanel — Setup Python App (Passenger WSGI):${NC}"
  echo -e "  1. Upload these 5 items to a folder (e.g. ${CYAN}stararz-miniapp${NC}):"
  echo -e "       ${DIM}miniapp_server.py, passenger_wsgi.py, market_catalog.py, market_fetcher.py, assets/stararz_logo.png${NC}"
  echo -e "  2. Open ${BOLD}cPanel -> Setup Python App -> Create Application${NC}:"
  echo -e "       • Python Version           : ${YELLOW}3.10 or newer${NC}"
  echo -e "       • Application Root         : ${CYAN}stararz-miniapp${NC}"
  echo -e "       • Application URL          : ${CYAN}https://yourdomain.com/miniapp${NC}  ${DIM}(must have SSL/HTTPS)${NC}"
  echo -e "       • Application Startup File : ${GREEN}passenger_wsgi.py${NC}"
  echo -e "       • Application Entry Point  : ${GREEN}application${NC}"
  echo -e "  3. In cPanel Python App shell run: ${CYAN}pip install httpx${NC} -> Click ${BOLD}Restart${NC}."
  echo ""
  echo -e "${BOLD}[5] DirectAdmin / CyberPanel / Manual Nginx Config:${NC}"
  echo -e "  ${DIM}location /miniapp/ {${NC}"
  echo -e "  ${DIM}    proxy_pass http://127.0.0.1:8080/;${NC}"
  echo -e "  ${DIM}    proxy_set_header Host \$host;${NC}"
  echo -e "  ${DIM}    proxy_set_header X-Real-IP \$remote_addr;${NC}"
  echo -e "  ${DIM}}${NC}"
  echo -e "${BOLD}${BLUE}====================================================================${NC}"
}

full_install() {
  require_root
  install_system_packages
  sync_repository
  setup_python_env
  download_persian_fonts
  configure_env
  install_systemd_service
  install_cli_shortcut
  start_service || true

  echo ""
  echo -e "${GREEN}${BOLD}StarArz installation completed!${NC}"
  echo -e "Type ${CYAN}${BOLD}stararz${NC} anytime to open the management menu."
  echo -e "Type ${CYAN}${BOLD}stararz panel${NC} to see Mini App code paths & aaPanel / cPanel / Nginx settings."
  echo -e "${DIM}Tip: In @BotFather run /setprivacy -> Disable so StarArz replies automatically in groups.${NC}"
}

update_stararz() {
  require_root
  sync_repository
  setup_python_env
  download_persian_fonts
  install_cli_shortcut
  systemctl restart "${SERVICE_NAME}" 2>/dev/null || true
  if systemctl is-enabled --quiet "${SERVICE_NAME}-miniapp" 2>/dev/null; then
    systemctl restart "${SERVICE_NAME}-miniapp" 2>/dev/null || true
  fi
  log_ok "StarArz updated to the latest GitHub commit."
}

test_poster_render() {
  if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
    log_err "StarArz is not installed yet. Run Option 1 first."
    return 1
  fi
  log_info "Generating sample Persian USD poster with Pillow..."
  (cd "${BOT_DIR}" && "${VENV_DIR}/bin/python" poster_generator.py)
  if [[ -f "${BOT_DIR}/output/usd_poster.png" ]]; then
    log_ok "Sample poster generated at ${BOT_DIR}/output/usd_poster.png"
  fi
}

uninstall_stararz() {
  require_root
  read -rp "Are you sure you want to completely remove StarArz? [y/N]: " confirm
  if [[ "${confirm,,}" != "y" ]]; then
    log_info "Uninstall cancelled."
    return 0
  fi
  systemctl stop "${SERVICE_NAME}" 2>/dev/null || true
  systemctl disable "${SERVICE_NAME}" 2>/dev/null || true
  rm -f "${SERVICE_FILE}"
  systemctl daemon-reload 2>/dev/null || true
  rm -f "${BIN_LINK}"
  rm -rf "${INSTALL_DIR}"
  log_ok "StarArz has been completely uninstalled."
}

show_menu() {
  while true; do
    clear 2>/dev/null || true
    echo -e "${BOLD}${BLUE}============================================================${NC}"
    echo -e "${BOLD}${CYAN}   ★ StarArz — Telegram Currency Poster & Group Bot CLI${NC}"
    echo -e "${DIM}   GitHub: https://github.com/arimakomi/StarArz${NC}"
    echo -e "${BOLD}${BLUE}============================================================${NC}"
    echo -e "   Service Status : $(show_status_badge)"
    echo -e "   Mini App State : $(show_miniapp_badge)"
    echo -e "   Install Path   : ${DIM}${INSTALL_DIR}${NC}"
    echo -e "   CLI Command    : ${CYAN}stararz${NC}"
    echo -e "${BLUE}------------------------------------------------------------${NC}"
    echo -e "   ${BOLD}1)${NC} Install / Reinstall StarArz (Full Auto Setup)"
    echo -e "   ${BOLD}2)${NC} Configure Bot Token & Mini App URL (.env)"
    echo -e "   ${BOLD}3)${NC} Start StarArz Bot"
    echo -e "   ${BOLD}4)${NC} Stop StarArz Bot"
    echo -e "   ${BOLD}5)${NC} Restart StarArz Bot"
    echo -e "   ${BOLD}6)${NC} View Live Bot Logs (Ctrl+C to return)"
    echo -e "   ${BOLD}7)${NC} Update StarArz from GitHub"
    echo -e "   ${BOLD}8)${NC} Test Fast Pillow Poster Render (Benchmark)"
    echo -e "   ${BOLD}9)${NC} Uninstall StarArz Completely"
    echo -e "  ${BOLD}10)${NC} Toggle Telegram Mini App (ON / OFF)"
    echo -e "  ${BOLD}11)${NC} Mini App Code Paths & Panel Guide (aaPanel / cPanel / Nginx)"
    echo -e "   ${BOLD}0)${NC} Exit"
    echo -e "${BLUE}------------------------------------------------------------${NC}"
    read -rp "Select an option [0-11]: " choice

    case "${choice}" in
      1) full_install ;;
      2) require_root; configure_env; start_service || true ;;
      3) require_root; start_service || true ;;
      4) require_root; stop_service ;;
      5) require_root; systemctl restart "${SERVICE_NAME}" && log_ok "Restarted." ;;
      6) journalctl -u "${SERVICE_NAME}" -f -n 50 --no-pager || true ;;
      7) update_stararz ;;
      8) test_poster_render ;;
      9) uninstall_stararz ;;
      10) set_miniapp_state toggle ;;
      11) show_miniapp_panel_guide ;;
      0) echo "Goodbye!"; exit 0 ;;
      *) log_warn "Invalid selection. Choose a number between 0 and 11." ;;
    esac

    echo ""
    read -rp "Press Enter to return to the StarArz menu..." _
  done
}

# Support direct CLI arguments (e.g., stararz panel | stararz miniapp on | off | info)
case "${1:-menu}" in
  install)   full_install ;;
  start)     require_root; start_service ;;
  stop)      require_root; stop_service ;;
  restart)   require_root; systemctl restart "${SERVICE_NAME}" && log_ok "StarArz restarted." ;;
  status)    systemctl status "${SERVICE_NAME}" --no-pager || true ;;
  logs)      journalctl -u "${SERVICE_NAME}" -f -n 50 --no-pager ;;
  update)    update_stararz ;;
  test)      test_poster_render ;;
  panel)     show_miniapp_panel_guide ;;
  miniapp)
    if [[ "${2:-}" == "info" || "${2:-}" == "panel" ]]; then
      show_miniapp_panel_guide
    else
      set_miniapp_state "${2:-toggle}"
    fi
    ;;
  uninstall) uninstall_stararz ;;
  menu|*)    show_menu ;;
esac
