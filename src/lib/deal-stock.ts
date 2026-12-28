import "server-only";
import type { Prisma } from "@prisma/client";

/** Gives stock reserved by the deal back to the products. */
export async function releaseStock(tx: Prisma.TransactionClient, dealId: string) {
  const items = await tx.dealItem.findMany({ where: { dealId, productId: { not: null }, fromStock: { gt: 0 } } });
  for (const i of items) {
    await tx.$executeRaw`UPDATE "Product" SET stock = COALESCE(stock, 0) + ${i.fromStock} WHERE id = ${i.productId}`;
    await tx.dealItem.update({ where: { id: i.id }, data: { fromStock: 0 } });
  }
}
