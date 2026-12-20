import { db } from "../db/db";
import type { Subscription } from "../db/db";

export const addSubscription = async (data: Omit<Subscription, "id" | "lastProcessedDate" | "renewalDay">) => {
  if (!data.name?.trim()) throw new Error("Give the subscription a name.");
  if (!Number.isFinite(data.amount) || data.amount <= 0) throw new Error("Enter an amount greater than zero.");
  if (!Number.isFinite(data.renewalDate)) throw new Error("Choose the next renewal date.");
  await db.subscriptions.add({
    id: crypto.randomUUID(),
    ...data,
    renewalDay: new Date(data.renewalDate).getDate(),
    lastProcessedDate: 0,
  });
};

export const getSubscriptions = async () => {
  return await db.subscriptions.toArray();
};

export const deleteSubscription = async (id: string) => {
  await db.subscriptions.delete(id);
};

/** User edit of a subscription. A new renewal date resets the renewal day and clears any failed charge. */
export const editSubscription = async (id: string, data: Pick<Subscription, "name" | "amount" | "billingCycle" | "renewalDate" | "autoDebit" | "paymentSource" | "bankAccountId" | "creditCardId">) => {
  if (!data.name?.trim()) throw new Error("Give the subscription a name.");
  if (!Number.isFinite(data.amount) || data.amount <= 0) throw new Error("Enter an amount greater than zero.");
  if (!Number.isFinite(data.renewalDate)) throw new Error("Choose the next renewal date.");
  const existing = await db.subscriptions.get(id);
  if (!existing) throw new Error("This subscription no longer exists.");
  const dateChanged = existing.renewalDate !== data.renewalDate;
  await db.subscriptions.update(id, {
    ...data,
    name: data.name.trim(),
    ...(dateChanged ? { renewalDay: new Date(data.renewalDate).getDate() } : {}),
    // Any change to how or when it's paid gets a fresh attempt.
    failedRenewalDate: undefined,
    failureReason: undefined,
  });
};

export const updateSubscription = async (id: string, updates: Partial<Subscription>) => {
  await db.subscriptions.update(id, updates);
};
