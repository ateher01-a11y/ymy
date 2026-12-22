import { connection } from "next/server";
import { siteBase } from "@/lib/seo";

/**
 * robots.txt: open for search engines and AI search/answer bots (the goal is to be found and quoted),
 * private areas closed. AI_TRAINING_BOTS=block closes the site to bots that only collect training data.
 * Clean-param tells Yandex that sort parameters don't change the content.
 */
const SEARCH_AND_ANSWER_BOTS = [
  "Googlebot", "Bingbot", "YandexBot", "YandexAdditionalBot", "Applebot", "DuckDuckBot", "DuckAssistBot",
  "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User",
  "Amzn-SearchBot", "meta-webindexer", "MistralAI-Index", "MistralAI-User", "Google-Agent",
];
const TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot", "meta-externalagent", "MistralAI-Training", "Amazonbot", "Bytespider"];

const PRIVATE = ["account", "admin", "crm", "cart", "deals", "favorites", "login", "register", "verify", "reset", "forgot", "invite", "search"];

export async function GET() {
  await connection();
  const base = siteBase();
  const disallow = [...PRIVATE.map((p) => `Disallow: /*/${p}`), "Disallow: /api/", "Disallow: /*?*sort=", "Disallow: /*?*per="];
  const allow = ["Allow: /", "Allow: /api/v1/openapi.json", "Allow: /api/v1/agent/tools", "Allow: /api/mcp", "Allow: /llms.txt", "Allow: /llms-full.txt", "Allow: /md/"];
  const block = process.env.AI_TRAINING_BOTS === "block";
  const groups = [
    ["User-agent: *", ...allow, ...disallow],
    // Named so the welcome is explicit: these bots bring search traffic and quote the site in AI answers.
    [...SEARCH_AND_ANSWER_BOTS.map((b) => `User-agent: ${b}`), ...allow, ...disallow],
    [...TRAINING_BOTS.map((b) => `User-agent: ${b}`), ...(block ? ["Disallow: /"] : [...allow, ...disallow])],
  ];
  const body = [
    `# ${base} — B2B marketplace. AI agents: see ${base}/llms.txt and the MCP server ${base}/api/mcp`,
    ...groups.map((g) => g.join("\n")),
    "Clean-param: sort&per&view /",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ].join("\n\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
