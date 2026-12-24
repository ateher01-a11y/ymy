# Goods of the producer directory

Goods read from the own sites of companies in `prisma/data/producers.jsonl.gz`. They fill the catalog while the companies
have not joined: marked "approximate price", without photos, with a button that asks for photos and a quotation.

1. `python3 -I scripts/producer-items/crawl.py prisma/data/producers.jsonl.gz <out dir> --shard 0/4 --threads 100`
   (one process for each shard 0/4 … 3/4). Obeys robots.txt, makes a pause between pages, reads at most 45 pages and
   25 goods of a site. Takes facts only: name, brand, article number, characteristics, published price, address of the
   page and date. Texts and pictures are not collected. A repeated run skips the sites already in the folder; for fresh
   prices use a new folder. About two hours for the whole directory.
2. `python3 -I scripts/producer-items/lines.py prisma/data/producers.jsonl.gz <out dir> --industries steel,agro --shard 0/4`
   Makers of metals, raw materials and farm goods have no shop: they name what they make in menus, headings and lists.
   This step collects those short names with the page they stand on, under the same rules.
3. `npx tsx scripts/producer-items/build.ts <out dir> [report.json]` sorts the goods into the catalog's tree
   (`lexicon.ts` and the tree's own names) and writes `prisma/data/producer-items.jsonl.gz`. Lines of step 2 are taken
   only when the whole line is the name of a commodity (`commodities.ts`, `gaps.ts`) and the company's industry fits. Goods of an unclear kind, news,
   services, arms, alcohol, tobacco and medicines are left out; the report lists a sample of what found no place.
   At the end the hand-made `corrections.tsv` is applied: a line moves one product to another kind, leaves it out (`-`) or
   renames it (`=Name`). The key is the hash of the page's address, so the corrections survive a new build.
4. The next deployment loads the file (`prisma/producer-items.ts`). Goods missing from it go, hidden ones stay hidden.

When a company confirms its page, its goods become unpublished drafts in its account and leave the directory.

To add companies, write a list `site|name|country|city|industries[|trusted]` and run
`python3 -I scripts/producer-items/add-producers.py prisma/data/producers.jsonl.gz list.txt`: a company is added when its
site answers and names it. Then run steps 1 and 2 with `--only` / `--source web:` for the new ones and step 3 for all.
