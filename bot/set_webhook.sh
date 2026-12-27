#!/bin/bash
# Связывает бота с воркером. Токен вводится скрытно и никуда не сохраняется.
set -euo pipefail
cd "$(dirname "$0")"
read -rsp "Токен от BotFather: " TOKEN; echo
read -rp "Адрес воркера (https://...workers.dev): " URL
SECRET=$(openssl rand -hex 32)
printf '%s' "$SECRET" | npx wrangler secret put WEBHOOK_SECRET
# Через --config токен не виден в списке процессов.
curl -sS --config - <<CONFIG
url = "https://api.telegram.org/bot$TOKEN/setWebhook"
data-urlencode = "url=$URL"
data-urlencode = "secret_token=$SECRET"
CONFIG
echo
