import type { NextConfig } from "next";

// Bots that read only the first HTML (no scripts) get the page with its <head> complete: Next.js's own list of
// such bots plus AI search and answer bots (ChatGPT, Claude, Perplexity, Meta, Amazon, Mistral, DuckDuckGo, Yandex).
const HTML_LIMITED_BOTS =
  /[\w-]-Google|Google-[\w-]|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|meta-external|meta-webindexer|Amazonbot|Amzn-|MistralAI|DuckAssistBot|CCBot|ExaSearchBot|Diffbot|TelegramBot/i;

// The commit the site was built from: shown by /api/health, so an old server is noticed at once.
const BUILD_SHA = (process.env.BUILD_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 12);

const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  // Only the site itself and Yandex Metrica's session replay may show our pages in a frame.
  { key: "Content-Security-Policy", value: "frame-ancestors 'self' https://metrika.yandex.ru https://metrika.yandex.com https://*.webvisor.com; object-src 'none'; base-uri 'self'" },
  // The Vercel copy is a demo: search engines must index ymy.ru only.
  ...(process.env.VERCEL ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
];

const nextConfig: NextConfig = {
  // deploy/update.sh builds next to the running site and swaps the folders when the new build answers.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  env: { BUILD_SHA },
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: SECURITY_HEADERS }],
  htmlLimitedBots: HTML_LIMITED_BOTS,
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Price/stock feeds can be uploaded as files from the Integrations page.
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
