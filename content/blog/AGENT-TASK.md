# Task: write (or rewrite) one blog topic by the YMY writing skill
Work only inside /home/user/ymy/content/blog/<slug>/. Do not run git, do not edit code, do not touch other topics.
1. Read content/blog/WRITING.md fully: it is the skill and every rule is a requirement. Read content/platform-facts.md,
   the topic row in content/blog/plan.tsv (main query `ru_query`, the cluster and the neighbouring topics, which you link
   instead of repeating) and the reference article diesel-fuel-wholesale-buyer-guide/ru.json.
2. Existing files of the topic are only a rough draft. Write the text anew for the main query and its sub-questions.
3. Check every fact (standards, grades, limits, HS codes, laws, rates, physical values) with WebSearch/WebFetch in
   primary or reliable sources; put the sources in `sources`. Unconfirmed = remove. Never invent experience, clients,
   cases, quotes, prices or statistics.
4. Russian first. Then each language listed in `langs` (all 10 if empty), written for that market with its real search
   phrases, same facts and figure data, localized /catalog?q= links.
5. Run `npx tsx scripts/blog-lint.ts --only=<slug>` and `npx tsx scripts/blog-build.ts --check --only=<slug>` and fix
   every ✗. For Russian run `node scripts/advego.cjs <slug> ru` and rework until water ≤ 65% (target 60%) and classic nausea ≤ 4.5.
6. Reply: slug, lint result per language, Advego numbers, and the facts you checked with their URLs.
After you, the control agent (REVIEW-TASK.md) checks the topic; only languages it passes are published.

## Lessons from the control rounds (2026-12-23)

- Every number must be in a source you actually opened and that opens without a login or bot wall. spglobal.com/Platts, AMSA and laws.justice.gc.ca block agents: use imo.org / wwwcdn.imo.org PDFs, meganorm.ru, docs.cntd.ru, eec.eaeunion.org, alta.ru instead. A catalogue card is not a source for a rule's content.
- A garbled table read by a summary is not confirmation: if the cell is unclear, leave the number out.
- Per-grade standards (высший/первый сорт, classes 0–4, DMA/DMZ/DMB): give the number for each grade or say which grade it is.
- Name the edition you quote and check whether it was replaced (ГОСТ 32513-2023, ГОСТ Р 52056-2025, ГОСТ 1510-2022 …).
- Never paste the search query as a quoted phrase or "Ответ на запрос…". If it can't sit in a grammatical sentence, reword `ru_query` in plan.tsv to how a person would search and say so.
- Sentence-length CV ≥0.40 (the lint enforces it), no meta lead-ins ("Ниже собраны…"), no «представляет собой»/«является».
- One method, stated once, used the same way in body, figures and FAQ.
- Figures: a "compare" table's `columns[0]` is the header of the row-label column, so each row has `columns.length - 1` values. "steps" items are objects `{ "title": "...", "text": "..." }`, never plain strings. The build check draws every figure and fails on either mistake.
- Non-Russian versions: the market's main query (for en: main_query in /mnt/project-files/portal/seo-writing/openseo-en-keywords.tsv) must be in metaTitle, title, the first paragraph and 2+ H2s. Link only to sibling articles that are published in that language (plan.tsv `langs`); links go without a language prefix. Wikipedia alone is not a source for numbers.
