import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy } from "@/lib/i18n";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";
import { sectionMeta, siteBase } from "@/lib/seo";
import { TOOLS } from "@/lib/agent/tools";
import { PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/developers", (d) => d.seo.developers);

const pre = "overflow-x-auto rounded-md bg-slate-900 p-4 text-xs leading-relaxed text-slate-100";

const ENDPOINTS: [string, string, string][] = [
  ["GET", "/me", "me"],
  ["GET", "/catalog?q=&category=&origin=", "catalog"],
  ["GET", "/catalog/categories", "categories"],
  ["GET POST", "/products", "products"],
  ["GET DELETE", "/products/{id|sku}", "product"],
  ["POST", "/stock", "stock"],
  ["GET POST", "/imports", "imports"],
  ["GET POST", "/rfqs", "rfqs"],
  ["GET", "/rfqs/{id}", "rfq"],
  ["POST", "/rfqs/{id}/bids", "bids"],
  ["GET", "/deals", "deals"],
  ["GET", "/deals/{id}", "deal"],
  ["POST", "/deals/{id}/tracking", "tracking"],
  ["GET POST", "/logistics/offers", "offers"],
];

export default async function DevelopersPage({ params }: PageProps<"/[lang]/developers">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "developers");
  const t = dict.developers;
  const site = siteBase();
  const base = `${site}/api/v1`;
  const a = dict.agents;
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <PageLd lang={lang} dict={dict} path="/developers" name={t.title} description={t.intro} />
      <h1 className="text-3xl font-bold">{copy.h1 ?? t.title}</h1>
      <p className="mt-2 text-slate-600">{copy.intro ?? t.intro}</p>
      <p className="mt-3 text-sm">
        <Link href={`/${lang}/account/integrations`} className="font-medium text-blue-700">{t.getKey} →</Link>
        <span className="mx-2 text-slate-300">|</span>
        <a href="/api/v1/openapi.json" className="font-medium text-blue-700">OpenAPI 3.1 (JSON)</a>
      </p>

      <section id="agents" className="mt-10 border border-line bg-tile-light/40 p-5">
        <h2 className="mb-2 text-xl font-semibold">🤖 {a.devTitle}</h2>
        <p className="mb-3 text-sm text-slate-700">{a.devText}</p>
        <pre className={pre}>{`# Claude Code
claude mcp add --transport http ymy ${site}/api/mcp --header "Authorization: Bearer ymy_agent_key"

# Any MCP client (JSON config)
{ "mcpServers": { "ymy": { "type": "http", "url": "${site}/api/mcp",
    "headers": { "Authorization": "Bearer ymy_agent_key" } } } }

# REST
curl -X POST ${base}/agent/tools/find_best_offers -H "Content-Type: application/json" \\
  -d '{"request":"500 t rebar A500C to Kazan by March","lang":"en"}'`}</pre>
        <h3 className="mb-1 mt-4 font-semibold">{a.devTools}</h3>
        <ul className="space-y-1 text-sm">
          {TOOLS.map((x) => (
            <li key={x.name}><code className="text-xs">{x.name}</code> — {x.title} <span className="text-xs text-muted">({x.access === "public" ? a.devPublic : x.access === "order" ? a.devOrder : a.devKey})</span></li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">{a.devFiles} <Link href={`/${lang}/account/agents`} className="text-brand hover:underline">{a.title} →</Link></p>
      </section>

      <h2 className="mb-2 mt-10 text-xl font-semibold">1. {t.authTitle}</h2>
      <p className="mb-3 text-sm text-slate-700">{t.authText}</p>
      <pre className={pre}>{`curl ${base}/me \\
  -H "Authorization: Bearer ymy_your_key"`}</pre>

      <h2 className="mb-2 mt-10 text-xl font-semibold">2. {t.stockTitle}</h2>
      <p className="mb-3 text-sm text-slate-700">{t.stockText}</p>
      <pre className={pre}>{`curl -X POST ${base}/stock \\
  -H "Authorization: Bearer ymy_your_key" -H "Content-Type: application/json" \\
  -d '{"items":[{"sku":"PIPE-219","stock":1250,"price":812.5,"currency":"USD"},
               {"sku":"VALVE-50","stock":0}]}'`}</pre>

      <h2 className="mb-2 mt-10 text-xl font-semibold">3. {t.feedTitle}</h2>
      <p className="mb-3 text-sm text-slate-700">{t.feedText}</p>
      <pre className={pre}>{`sku;name;category;origin;price;currency;stock;unit;moq
PIPE-219;Steel pipe 219x8;metals;TR;812,50;USD;1250;t;20

curl -X POST ${base}/imports -H "Authorization: Bearer ymy_your_key" \\
  -H "Content-Type: text/csv" --data-binary @price.csv
curl -X POST ${base}/imports -H "Authorization: Bearer ymy_your_key" \\
  -H "Content-Type: application/json" -d '{"url":"https://example.com/price.yml"}'`}</pre>

      <h2 className="mb-2 mt-10 text-xl font-semibold">4. {t.hooksTitle}</h2>
      <p className="mb-3 text-sm text-slate-700">{t.hooksText}</p>
      <ul className="mb-3 list-disc pl-6 text-sm">
        {WEBHOOK_EVENTS.map((e) => (
          <li key={e}><code>{e}</code> — {dict.integrations.events[e as keyof typeof dict.integrations.events]}</li>
        ))}
      </ul>
      <pre className={pre}>{`// Node.js: verify x-ymy-signature
const crypto = require("crypto");
const expected = "sha256=" + crypto.createHmac("sha256", WEBHOOK_SECRET).update(rawBody).digest("hex");
const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers["x-ymy-signature"]));

// PHP / 1C-Bitrix
$ok = hash_equals('sha256=' . hash_hmac('sha256', $rawBody, $secret), $_SERVER['HTTP_X_YMY_SIGNATURE']);`}</pre>

      <h2 className="mb-2 mt-10 text-xl font-semibold">5. {t.trackingTitle}</h2>
      <p className="mb-3 text-sm text-slate-700">{t.trackingText}</p>
      <pre className={pre}>{`curl -X POST ${base}/deals/DEAL_ID/tracking -H "Authorization: Bearer ymy_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{"status":"departed","location":"Saint Petersburg","container":"MSKU1234567","eta":"2027-01-20"}'`}</pre>

      <h2 className="mb-2 mt-10 text-xl font-semibold">6. {t.methods}</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <tbody>
            {ENDPOINTS.map(([m, path, key]) => (
              <tr key={path} className="border-t border-slate-200">
                <td className="whitespace-nowrap py-2 pr-3 font-mono text-xs text-blue-800">{m}</td>
                <td className="whitespace-nowrap pr-3 font-mono text-xs">{path}</td>
                <td className="text-slate-600">{t.endpoints[key as keyof typeof t.endpoints]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6 text-sm text-slate-600">{t.errorsText}</p>
    </div>
  );
}
