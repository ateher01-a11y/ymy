import "server-only";
import { Prisma, PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; demoMode?: string };

const base = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = base;

/**
 * Demo data switch (Admin → Overview → "Demo data", setting "demoMode"): "show" (the default) lets visitors see
 * the demo companies and what they publish, marked "Example" (components/site/example); "hide" keeps the demo
 * companies (Company.demo) and everything they publish out of every read, so visitors see only real
 * suppliers, while the rows stay in the database and come back with "show". Read once per 30 s.
 */
export const DEMO_MODE_DEFAULT = "show";
const TTL = 30_000;

export async function demoHidden(): Promise<boolean> {
  // No clock reads here (Next.js refuses Date.now() while prerendering): a timer drops the cached value.
  if (globalForPrisma.demoMode === undefined) {
    const row = await base.platformSetting.findUnique({ where: { key: "demoMode" } }).catch(() => null);
    globalForPrisma.demoMode = row?.value || process.env.DEMO_MODE || DEMO_MODE_DEFAULT;
    setTimeout(() => (globalForPrisma.demoMode = undefined), TTL).unref?.();
  }
  return globalForPrisma.demoMode === "hide";
}
/** After the admin flips the switch: the next read takes the new value. */
export function resetDemoMode() {
  globalForPrisma.demoMode = undefined;
}

/** Model → filter that drops rows owned by a demo company. */
const NOT_DEMO: Record<string, object> = {
  company: { demo: false },
  product: { company: { demo: false } },
  rfq: { buyer: { demo: false } },
  logisticsOffer: { carrier: { demo: false } },
  freightTender: { company: { demo: false } },
  review: { target: { demo: false } },
  productReview: { product: { company: { demo: false } } },
};
const UNIQUE = new Set(["findUnique", "findUniqueOrThrow"]);
const FILTERED = new Set([...UNIQUE, "findMany", "findFirst", "findFirstOrThrow", "count", "aggregate", "groupBy"]);

/** The same filter for raw SQL over "Product": AND it to the WHERE clause (raw queries bypass the client extension). */
export async function visibleProductSql(): Promise<Prisma.Sql> {
  return (await demoHidden())
    ? Prisma.sql`EXISTS (SELECT 1 FROM "Company" vc WHERE vc.id = "Product"."companyId" AND NOT vc.demo AND NOT vc.blocked)`
    : Prisma.sql`EXISTS (SELECT 1 FROM "Company" vc WHERE vc.id = "Product"."companyId" AND NOT vc.blocked)`;
}

/** Money and quantities as plain numbers: Prisma's Decimal is a class, which "use cache" results can't hold. */
export function plain<T>(v: T): T {
  if (Prisma.Decimal.isDecimal(v)) return Number(v) as T;
  if (Array.isArray(v)) return v.map(plain) as T;
  if (v && typeof v === "object" && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) as T;
  return v;
}

/** Unfiltered client for maintenance code that manages demo rows itself (test trips, admin tools). */
export const dbAll = base;

export const db = base.$extends({
  name: "demo-visibility",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const key = model.charAt(0).toLowerCase() + model.slice(1);
        const filter = NOT_DEMO[key];
        if (!filter || !FILTERED.has(operation) || !(await demoHidden())) return query(args);
        const a = (args ?? {}) as { where?: object };
        // findUnique keeps its unique field at the top level; extra filters may sit beside it.
        a.where = UNIQUE.has(operation) ? { ...a.where, ...filter } : a.where ? { AND: [a.where, filter] } : filter;
        return query(a as typeof args);
      },
    },
  },
}) as unknown as PrismaClient;
