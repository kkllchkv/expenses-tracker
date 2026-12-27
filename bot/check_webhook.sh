#!/bin/bash
# Показывает, куда Telegram шлёт сообщения бота и какая была последняя ошибка.
set -euo pipefail
read -rsp "Токен от BotFather: " TOKEN; echo
curl -sS --config - <<CONFIG
url = "https://api.telegram.org/bot$TOKEN/getWebhookInfo"
CONFIG
echo
