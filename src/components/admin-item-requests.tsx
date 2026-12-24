import Link from "next/link";
import { hideItem, setItemRequestStatus } from "@/app/actions/producer-items";
import { ITEM_REQUEST_STATUSES } from "@/config/producer-items";
import { siteBase } from "@/lib/agent/offers";
import { dbAll as db } from "@/lib/db";
import type { Locale } from "@/lib/i18n";
import { countryName, formatNumber } from "@/lib/money";

const STATUS: Record<(typeof ITEM_REQUEST_STATUSES)[number], string> = { NEW: "Новый", SENT: "Передан компании", ANSWERED: "Компания ответила", CLOSED: "Закрыт" };
const RU = new Set(["RU", "BY", "KZ", "KG", "UZ", "TJ", "AM"]);

type Row = Awaited<ReturnType<typeof load>>[number];
const load = () => db.itemRequest.findMany({ where: { status: { not: "CLOSED" } }, include: { producer: true, item: { select: { slug: true } } }, orderBy: { createdAt: "desc" }, take: 50 });

/**
 * Letter to the company with a real buyer's request: a reason to confirm its page and update the goods.
 * The operator sends it himself; the buyer's name and contacts are not in it.
 */
function letter(r: Row) {
  const page = `${siteBase()}/${RU.has(r.producer.country) ? "ru" : "en"}/producers/${r.producer.slug}?k=${r.producer.letterKey}`;
  const photo = r.wants.includes("PHOTO");
  const quote = r.wants.includes("QUOTE");
  if (RU.has(r.producer.country)) {
    return [
      "Здравствуйте!", "",
      `На B2B-площадке YMY покупатель интересуется вашим товаром «${r.itemName}» и просит прислать ${[photo && "фото", quote && "коммерческое предложение"].filter(Boolean).join(" и ")}.`,
      r.quantity && `Объём: ${r.quantity}.`, r.city && `Город доставки: ${r.city}.`, r.message && `Комментарий покупателя: ${r.message}`, "",
      "Ответьте на это письмо, и мы передадим ваше предложение покупателю.", "",
      "Карточки ваших товаров мы собрали с вашего сайта. Подтвердить компанию, обновить цены и номенклатуру или удалить страницу можно здесь, это бесплатно:", page,
    ].filter((x) => typeof x === "string").join("\n");
  }
  return [
    "Hello,", "",
    `A buyer on the YMY B2B marketplace is interested in your product "${r.itemName}" and asks for ${[photo && "photos", quote && "a quotation"].filter(Boolean).join(" and ")}.`,
    r.quantity && `Quantity: ${r.quantity}.`, r.city && `Delivery city: ${r.city}.`, r.message && `Buyer's comment: ${r.message}`, "",
    "Reply to this e-mail and we will pass your offer to the buyer.", "",
    "We collected your product cards from your website. You can confirm the company, update prices and products, or remove the page here, free of charge:", page,
  ].filter((x) => typeof x === "string").join("\n");
}

/** Admin → Producers: buyers asking for photos and quotations of goods whose makers have not joined. */
export async function ItemRequests({ lang }: { lang: Locale }) {
  const [rows, goods, priced] = await Promise.all([load(), db.producerItem.count({ where: { hidden: false } }), db.producerItem.count({ where: { hidden: false, price: { not: null } } })]);
  const btn = "rounded px-2 py-1 text-xs font-semibold";
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" data-testid="admin-item-requests">
      <h2 className="font-semibold">Запросы фото и КП по товарам производителей: {rows.length}</h2>
      <p className="mb-3 text-xs text-slate-500">Товаров с сайтов производителей: {formatNumber(goods, lang)}, с примерной ценой: {formatNumber(priced, lang)}. Письма отсюда сами не уходят: скопируйте текст и отправьте компании.</p>
      {rows.length === 0 ? <p className="text-sm text-slate-500">Запросов пока нет.</p> : (
        <div className="divide-y divide-slate-100 text-sm">
          {rows.map((r) => {
            const text = letter(r);
            const to = r.producer.emails[0];
            return (
              <div key={r.id} className="space-y-1 py-3">
                <div className="font-medium">
                  {r.item ? <Link href={`/${lang}/goods/${r.item.slug}`} className="text-blue-700 hover:underline">{r.itemName}</Link> : r.itemName} · <Link href={`/${lang}/producers/${r.producer.slug}`} className="text-blue-700 hover:underline">{r.producer.name}</Link> · {countryName(r.producer.country, lang)}
                </div>
                <div className="text-slate-600">Покупатель: {[r.name, r.company, r.email, r.phone].filter(Boolean).join(" · ")}</div>
                <div className="text-slate-600">{[r.wants.map((w) => (w === "PHOTO" ? "фото" : "КП")).join(" + "), r.quantity && `объём ${r.quantity}`, r.city && `в ${r.city}`, r.createdAt.toLocaleString("ru", { timeZone: "Europe/Moscow" })].filter(Boolean).join(" · ")}</div>
                {r.message && <p className="italic text-slate-600">{r.message}</p>}
                <details>
                  <summary className="cursor-pointer text-blue-700">Письмо производителю{to ? ` (${to})` : " (e-mail не найден, есть только сайт)"}</summary>
                  <textarea readOnly rows={12} defaultValue={text} className="mt-2 w-full rounded border border-slate-300 p-2 text-xs" />
                </details>
                <div className="flex flex-wrap gap-2">
                  <form action={setItemRequestStatus} className="flex gap-2">
                    <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={r.id} />
                    <select name="status" defaultValue={r.status} aria-label="Статус" className="rounded border border-slate-300 px-2 py-1 text-xs">{ITEM_REQUEST_STATUSES.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</select>
                    <button className={`${btn} bg-blue-700 text-white`}>Сохранить</button>
                  </form>
                  {r.itemId && <form action={hideItem}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={r.itemId} /><button className={`${btn} text-red-700 hover:bg-red-50`}>Скрыть товар</button></form>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
