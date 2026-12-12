#!/usr/bin/env bash
# Create, rotate, or revoke the Cloudflare Access service token for comfy-bot.
#
# The script prints the client secret once. It writes no secret to disk.
# Required environment:
#   CF_API_TOKEN   account API token with Access: Apps and Policies Edit and
#                  Access: Service Tokens Edit
#   CF_ACCOUNT_ID  Cloudflare account id
# Optional:
#   BOT_HOST       default comfy-bot.bkmcoding.com
#   APP_NAME       default NuLaunchpad ComfyUI bot
#   TOKEN_NAME     default tibblesbot-comfy
#   CF_APP_ID      skip the lookup by hostname
#
#   ./access-token.sh create          app (if missing) + token + policy
#   ./access-token.sh rotate          new token + policy; the old token keeps working
#   ./access-token.sh revoke <id>     delete an old token and its policies
#   ./access-token.sh list            show the app id and token ids
set -euo pipefail

API=https://api.cloudflare.com/client/v4
: "${CF_API_TOKEN:?set CF_API_TOKEN}"
: "${CF_ACCOUNT_ID:?set CF_ACCOUNT_ID}"
HOST=${BOT_HOST:-comfy-bot.bkmcoding.com}
APP_NAME=${APP_NAME:-NuLaunchpad ComfyUI bot}
TOKEN_NAME=${TOKEN_NAME:-tibblesbot-comfy}

api() {
  curl --fail-with-body -sS \
    -H "Authorization: Bearer $CF_API_TOKEN" \
    -H "Content-Type: application/json" \
    "$@"
}

fail() { echo "error: $*" >&2; exit 1; }

find_app() {
  api "$API/accounts/$CF_ACCOUNT_ID/access/apps?per_page=100" |
    python3 -c '
import json, sys
host = sys.argv[1]
for app in json.load(sys.stdin)["result"]:
    if app.get("domain") == host:
        print(app["id"])
        break
' "$HOST"
}

ensure_app() {
  local app_id=${CF_APP_ID:-}
  if [ -z "$app_id" ]; then app_id=$(find_app); fi
  if [ -z "$app_id" ]; then
    app_id=$(api -X POST "$API/accounts/$CF_ACCOUNT_ID/access/apps" --data @- <<JSON |
{"name":"$APP_NAME","domain":"$HOST","type":"self_hosted","session_duration":"24h","app_launcher_visible":false}
JSON
      python3 -c 'import json,sys; print(json.load(sys.stdin)["result"]["id"])')
    echo "created Access app $app_id ($HOST)" >&2
  fi
  printf '%s' "$app_id"
}

new_token() {
  local resp
  resp=$(api -X POST "$API/accounts/$CF_ACCOUNT_ID/access/service_tokens" \
    --data "{\"name\":\"$TOKEN_NAME\"}")
  TOKEN_ID=$(printf '%s' "$resp" | python3 -c 'import json,sys; print(json.load(sys.stdin)["result"]["id"])')
  CLIENT_ID=$(printf '%s' "$resp" | python3 -c 'import json,sys; print(json.load(sys.stdin)["result"]["client_id"])')
  CLIENT_SECRET=$(printf '%s' "$resp" | python3 -c 'import json,sys; print(json.load(sys.stdin)["result"]["client_secret"])')
}

add_policy() {
  local app_id=$1 token_id=$2 label=${3:-}
  api -X POST "$API/accounts/$CF_ACCOUNT_ID/access/apps/$app_id/policies" --data @- >/dev/null <<JSON
{"name":"$TOKEN_NAME $label","decision":"non_identity","include":[{"service_token":{"token_id":"$token_id"}}]}
JSON
}

print_creds() {
  local app_id=$1
  cat <<TXT
client_id=$CLIENT_ID
client_secret=$CLIENT_SECRET
token_id=$TOKEN_ID
app_id=$app_id

Set these in tibblesbotbig/.env, then restart the bot:
COMFYUI_URL=https://$HOST
COMFYUI_CF_ACCESS_CLIENT_ID=$CLIENT_ID
COMFYUI_CF_ACCESS_CLIENT_SECRET=$CLIENT_SECRET
TXT
  echo "# The secret is shown once. Store it in the bot .env, not in git."
}

case ${1:-} in
  create)
    app_id=$(ensure_app)
    new_token
    add_policy "$app_id" "$TOKEN_ID"
    print_creds "$app_id"
    ;;
  rotate)
    app_id=$(ensure_app)
    new_token
    add_policy "$app_id" "$TOKEN_ID" "rotation $(date +%Y%m%d)"
    echo "old token still works; update the bot, test, then: $0 revoke <old-id>" >&2
    print_creds "$app_id"
    ;;
  revoke)
    [ $# -eq 2 ] || fail "usage: $0 revoke <token-id>"
    app_id=${CF_APP_ID:-$(find_app)}
    [ -n "$app_id" ] || fail "Access app not found for $HOST"
    api "$API/accounts/$CF_ACCOUNT_ID/access/apps/$app_id/policies?per_page=100" |
      python3 -c '
import json, sys
token = sys.argv[1]
for policy in json.load(sys.stdin)["result"]:
    for item in policy.get("include", []):
        if item.get("service_token", {}).get("token_id") == token:
            print(policy["id"])
' "$2" |
      while read -r policy_id; do
        [ -n "$policy_id" ] || continue
        api -X DELETE "$API/accounts/$CF_ACCOUNT_ID/access/apps/$app_id/policies/$policy_id" >/dev/null
        echo "deleted policy $policy_id"
      done
    api -X DELETE "$API/accounts/$CF_ACCOUNT_ID/access/service_tokens/$2" >/dev/null
    echo "revoked token $2"
    ;;
  list)
    app_id=${CF_APP_ID:-$(find_app)}
    echo "app_id=${app_id:-none}"
    api "$API/accounts/$CF_ACCOUNT_ID/access/service_tokens?per_page=100" |
      python3 -c '
import json, sys
for token in json.load(sys.stdin)["result"]:
    print(token["id"], token["name"], token.get("created_at", ""), token.get("expires_at", ""))
'
    ;;
  *)
    fail "usage: $0 create|rotate|revoke <token-id>|list"
    ;;
esac
