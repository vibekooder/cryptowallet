import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { BillingStore } from "./billing";

export function prismaBillingStore(d: PrismaClient): BillingStore {
  return {
    async markEventProcessed(id, type) {
      try {
        await d.stripeEvent.create({ data: { id, type } });
        return true;
      } catch (e) {
        if ((e as { code?: string }).code === "P2002") return false;
        throw e;
      }
    },
    async userIdForCustomer(customerId) {
      return (await d.user.findUnique({ where: { stripeCustomerId: customerId }, select: { id: true } }))?.id ?? null;
    },
    async linkCustomer(userId, customerId) {
      await d.user.update({ where: { id: userId }, data: { stripeCustomerId: customerId } });
    },
    async userExists(userId) {
      return Boolean(await d.user.findUnique({ where: { id: userId }, select: { id: true } }));
    },
    async upsertSubscription(s) {
      const { id, ...rest } = s;
      await d.subscription.upsert({ where: { id }, create: s, update: rest });
    },
  };
}
