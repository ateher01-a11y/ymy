-- SEO articles: topic group and FAQ per language
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "topic" TEXT;
ALTER TABLE "Post" ADD COLUMN IF NOT EXISTS "faq" JSONB;
CREATE INDEX IF NOT EXISTS "Post_topic_idx" ON "Post"("topic");
