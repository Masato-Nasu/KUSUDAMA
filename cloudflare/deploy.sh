#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/app"
for file in page.tsx layout.tsx globals.css opening-sound.ts opening-media.ts scene.tsx sent-gifts.tsx; do cp "$root/app/$file" "$stage/app/"; done
cp -R "$root/public" "$stage/"
cp "$root/postcss.config.mjs" "$root/cloudflare/next.config.mjs" "$root/cloudflare/package.json" "$root/cloudflare/package-lock.json" "$stage/"
mkdir -p "$stage/lib"
for file in gifts.js export-name.js message-layout.js; do cp "$root/lib/$file" "$stage/lib/"; done
cp -R "$root/cloudflare/functions" "$stage/"
cd "$stage"
npm ci
NEXT_TELEMETRY_DISABLED=1 npx next build --webpack
npx --yes wrangler@4 pages deploy out --project-name masato-kusudama --branch main
