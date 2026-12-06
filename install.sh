#!/usr/bin/env bash
# ==============================================================================
# StarArz — Quick Linux Installer & Interactive Management CLI (stararz)
# Repository: https://github.com/arimakomi/StarArz
# Usage: bash <(curl -Ls https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh)
# ==============================================================================

set -euo pipefail

REPO_URL="https://github.com/arimakomi/StarArz.git"
RAW_INSTALLER_URL="https://raw.githubusercontent.com/arimakomi/StarArz/main/install.sh"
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
  if [[ -d "${INSTALL_DIR}/.git" ]]; then
    log_info "Updating existing StarArz repository in ${INSTALL_DIR}..."
    git -C "${INSTALL_DIR}" fetch --all --quiet
    git -C "${INSTALL_DIR}" reset --hard origin/main --quiet || git -C "${INSTALL_DIR}" pull --ff-only --quiet
  else
    log_info "Cloning StarArz from ${REPO_URL}..."
    rm -rf "${INSTALL_DIR}"
    git clone --depth 1 "${REPO_URL}" "${INSTALL_DIR}"
  fi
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
    curl -fsSL "${VAZIR_BOLD_URL}" -o "${font_dir}/Vazirmatn-Bold.ttf" || log_warn "Could not download Vazirmatn-Bold.ttf; fallback font will be used."
  fi

  if [[ ! -f "${font_dir}/Vazirmatn-Regular.ttf" ]]; then
    log_info "Downloading Vazirmatn-Regular.ttf Persian font..."
    curl -fsSL "${VAZIR_REG_URL}" -o "${font_dir}/Vazirmatn-Regular.ttf" || log_warn "Could not download Vazirmatn-Regular.ttf; fallback font will be used."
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
    ln -sf "${INSTALL_DIR}/install.sh" "${BIN_LINK}"
  else
    curl -fsSL "${RAW_INSTALLER_URL}" -o "${BIN_LINK}"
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
  else
    systemctl disable --now "${SERVICE_NAME}-miniapp" >/dev/null 2>&1 || true
    log_ok "Telegram Mini App is now DISABLED."
  fi
  systemctl restart "${SERVICE_NAME}" 2>/dev/null || true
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
  echo -e "${DIM}Tip: In @BotFather run /setprivacy -> Disable so StarArz replies automatically in groups.${NC}"
}

update_stararz() {
  require_root
  sync_repository
  setup_python_env
  download_persian_fonts
  install_cli_shortcut
  systemctl restart "${SERVICE_NAME}" 2>/dev/null || true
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
    echo -e "   ${BOLD}0)${NC} Exit"
    echo -e "${BLUE}------------------------------------------------------------${NC}"
    read -rp "Select an option [0-10]: " choice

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
      0) echo "Goodbye!"; exit 0 ;;
      *) log_warn "Invalid selection. Choose a number between 0 and 10." ;;
    esac

    echo ""
    read -rp "Press Enter to return to the StarArz menu..." _
  done
}

# Support direct CLI arguments (e.g., stararz miniapp on | off | start | stop | restart | logs | update)
case "${1:-menu}" in
  install)   full_install ;;
  start)     require_root; start_service ;;
  stop)      require_root; stop_service ;;
  restart)   require_root; systemctl restart "${SERVICE_NAME}" && log_ok "StarArz restarted." ;;
  status)    systemctl status "${SERVICE_NAME}" --no-pager || true ;;
  logs)      journalctl -u "${SERVICE_NAME}" -f -n 50 --no-pager ;;
  update)    update_stararz ;;
  test)      test_poster_render ;;
  miniapp)   set_miniapp_state "${2:-toggle}" ;;
  uninstall) uninstall_stararz ;;
  menu|*)    show_menu ;;
esac
