#!/bin/bash
# Fills a local database with the sample data, starts the Cloudflare version of the API and tests it. Same as on GitHub.
# Needs only node: no Cloudflare account, and nothing goes online.
set -e
cd "$(dirname "$0")/../worker"
[ -d node_modules ] || npm ci --no-fund --no-audit
npm run data
npx wrangler d1 execute gas-station-maps --local --file data.sql --yes > /dev/null
npx wrangler dev --port 8787 --ip 127.0.0.1 > wrangler.log 2>&1 &
trap "kill $!" EXIT
for i in $(seq 100); do curl -s -o /dev/null http://127.0.0.1:8787/ && break; sleep 0.3; done
API=http://127.0.0.1:8787 node --test ../tests/api.test.js || { tail -20 wrangler.log; exit 1; }
