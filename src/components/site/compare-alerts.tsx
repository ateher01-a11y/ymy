import { cookies } from "next/headers";
import { setPriceAlert, toggleCompare } from "@/app/actions/alerts";
import { ProductTile, TileRow, Zagolovok } from "@/components/site/product-tile";
import { COMPARE_COOKIE, SEEN_COOKIE, idList } from "@/lib/alerts";
import { db } from "@/lib/db";
import type { Dictionary, Locale } from "@/lib/i18n";

export async function compareIds() {
  return idList((await cookies()).get(COMPARE_COOKIE)?.value);
}

/** "Compare" toggle for a product; the comparison lives in a cookie (four products at most). */
export async function CompareButton({ id, lang, dict, back }: { id: string; lang: Locale; dict: Dictionary; back: string }) {
  const on = (await compareIds()).includes(id);
  return (
    <form action={toggleCompare}>
      <input type="hidden" name="lang" value={lang} /><input type="hidden" name="productId" value={id} /><input type="hidden" name="back" value={back} />
      <button className={`flex items-center gap-2 border px-4 py-2 text-sm hover:border-brand ${on ? "border-brand text-brand" : "border-line text-slate-700"}`} data-testid="compare-toggle">
        ⚖ {on ? dict.bx.compare.inCompare : dict.bx.compare.add}
      </button>
    </form>
  );
}

/** "Tell me when the price is at most X" for a product. */
export async function PriceAlertBox({ productId, currency, price, lang, dict, signedIn, state }: { productId: string; currency: string; price: number | null; lang: Locale; dict: Dictionary; signedIn: boolean; state?: string }) {
  const t = dict.bx.alerts;
  return (
    <details className="border border-line px-4 py-3 text-sm" id="price-alert" data-testid="price-alert" open={!!state}>
      <summary className="cursor-pointer font-medium text-brand">🔔 {t.priceAlert}</summary>
      {state === "1" && <p className="mt-2 text-emerald-700">✓ {t.alertSaved}</p>}
      {state === "bad" && <p className="mt-2 text-red-700">{t.alertBad}</p>}
      <form action={setPriceAlert} className="mt-2 flex flex-wrap items-end gap-2">
        <input type="hidden" name="lang" value={lang} /><input type="hidden" name="productId" value={productId} /><input type="hidden" name="currency" value={currency} />
        <label className="block">{t.target}, {currency}
          <input name="target" type="number" min="0" step="any" required defaultValue={price != null ? (price * 0.95).toFixed(2) : ""} className="mt-1 block w-40 border border-line px-2 py-1.5" />
        </label>
        <button className="bg-brand px-4 py-2 text-white">{signedIn ? t.notify : t.loginNotify}</button>
      </form>
      <p className="mt-1 text-xs text-muted">{t.alertHint}</p>
    </details>
  );
}

/** Products the visitor opened recently (cookie written by SeenTracker), except the current one. */
export async function RecentlyViewed({ lang, dict, except }: { lang: Locale; dict: Dictionary; except?: string }) {
  const ids = idList((await cookies()).get(SEEN_COOKIE)?.value).filter((x) => x !== except);
  if (!ids.length) return null;
  const rows = await db.product.findMany({ where: { id: { in: ids }, published: true }, include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } } });
  const list = ids.map((i) => rows.find((r) => r.id === i)).filter((r): r is (typeof rows)[number] => !!r);
  if (!list.length) return null;
  return (
    <section data-testid="recently-viewed">
      <Zagolovok title={dict.bx.compare.seen} />
      <TileRow>{list.map((q) => <ProductTile key={q.id} p={q} lang={lang} dict={dict} />)}</TileRow>
    </section>
  );
}
