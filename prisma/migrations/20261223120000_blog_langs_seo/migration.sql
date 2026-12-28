-- Blog: languages a post is published in (empty = all) and per-language SEO extras (page title, sources).
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "langs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "seo" JSONB;
