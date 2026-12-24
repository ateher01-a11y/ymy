/* eslint-disable @typescript-eslint/no-require-imports -- loaded with --require, before any module */
// "server-only" throws outside of Next.js; scripts run on the server, so they load an empty module instead of it.
const Module = require("node:module");
const load = Module._load;
Module._load = function (name, ...rest) { return name === "server-only" ? {} : load.call(this, name, ...rest); };
