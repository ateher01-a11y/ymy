# How to write an SEO article for the YMY blog

Portal: YMY (ymy.ru) — a B2B marketplace for wholesale and large wholesale of petroleum products and industrial goods, with
cross-border trade, logistics (sea, rail, road; St Petersburg port, Turkey, China, Middle East), trade finance and escrow deals.
Readers are procurement managers, fuel buyers, traders, owners of transport/construction/agro companies, exporters and importers.

Each topic in `plan.tsv` gets one folder `content/blog/{slug}/` with one file per language:
`en ru zh de es it fr tr ar pt` → `{lang}.json`. All 10 are required before a topic is published.

## Why these rules (read first)
Search engines do not ban AI help, but they demote pages that look mass-produced and add nothing:
- Google: generating many pages "without adding value for users" is scaled content abuse; every AI text must be
  fact-checked by hand before publishing (developers.google.com/search/docs/fundamentals/using-gen-ai-content).
- Yandex: low-value content = neural/machine text without analysis or editing, drifting off topic, repeating itself,
  padding, no practical use, unverified facts presented as true (yandex.ru/support/webmaster/ru/threat/useless-content).
So an article must read like a page written by a person who works in this trade, and every fact in it must hold.

## Write like a practitioner, not like a model
The reader is a buyer who has to sign a contract or accept a cargo next week. Write for that person.
- **Start with the point.** First paragraph = the answer or the main risk, with the main phrase. No "В современном мире…",
  "Сегодня рынок…", "In today's fast-paced…", no definition of what diesel is.
- **One clear stance.** Say what you would do and what you would not: "Котировку без формулы привязки к бирже мы бы не
  подписывали". Don't praise every option equally. Where it really depends, say on what.
- **Concrete over abstract.** Not "важно учитывать качество" but "проверьте в паспорте серу и температуру вспышки — это две
  строки, по которым чаще всего спорят". Numbers with units, document names, field names, what to look at and where.
- **Mix sentence length.** Short sentences next to long ones. Some paragraphs are one sentence. Not every paragraph has the
  same shape. Not every section needs a list. Max one table and two lists per article.
- **Plain words.** Write like you talk to a colleague: "поставщик", not "контрагент-отгрузчик"; "дешевле", not
  "оптимизация затрат". A professional term is fine when people in the trade use it (паспорт качества, налив, демередж).
- **Allowed and welcome:** a side remark in brackets, a rhetorical question, a "но" at the start of a sentence, a short
  counter-example, a common mistake described as it happens ("чаще всего ошибаются так: …").
- **No invented experience.** Never write "в нашей практике", "наш клиент", "мы поставили 500 т", names, quotes,
  case studies or statistics that you can't point to. Speak as the portal's editor: "на портале", "покупатели часто…" only
  when it is a generally known practice.

## Banned patterns (the checker will not catch them, the editor will)
Remove on sight, in every language (translate the idea, not the list):
- Openers/closers: «В современном мире», «Не секрет, что», «Давайте разберёмся», «В этой статье мы расскажем»,
  «Таким образом», «В заключение», «Подводя итог», «Надеемся, статья была полезной»; en "In today's…", "Let's dive in",
  "In conclusion", "Whether you're X or Y", "It's important to note".
- Filler and clichés: «играет важную роль», «является неотъемлемой частью», «ключевой фактор», «широкий спектр»,
  «комплексный подход», «эффективное решение», «позволяет оптимизировать», «безусловно», «стоит отметить», «важно
  понимать», «по сути»; en "delve", "crucial", "robust", "seamless", "landscape", "navigate", "testament", "leverage".
- Shapes: "не просто X, а Y"; three adjectives or three examples every time ("быстро, надёжно и выгодно"); every section
  ending with a one-line moral; a summary that repeats the article; bold in every paragraph; a heading phrased as a
  question in every section.
- Punctuation: in Russian use the long dash only where grammar needs it (тире между подлежащим и сказуемым). Do not use
  dashes as a stylistic pause; use a comma, colon or a new sentence. In other languages avoid em dashes entirely.
- Vague attribution: «эксперты считают», «по данным исследований», "studies show" — name the standard or drop it.
- Repeating the main phrase in every paragraph. Main phrase: title, description, first paragraph, one heading. That's all.

## Facts: check or cut
- Every standard number, grade, HS code, legal article, tax rate, deadline and physical value must be checked against a
  primary or reliable source (official text, standard catalogue, customs tariff, regulator site) with WebSearch/WebFetch.
- If you can't confirm a fact, remove it or say it generally ("по действующему ГОСТ на дорожные битумы"). Don't guess.
- List in your report every fact you checked and the URL you checked it at.
- Ranges and "обычно/около" are fine for practical numbers (tank car load, transit time). Never invent prices, company
  names, statistics, quotes or laws.

## Every language is written natively, not translated word for word
- Use the search phrases people really type in that language and country (e.g. de "Diesel Großhandel", tr "toptan motorin",
  es "gasóleo al por mayor", pt-BR "diesel no atacado", zh "柴油批发", ar "ديزل بالجملة"). Put the main phrase in the title,
  in the description, in the first paragraph and in one `##` heading. No keyword stuffing.
- Russian and other CIS-specific facts (ГОСТ, 44-ФЗ, акциз, СПбМТСБ) stay in all languages when they are the subject,
  but explain them for a foreign reader and add the international equivalent (EN 590, ISO 8217, Platts, Incoterms, HS codes).
- Portuguese = Brazilian; Spanish = neutral international; Arabic = Modern Standard Arabic; Chinese = Simplified.

## Length and structure
- Body: 3,000–5,000 characters with spaces (Chinese: 1,300–3,000 characters). The checker allows up to 5,600.
- Intro paragraph (2–4 sentences, the point and the main phrase), then 4–7 `##` sections; `###` allowed. Headings are
  plain statements in sentence case, not questions and not "Title Case".
- A list or a table only where it helps the reader (at most one table and two lists). Most of the text is prose.
- One `>` callout with a practical warning or tip.
- Last section: how to do it on the portal, in 3–5 sentences, concrete, without advertising adjectives.
- 2–4 internal links, written WITHOUT language prefix: `/catalog?q=<words in that language>`, `/rfq`, `/rfq/new`, `/tools`
  (delivered-price calculator), `/logistics`, `/freight`, `/incoterms`, `/hs`, `/check` (counterparty check), `/finance`,
  `/insurance`, `/ports`, `/routes`, `/exchanges`, `/suppliers`, `/blog/<other-slug-from-plan.tsv>`. Nothing else.
  External links are not needed.
- Place the figures with lines `[[fig:1]]`, `[[fig:2]]` (each on its own line, after the paragraph they illustrate).


## JSON format (UTF-8, valid JSON: escape quotes as \" and new lines as \n)
{
  "title": "≤ 70 chars ideally (max 100), main phrase first",
  "description": "meta description 120–170 chars (70–220 allowed), with the main phrase and a benefit",
  "keywords": ["main phrase", "4–7 related phrases in this language"],
  "body": "Markdown, see above",
  "faq": [{"q": "...", "a": "1–3 sentences"}],              // 3–5 questions people really ask
  "figures": [ ... 2–3 figures ... ]
}

Figure types (all text in the article's language; keep labels short — they are drawn on a 1200 px picture):
- {"type":"steps","title":"…","steps":[{"title":"…","text":"one short line"}]}           3–6 steps
- {"type":"compare","title":"…","columns":["","Col A","Col B"],"rows":[{"label":"…","values":["…","…"]}]}  2–4 columns, 3–8 rows; values.length = columns.length − 1
- {"type":"facts","title":"…","items":[{"value":"≤10 mg/kg","label":"Sulphur"}]}           2–6 tiles, value ≤ 12 chars
- {"type":"bars","title":"…","unit":"…","note":"Approximate values","bars":[{"label":"…","value":12,"display":"10–14"}]}  only for well-known magnitudes; value is a number
- {"type":"route","title":"…","mode":"sea|rail|road|air|pipe","points":[{"name":"…","note":"…"}]}  2–6 points
Use different types inside one article. Figures of the same article in different languages carry the same data.

Reference example: `diesel-fuel-wholesale-buyer-guide/ru.json`.

## Check
`npx tsx scripts/blog-build.ts --check --only=<slug>` — fix every line it prints until the topic shows as ready.

## Do not duplicate other topics
`plan.tsv` has close topics (e.g. several about diesel). Keep your article on its own angle and search intent, and link to
the neighbouring topic (`/blog/<slug>`) instead of repeating it. Titles and first paragraphs must not look like another topic's.

## Self-check before you finish
Read the Russian text aloud in your head. If a sentence could stand in any article on any product, delete or rewrite it.
If two sections end the same way, change one. Count dashes in the body: more than 3 in Russian means rewrite.
