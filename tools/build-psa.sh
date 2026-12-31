#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
MODE="${PSA_BUILD_MODE:-staging}"
if [[ "$MODE" != staging && "$MODE" != production ]]; then echo "Invalid PSA_BUILD_MODE: $MODE" >&2; exit 1; fi
export PSA_BUILD_MODE="$MODE"
if [[ "$MODE" == staging && -n "${CF_PAGES_URL:-}" && -z "${PSA_STAGING_HOST:-}" ]]; then export PSA_STAGING_HOST="${CF_PAGES_URL#https://}"; fi
# Preserve Welcome.md in the source vault/repository; deploy it as Quartz's root index.
# A temporary content copy keeps selective publishing paths stable.
TMP_CONTENT="$(mktemp -d)"
trap 'rm -rf "$TMP_CONTENT"' EXIT
cp -R content/. "$TMP_CONTENT/"
if [[ -f "$TMP_CONTENT/Welcome.md" ]]; then
  mv -f "$TMP_CONTENT/Welcome.md" "$TMP_CONTENT/index.md"
fi
python3 tools/normalize-published-math.py "$TMP_CONTENT"
node quartz/bootstrap-cli.mjs build -d "$TMP_CONTENT" -o dist
if [[ "$MODE" == production ]]; then
  # Keep the Pages hostname out of search results after the custom domain goes live.
  printf 'https://psa-quartz-library.pages.dev/*\n  X-Robots-Tag: noindex\n' > dist/_headers
  printf 'User-agent: *\nAllow: /\nSitemap: https://docs.primesystemsacademy.com/sitemap.xml\n' > dist/robots.txt
else
  printf 'User-agent: *\nDisallow: /\n' > dist/robots.txt
  printf '/*\n  X-Robots-Tag: noindex, nofollow\n' > dist/_headers
fi
if [[ -f migration/legacy-urls.json ]]; then
  python3 tools/verify-migration.py
  node --import tsx tools/retired-pages.mjs
fi
