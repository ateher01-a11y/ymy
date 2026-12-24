# Goods of the producer directory

Goods read from the own sites of companies in `prisma/data/producers.jsonl.gz`. They fill the catalog while the companies
have not joined: marked "approximate price", without photos, with a button that asks for photos and a quotation.

1. `python3 -I scripts/producer-items/crawl.py prisma/data/producers.jsonl.gz <out dir> --shard 0/4 --threads 100`
   (one process for each shard 0/4 … 3/4). Obeys robots.txt, makes a pause between pages, reads at most 45 pages and
   25 goods of a site. Takes facts only: name, brand, article number, characteristics, published price, address of the
   page and date. Texts and pictures are not collected. A repeated run skips the sites already in the folder; for fresh
   prices use a new folder. About two hours for the whole directory.
2. `npx tsx scripts/producer-items/build.ts <out dir> [report.json]` sorts the goods into the catalog's tree
   (`lexicon.ts` and the tree's own names) and writes `prisma/data/producer-items.jsonl.gz`. Goods of an unclear kind, news,
   services, arms, alcohol, tobacco and medicines are left out; the report lists a sample of what found no place.
3. The next deployment loads the file (`prisma/producer-items.ts`). Goods missing from it go, hidden ones stay hidden.

When a company confirms its page, its goods become unpublished drafts in its account and leave the directory.
