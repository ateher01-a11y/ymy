import "server-only";
/**
 * IndexNow: tells Bing, Yandex, Seznam, Naver and other engines at once that pages changed, so new goods and prices
 * get indexed in minutes, not weeks. On only when INDEXNOW_KEY is set (any 8–128 letters/digits); the key is served
 * at /indexnow.txt.
 */
import { locales } from "@/lib/i18n";
import { siteBase } from "@/lib/agent/offers";

export const indexNowKey = () => (/^[A-Za-z0-9-]{8,128}$/.test(process.env.INDEXNOW_KEY ?? "") ? process.env.INDEXNOW_KEY! : null);

/** Paths like "/products/slug" → every language version is submitted. Never throws. */
export async function pingIndexNow(paths: string[]) {
  const key = indexNowKey();
  const base = siteBase();
  if (!key || !paths.length || base.includes("localhost")) return;
  const urlList = paths.flatMap((p) => locales.map((l) => `${base}/${l}${p}`)).slice(0, 10_000);
  try {
    await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(base).host, key, keyLocation: `${base}/indexnow.txt`, urlList }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.warn("indexnow", (e as Error).message);
  }
}
