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
