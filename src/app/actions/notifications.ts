"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

/** Marks all of the company's notifications read. */
export async function markNotificationsRead() {
  const user = await getCurrentUser();
  const companyId = user?.memberships[0]?.companyId;
  if (!companyId) return;
  await db.notification.updateMany({ where: { companyId, readAt: null }, data: { readAt: new Date() } });
  revalidatePath("/", "layout");
}
