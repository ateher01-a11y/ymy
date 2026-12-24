import "server-only";
import type { CrmStage } from "@prisma/client";
import { db } from "@/lib/db";

export const STAGES: CrmStage[] = ["LEAD", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "CUSTOMER", "LOST"];

/**
 * Keeps each side's CRM in step with what happens on the platform: a bid, an award,
 * a booking or a closed deal adds the counterparty (once) and logs it in the timeline.
 * A contact only moves forward; LOST and CUSTOMER are kept unless a newer event says otherwise.
 */
export async function touchCrm(ownerId: string, counterpartyId: string, source: string, stage: CrmStage, note: string, force = false) {
  if (ownerId === counterpartyId) return;
  const other = await db.company.findUnique({ where: { id: counterpartyId } });
  if (!other) return;
  const existing = await db.crmContact.findUnique({ where: { ownerCompanyId_counterpartyId: { ownerCompanyId: ownerId, counterpartyId } } });
  const forward = !existing || force || STAGES.indexOf(stage) > STAGES.indexOf(existing.stage) || existing.stage === "LOST";
  const contact = existing
    ? await db.crmContact.update({ where: { id: existing.id }, data: forward ? { stage } : {} })
    : await db.crmContact.upsert({ // two events at once: both find the same contact
        where: { ownerCompanyId_counterpartyId: { ownerCompanyId: ownerId, counterpartyId } },
        create: { ownerCompanyId: ownerId, counterpartyId, name: other.name, country: other.country, stage, source },
        update: {},
      });
  await db.crmActivity.create({ data: { contactId: contact.id, kind: "SYSTEM", body: note } });
}

/** Never lets a CRM hiccup break the marketplace action that triggered it. */
export async function touchCrmSafe(...args: Parameters<typeof touchCrm>) {
  try {
    await touchCrm(...args);
  } catch (e) {
    console.error("crm sync failed", e);
  }
}
