#!/bin/sh
# Build on Vercel: migrations and the first demo seed go through the direct (unpooled) Neon
# connection when it exists; the app itself uses the pooled DATABASE_URL.
set -e
DIRECT="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}"
npx prisma generate
DATABASE_URL="$DIRECT" npx prisma migrate deploy
# Previews of other branches share the demo database, which the demo deployments fill. Loading it on every push of
# every branch wakes the database for minutes, so previews only migrate.
if [ "$VERCEL_ENV" = preview ] && [ "$VERCEL_GIT_COMMIT_REF" != demo ]; then
  echo "Preview of $VERCEL_GIT_COMMIT_REF: data loading skipped"
  # The articles' pictures are files of the build, so a preview draws its own.
  npx tsx scripts/blog-build.ts --images
else
  DATABASE_URL="$DIRECT" npx tsx scripts/deploy-db.ts
  DATABASE_URL="$DIRECT" npx tsx --require ./scripts/server-only.cjs scripts/load-tariffs.ts
  DATABASE_URL="$DIRECT" npx tsx scripts/blog-build.ts
fi
npx next build
