#!/usr/bin/env bash
# ==============================================================================
# StarArz — Fast One-Line Updater (Resistant to Git/GnuTLS Handshake Errors)
# Repository : https://github.com/arimakomi/StarArz
# Quick Run  : bash <(curl -4Ls --http1.1 https://raw.githubusercontent.com/arimakomi/StarArz/main/update.sh)
# ==============================================================================

set -euo pipefail

REPO_OWNER="arimakomi"
REPO_NAME="StarArz"
BRANCH="main"
REPO_URL="https://github.com/${REPO_OWNER}/${REPO_NAME}.git"
TARBALL_URLS=(
  "https://codeload.github.com/${REPO_OWNER}/${REPO_NAME}/tar.gz/refs/heads/${BRANCH}"
  "https://github.com/${REPO_OWNER}/${REPO_NAME}/archive/refs/heads/${BRANCH}.tar.gz"
)

INSTALL_DIR="/opt/stararz"
BOT_DIR="${INSTALL_DIR}/bot-python"
VENV_DIR="${INSTALL_DIR}/.venv"
ENV_FILE="${BOT_DIR}/.env"
SERVICE_NAME="stararz"
BIN_LINK="/usr/local/bin/stararz"

VAZIR_BOLD_URL="https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Bold.ttf"
VAZIR_REG_URL="https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Regular.ttf"

if [[ -t 1 ]]; then
  RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
  CYAN='\033[0;36m'; BOLD='\033[1m'; DIM='\033[2m'; NC='\033[0m'
else
  RED=''; GREEN=''; YELLOW=''; CYAN=''; BOLD=''; DIM=''; NC=''
fi

log_info() { echo -e "${CYAN}[INFO]${NC} $*"; }
log_ok()   { echo -e "${GREEN}[OK]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_err()  { echo -e "${RED}[ERROR]${NC} $*" >&2; }

if [[ "${EUID}" -ne 0 ]]; then
  log_err "Please run as root (sudo)."
  exit 1
fi

echo -e "${BOLD}${CYAN}============================================================${NC}"
echo -e "${BOLD}${CYAN}   ★ StarArz — Fast Safe Updater (Git + OpenSSL Tarball)${NC}"
echo -e "${BOLD}${CYAN}============================================================${NC}"

# 1. Backup .env safely before any file sync
TMP_BACKUP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_BACKUP_DIR}"' EXIT

if [[ -f "${ENV_FILE}" ]]; then
  cp -p "${ENV_FILE}" "${TMP_BACKUP_DIR}/.env.bak"
  chmod 600 "${TMP_BACKUP_DIR}/.env.bak"
  log_info "Backed up existing .env configuration."
fi

# 2. Try resilient Git fetch first (HTTP/1.1 + low-speed guard), then automatic curl tarball fallback
update_via_git() {
  if [[ ! -d "${INSTALL_DIR}/.git" ]]; then
    return 1
  fi
  log_info "Trying Git update over HTTP/1.1..."
  if git -C "${INSTALL_DIR}" \
      -c http.version=HTTP/1.1 \
      -c http.postBuffer=524288000 \
      -c http.lowSpeedLimit=1000 \
      -c http.lowSpeedTime=15 \
      fetch --depth 1 origin "${BRANCH}" --quiet 2>/dev/null; then
    git -C "${INSTALL_DIR}" reset --hard "origin/${BRANCH}" --quiet
    log_ok "Updated via Git."
    return 0
  fi
  return 1
}

update_via_tarball() {
  log_warn "Git TLS/GnuTLS handshake failed — switching to OpenSSL curl tarball download (IPv4 + HTTP/1.1)..."
  local archive="${TMP_BACKUP_DIR}/stararz.tar.gz"
  local downloaded=0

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
    log_err "Could not download StarArz archive from GitHub. Check server internet/DNS or set HTTPS_PROXY."
    exit 1
  fi

  local extract_dir="${TMP_BACKUP_DIR}/extracted"
  mkdir -p "${extract_dir}"
  tar -xzf "${archive}" -C "${extract_dir}"

  local src_root
  src_root="$(find "${extract_dir}" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  if [[ -z "${src_root}" || ! -d "${src_root}/bot-python" ]]; then
    log_err "Downloaded archive is incomplete (bot-python folder missing)."
    exit 1
  fi

  mkdir -p "${INSTALL_DIR}" "${BOT_DIR}"
  # Sync updated project files cleanly without touching .venv or .env
  cp -af "${src_root}/install.sh" "${INSTALL_DIR}/install.sh"
  [[ -f "${src_root}/update.sh" ]] && cp -af "${src_root}/update.sh" "${INSTALL_DIR}/update.sh"
  [[ -f "${src_root}/README.md" ]] && cp -af "${src_root}/README.md" "${INSTALL_DIR}/README.md"
  cp -af "${src_root}/bot-python/." "${BOT_DIR}/"
  if [[ -d "${src_root}/src/assets/images" ]]; then
    mkdir -p "${INSTALL_DIR}/src/assets/images"
    cp -af "${src_root}/src/assets/images/." "${INSTALL_DIR}/src/assets/images/"
  fi
  log_ok "Files updated cleanly via HTTPS tarball."
}

if ! update_via_git; then
  update_via_tarball
fi

# 3. Restore .env with strict permissions
if [[ -f "${TMP_BACKUP_DIR}/.env.bak" ]]; then
  cp -p "${TMP_BACKUP_DIR}/.env.bak" "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  log_ok "Restored .env (chmod 600)."
fi

# 4. Sync transparent logo, base posters, and Persian fonts
mkdir -p "${BOT_DIR}/fonts" "${BOT_DIR}/assets"
if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_usd_*.jpg" >/dev/null 2>&1; then
  cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_usd_*.jpg "${BOT_DIR}/assets/base_poster_usd.jpg"
fi
if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_eur_*.jpg" >/dev/null 2>&1; then
  cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_eur_*.jpg "${BOT_DIR}/assets/base_poster_eur.jpg"
fi
if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_gold_*.jpg" >/dev/null 2>&1; then
  cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_gold_*.jpg "${BOT_DIR}/assets/base_poster_gold.jpg"
fi
if compgen -G "${INSTALL_DIR}/src/assets/images/poster_bg_crypto_*.jpg" >/dev/null 2>&1; then
  cp -f "${INSTALL_DIR}"/src/assets/images/poster_bg_crypto_*.jpg "${BOT_DIR}/assets/base_poster_crypto.jpg"
fi
if [[ -f "${INSTALL_DIR}/src/assets/images/stararz_logo.png" ]]; then
  cp -f "${INSTALL_DIR}/src/assets/images/stararz_logo.png" "${BOT_DIR}/assets/stararz_logo.png"
fi
if [[ ! -f "${BOT_DIR}/fonts/Vazirmatn-Bold.ttf" ]]; then
  curl -4fsSL --http1.1 "${VAZIR_BOLD_URL}" -o "${BOT_DIR}/fonts/Vazirmatn-Bold.ttf" || true
fi
if [[ ! -f "${BOT_DIR}/fonts/Vazirmatn-Regular.ttf" ]]; then
  curl -4fsSL --http1.1 "${VAZIR_REG_URL}" -o "${BOT_DIR}/fonts/Vazirmatn-Regular.ttf" || true
fi

# 5. Refresh Python venv dependencies
if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
  log_info "Creating Python virtual environment..."
  python3 -m venv "${VENV_DIR}"
fi
log_info "Syncing Python dependencies..."
if [[ -f "${BOT_DIR}/requirements.txt" ]]; then
  "${VENV_DIR}/bin/pip" install -r "${BOT_DIR}/requirements.txt" --quiet
fi

# 6. Refresh global CLI command (stararz) and miniapp systemd service if missing
chmod +x "${INSTALL_DIR}/install.sh"
[[ -f "${INSTALL_DIR}/update.sh" ]] && chmod +x "${INSTALL_DIR}/update.sh"
ln -sf "${INSTALL_DIR}/install.sh" "${BIN_LINK}"

if [[ ! -f "/etc/systemd/system/${SERVICE_NAME}-miniapp.service" ]]; then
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
  systemctl daemon-reload >/dev/null 2>&1 || true
fi

# 7. Restart services
if systemctl list-unit-files | grep -q "^${SERVICE_NAME}\.service"; then
  systemctl restart "${SERVICE_NAME}" || true
fi
if systemctl is-enabled --quiet "${SERVICE_NAME}-miniapp" 2>/dev/null; then
  systemctl restart "${SERVICE_NAME}-miniapp" || true
fi

sleep 1
echo ""
if systemctl is-active --quiet "${SERVICE_NAME}" 2>/dev/null; then
  log_ok "StarArz updated and running! Run '${CYAN}stararz${NC}' for menu or '${CYAN}stararz panel${NC}' for aaPanel/cPanel setup."
else
  log_warn "StarArz files updated. Start the bot via '${CYAN}stararz start${NC}' or check '${CYAN}stararz logs${NC}'."
fi
