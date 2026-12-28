// pm2 process file: `pm2 start deploy/ecosystem.config.cjs` from the app folder.
// Next.js reads .env from the app folder itself, so secrets are not duplicated here.
// Don't edit this file on the server, updates replace it. The proxy for outgoing requests is OUTBOUND_PROXY in .env.
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("node:fs");
const path = require("node:path");
const APP = path.join(__dirname, "..");

/** A variable of the shell (update.sh empties OUTBOUND_PROXY when the proxy doesn't answer), else the line in .env. */
function setting(name) {
  if (process.env[name] !== undefined) return process.env[name].trim();
  try {
    const line = fs.readFileSync(path.join(APP, ".env"), "utf8").split(/\r?\n/).filter((l) => l.startsWith(`${name}=`)).pop();
    return line ? line.slice(name.length + 1).trim().replace(/^(["'])(.*)\1$/, "$2") : "";
  } catch {
    return "";
  }
}

const proxy = setting("OUTBOUND_PROXY");
const direct = ["localhost", "127.0.0.1", ".ati.su", ".eaeunion.org", setting("OUTBOUND_NO_PROXY")].filter(Boolean).join(",");
// Node before 22.21 doesn't know the flag and would not start with it.
const on = proxy && process.allowedNodeEnvironmentFlags.has("--use-env-proxy");

module.exports = {
  apps: [
    {
      name: "ymy",
      cwd: APP,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000 -H 127.0.0.1",
      node_args: on ? ["--use-env-proxy"] : [],
      // YMY_OUTBOUND tells update.sh which settings the running process was started with.
      env: { NODE_ENV: "production", ...(on ? { HTTP_PROXY: proxy, HTTPS_PROXY: proxy, NO_PROXY: direct, YMY_OUTBOUND: `${proxy}|${setting("OUTBOUND_NO_PROXY")}` } : {}) },
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "1500M",
      kill_timeout: 10000,
      time: true,
    },
  ],
};
