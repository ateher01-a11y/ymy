/* eslint-disable @typescript-eslint/no-require-imports -- loaded with node --require, before any module */
// The tests call the site's server code without a web request, so the parts of Next.js that need one do nothing here.
const Module = require("node:module");
const load = Module._load;
const nothing = () => undefined;
Module._load = function (request, ...rest) {
  if (request === "server-only") return {};
  if (request === "next/cache") return { cacheLife: nothing, cacheTag: nothing, revalidatePath: nothing, revalidateTag: nothing, updateTag: nothing, refresh: nothing };
  const mod = load.call(this, request, ...rest);
  return request === "next/server" ? new Proxy(mod, { get: (o, k) => (k === "connection" ? async () => {} : o[k]) }) : mod;
};
