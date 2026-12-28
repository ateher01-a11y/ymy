-- SEO articles: key phrases per language (meta keywords, JSON-LD keywords)
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "keywords" JSONB;
