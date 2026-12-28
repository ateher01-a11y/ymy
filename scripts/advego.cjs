/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script run with node, not bundled */
/**
 * Real Advego SEO analysis of an article (water, nausea, keyword frequencies) through advego.com/text/seo/
 * in a headless browser. Used by the control agent (content/blog/REVIEW-TASK.md); needs Playwright + Chromium.
 *   node scripts/advego.cjs <slug> [lang=ru]     → prints JSON {water, classicNausea, academicNausea, words, top}
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

function plain(md) {
  return md.replace(/\[\[fig:\d+\]\]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^#+\s*/gm, "").replace(/[*_>|`]/g, "").replace(/^\s*[-:| ]+$/gm, "");
}

async function advego(text, lang = "ru") {
  const b = await chromium.launch();
  try {
    const p = await b.newPage();
    await p.goto("https://advego.com/text/seo/", { waitUntil: "domcontentloaded", timeout: 60000 });
    if (lang !== "ru") await p.selectOption("#id_lang", lang).catch(() => {});
    await p.fill("#job_text_seo", text);
    await p.evaluate(() => [...document.querySelectorAll("a")].filter((e) => /^Проверить$/.test(e.innerText.trim())).forEach((e) => e.click()));
    await p.waitForFunction(() => /\d/.test([...document.querySelectorAll(".seo_table td")].map((x) => x.innerText).join("")), { timeout: 90000 });
    const rows = await p.$$eval(".seo_table tr", (trs) => trs.map((t) => [...t.querySelectorAll("td")].map((d) => d.innerText.trim())));
    const get = (name) => rows.find((r) => r[0] === name)?.[1];
    const num = (s) => (s ? Number(s.replace(/[^\d.]/g, "")) : null);
    const top = rows.filter((r) => r.length === 3 && /^\d+$/.test(r[1])).slice(0, 40).map((r) => `${r[0]} ${r[1]}`);
    return { water: num(get("Вода")), classicNausea: num(get("Классическая тошнота документа")), academicNausea: num(get("Академическая тошнота документа")), words: num(get("Количество слов")), significant: num(get("Количество значимых слов")), stop: num(get("Количество стоп-слов")), unique: num(get("Количество уникальных слов")), top };
  } finally {
    await b.close();
  }
}

if (require.main === module) {
  const [slug, lang = "ru"] = process.argv.slice(2);
  const a = JSON.parse(fs.readFileSync(path.join("content/blog", slug, `${lang}.json`), "utf8"));
  advego(`${a.title}\n\n${plain(a.body)}`, lang).then((r) => console.log(JSON.stringify(r)), (e) => { console.error(e.message); process.exit(1); });
}
module.exports = { advego };
