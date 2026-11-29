#!/bin/sh
# Deploy blitzball-rooms. Reads CLOUDFLARE_API_TOKEN from the environment and does not print it.
set -eu
cd "$(dirname "$0")"
if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
  echo "CLOUDFLARE_API_TOKEN is not set" >&2
  exit 1
fi
exec npx wrangler deploy
