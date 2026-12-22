#!/bin/sh
# Build on Vercel: migrations and the first demo seed go through the direct (unpooled) Neon
# connection when it exists; the app itself uses the pooled DATABASE_URL.
set -e
DIRECT="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}"
npx prisma generate
DATABASE_URL="$DIRECT" npx prisma migrate deploy
DATABASE_URL="$DIRECT" npx tsx scripts/deploy-db.ts
DATABASE_URL="$DIRECT" npx tsx --require ./scripts/server-only.cjs scripts/load-tariffs.ts
DATABASE_URL="$DIRECT" npx tsx scripts/blog-build.ts
npx next build
