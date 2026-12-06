#!/bin/sh
set -eu
test "$NODE_ENV" = production
node scripts/production-validate.mjs
# Keep migration and reference-data failures fatal. Never run demo seed here.
./node_modules/.bin/prisma migrate deploy --config prisma.config.ts
./node_modules/.bin/tsx packages/database/prisma/production-bootstrap.ts reference
exec node apps/api/dist/main.js
