-- Words of a producer's item for search: those of its name weigh A, brand, article number and characteristics D.
ALTER TABLE "ProducerItem" ADD COLUMN "words" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple'::regconfig, translate(lower("name"), 'ё', 'е')), 'A') || to_tsvector('simple'::regconfig, "search")
) STORED;

-- CreateIndex
CREATE INDEX "ProducerItem_words_idx" ON "ProducerItem" USING GIN ("words");
