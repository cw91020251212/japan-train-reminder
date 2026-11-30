#!/bin/sh
# Next's native binary cannot be written on this project store (EINVAL).
# Install dependencies on a normal disk and run the app from there,
# with source still read from this directory.
set -e
APP="$(CDPATH= cd -- "$(dirname "$0")" && pwd)"
DEPS="${JTR_DEPS:-/tmp/jtr-deps}"
WORK="${JTR_WORK:-/tmp/jtr-app}"
mkdir -p "$DEPS" "$WORK"
cp "$APP/package.json" "$DEPS/package.json"
if [ ! -x "$DEPS/node_modules/.bin/next" ] || [ ! -d "$DEPS/node_modules/tesseract.js" ]; then
  npm install --prefix "$DEPS" --no-audit --no-fund
fi
ln -sfn "$DEPS/node_modules" "$WORK/node_modules"
# Replace leftover real directories so the link is not nested inside them.
for name in app lib components data public; do
  if [ -e "$WORK/$name" ] && [ ! -L "$WORK/$name" ]; then
    rm -rf "$WORK/$name"
  fi
  ln -sfn "$APP/$name" "$WORK/$name"
done
ln -sfn "$APP/next.config.ts" "$WORK/next.config.ts"
ln -sfn "$APP/tsconfig.json" "$WORK/tsconfig.json"
ln -sfn "$APP/package.json" "$WORK/package.json"
ln -sfn "$APP/vitest.config.ts" "$WORK/vitest.config.ts"
cd "$WORK"
export NODE_PATH="$DEPS/node_modules${NODE_PATH:+:$NODE_PATH}"
if [ "${1:-dev}" = "test" ]; then
  exec "$DEPS/node_modules/.bin/vitest" run
fi
exec "$DEPS/node_modules/.bin/next" dev -H 127.0.0.1 -p "${PORT:-3456}"
