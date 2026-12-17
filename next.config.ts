import type { NextConfig } from "next";

// Bots that read only the first HTML (no scripts) get the page with its <head> complete: Next.js's own list of
// such bots plus AI search and answer bots (ChatGPT, Claude, Perplexity, Meta, Amazon, Mistral, DuckDuckGo, Yandex).
const HTML_LIMITED_BOTS =
  /[\w-]-Google|Google-[\w-]|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-SearchBot|Claude-User|PerplexityBot|Perplexity-User|meta-external|meta-webindexer|Amazonbot|Amzn-|MistralAI|DuckAssistBot|CCBot|ExaSearchBot|Diffbot|TelegramBot/i;

const nextConfig: NextConfig = {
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
