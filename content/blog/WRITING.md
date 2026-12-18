# How to write an SEO article for the YMY blog

Portal: YMY (ymy.ru) — a B2B marketplace for wholesale and large wholesale of petroleum products and industrial goods, with
cross-border trade, logistics (sea, rail, road; St Petersburg port, Turkey, China, Middle East), trade finance and escrow deals.
Readers are procurement managers, fuel buyers, traders, owners of transport/construction/agro companies, exporters and importers.

Each topic in `plan.tsv` gets one folder `content/blog/{slug}/` with one file per language:
`en ru zh de es it fr tr ar pt` → `{lang}.json`. All 10 are required before a topic is published.

## Every language is written natively, not translated word for word
- Use the search phrases people really type in that language and country (e.g. de "Diesel Großhandel", tr "toptan motorin",
  es "gasóleo al por mayor", pt-BR "diesel no atacado", zh "柴油批发", ar "ديزل بالجملة"). Put the main phrase in the title,
  in the description, in the first paragraph and in one `##` heading. No keyword stuffing.
- Russian and other CIS-specific facts (ГОСТ, 44-ФЗ, акциз, СПбМТСБ) stay in all languages when they are the subject,
  but explain them for a foreign reader and add the international equivalent (EN 590, ISO 8217, Platts, Incoterms, HS codes).
- Portuguese = Brazilian; Spanish = neutral international; Arabic = Modern Standard Arabic; Chinese = Simplified.

## Length and structure
- Body: 3,000–5,000 characters with spaces (Chinese: 1,300–3,000 characters). The checker allows up to 5,600.
- Intro paragraph (2–4 sentences, the main phrase in it), then 4–7 `##` sections; `###` allowed.
- At least one list and, where it helps, one Markdown table (`| a | b |` with a `|---|---|` row).
- One `>` callout with a practical warning or tip.
- Last section: how to do it on the portal (catalog, delivered price to your city, tender / reverse auction, escrow deal).
- 2–4 internal links, written WITHOUT language prefix: `/catalog?q=<words in that language>`, `/rfq`, `/rfq/new`, `/tools`
  (delivered-price calculator), `/logistics`, `/freight`, `/incoterms`, `/hs`, `/check` (counterparty check), `/finance`,
  `/insurance`, `/ports`, `/routes`, `/exchanges`, `/suppliers`, `/blog/<other-slug-from-plan.tsv>`. Nothing else.
  External links are not needed.
- Place the figures with lines `[[fig:1]]`, `[[fig:2]]` (each on its own line, after the paragraph they illustrate).

## Facts
- Be correct and concrete: standards (GOST 32511-2013, EN 590, ISO 8217, GOST 10585-2013, GOST 33133-2014, ASTM, EN 10204,
  Incoterms 2020…), units, typical ranges, documents, process steps. Use ranges and "typically/about" instead of invented
  exact numbers. Never invent prices for today, company names, statistics, quotes or laws. No dates of "current" prices.
- No legal or tax promises; say "check with your customs broker / lawyer" where it matters.
- Do not mention sanctions evasion or anything that helps to evade restrictions.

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
