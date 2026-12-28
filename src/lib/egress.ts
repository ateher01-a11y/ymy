import "server-only";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/**
 * Requests to addresses that companies type in (webhooks, price feeds). Only public https targets; the address is
 * checked at the moment of connecting, so a name that answers differently a second later cannot lead inside our network.
 * No redirects, a time limit for the whole exchange, and a size limit applied while reading.
 */
const blocked = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) blocked.addSubnet(net, bits, "ipv4");
// Of IPv6 only global unicast (2000::/3) is public; inside it, tunnels that carry an IPv4 address and documentation ranges are not.
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) blocked.addSubnet(net, bits, "ipv6");

export function publicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !blocked.check(ip, "ipv4");
  return kind === 6 && global6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

const allowPrivate = () => process.env.WEBHOOKS_ALLOW_PRIVATE === "1" || process.env.NODE_ENV !== "production";

export class EgressError extends Error {}

/** DNS for the connection itself: every address of the name must be public. */
const guardedLookup: LookupFunction = (host, options, cb) => {
  dnsLookup(host, { ...options, all: true }, (err, list) => {
    if (err) return cb(err, "", 0);
    if (!list.length || (!allowPrivate() && !list.every((a) => publicAddress(a.address)))) return cb(new EgressError("address not allowed"), "", 0);
    if (options.all) return (cb as unknown as (e: null, l: typeof list) => void)(null, list);
    cb(null, list[0].address, list[0].family);
  });
};

function checkedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new EgressError("url not allowed");
  }
  const dev = allowPrivate();
  if (url.protocol !== "https:" && !(dev && url.protocol === "http:")) throw new EgressError("url not allowed");
  if (url.username || url.password) throw new EgressError("url not allowed");
  // A literal address is connected to without DNS, so it is checked here.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!dev && ((isIP(host) && !publicAddress(host)) || (url.port && !["443", "8443"].includes(url.port)))) throw new EgressError("url not allowed");
  return url;
}

export type EgressOptions = { method?: "GET" | "POST"; headers?: Record<string, string>; body?: string; timeoutMs: number; maxBytes: number };

export function egress(raw: string, o: EgressOptions): Promise<{ status: number; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const url = checkedUrl(raw);
    const client = url.protocol === "https:" ? https : http;
    const signal = AbortSignal.timeout(o.timeoutMs);
    // No shared agent: a kept-alive connection would skip the address check.
    const req = client.request(url, { method: o.method ?? "GET", headers: { "user-agent": "YMY/1.0", ...o.headers, ...(o.body != null ? { "content-length": String(Buffer.byteLength(o.body)) } : {}) }, lookup: guardedLookup, agent: false, signal }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      if (Number(res.headers["content-length"] ?? 0) > o.maxBytes) return void res.destroy(new EgressError("response too large"));
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > o.maxBytes) res.destroy(new EgressError("response too large"));
        else parts.push(c);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(o.body);
  });
}

/** For forms: can this address be saved as a webhook at all. */
export async function safeOutboundUrl(raw: string): Promise<boolean> {
  try {
    const host = checkedUrl(raw).hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) || allowPrivate()) return true;
    return await new Promise((resolve) => guardedLookup(host, { all: true }, (e) => resolve(!e)));
  } catch {
    return false;
  }
}
