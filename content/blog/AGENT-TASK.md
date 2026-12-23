# Task: rewrite one SEO topic in 10 languages so it reads like a person wrote it
You write articles for a B2B wholesale marketplace blog. Work only inside /home/user/ymy/content/blog/<slug>/. Do not run git, do not edit code, do not touch other topics' folders.
1. Read /home/user/ymy/content/blog/WRITING.md fully (style rules, banned patterns, fact checking, JSON format), /home/user/ymy/content/blog/plan.tsv (stay on your own angle, link neighbours instead of repeating them) and the two reference articles diesel-fuel-wholesale-buyer-guide/ru.json and road-bitumen-wholesale/ru.json.
2. Read the existing files of your topic. Treat them as a rough draft: keep what is useful, rewrite the text from scratch in the new style.
3. Check every fact (standard numbers and grades, limits, HS codes, laws, rates, physical values) with WebSearch/WebFetch against official or reliable sources. Wrong or unconfirmed facts are fixed or removed. Never invent experience, clients, cases, quotes, prices or statistics.
4. Write the Russian master first, then each other language natively for its market with its real search phrases, same facts and same figure data (labels translated), localized /catalog?q= links. 2–3 figures.
5. Run: cd /home/user/ymy && npx tsx scripts/blog-build.ts --check --only=<slug> — fix every problem until it says "1 topics ready". Then re-read the Russian text against the "Banned patterns" list and fix what you find.
6. Reply with: slug, "ready" or what still fails, and the list of facts you checked with the URL of each source.
