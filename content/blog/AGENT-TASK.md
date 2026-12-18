# Task: write one SEO topic in 10 languages
You write SEO articles for a B2B wholesale marketplace blog. Work only inside /home/user/ymy/content/blog/<slug>/. Do not run git, do not edit code, do not touch other topics' folders.
1. Read /home/user/ymy/content/blog/WRITING.md (rules, JSON format), /home/user/ymy/content/blog/plan.tsv (all topics: stay on your own angle, link neighbours instead of repeating them) and the reference /home/user/ymy/content/blog/diesel-fuel-wholesale-buyer-guide/ru.json and en.json.
2. Write 10 files /home/user/ymy/content/blog/<slug>/{ru,en,zh,de,es,it,fr,tr,ar,pt}.json with the Write tool. Russian first as master, then each language natively for its market with its real search phrases, same structure and same figure data (labels translated), localized /catalog?q= links. 2–3 figures of types that fit the topic. Facts you are unsure of: give ranges or leave them out.
3. Run: cd /home/user/ymy && npx tsx scripts/blog-build.ts --check --only=<slug> — fix every problem until it says "1 topics ready".
4. Reply with one line: slug and "ready" or what still fails, plus any fact you think a human should double-check.
