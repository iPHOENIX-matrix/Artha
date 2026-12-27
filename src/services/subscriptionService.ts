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

const startOfDay = (timestamp: number) => {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};

/** Pause a subscription: nothing is charged until it is resumed, by hand or on `resumeOn`. */
export const pauseSubscription = async (id: string, resumeOn?: number) => {
  const sub = await db.subscriptions.get(id);
  if (!sub) throw new Error("This subscription no longer exists.");
  if (sub.pausedAt !== undefined) throw new Error(`${sub.name} is already paused.`);
  if (resumeOn !== undefined && (!Number.isFinite(resumeOn) || startOfDay(resumeOn) <= startOfDay(Date.now()))) {
    throw new Error("Choose a resume date after today.");
  }
  await db.subscriptions.update(id, { pausedAt: Date.now(), resumeOn, failedRenewalDate: undefined, failureReason: undefined });
};

/**
 * Resume a paused subscription. Billing restarts on `renewalDate` (today or later), optionally at a new price.
 * If that is today and it auto-debits, the next engine run charges it.
 */
export const resumeSubscription = async (id: string, data: { renewalDate: number; amount: number }) => {
  const sub = await db.subscriptions.get(id);
  if (!sub) throw new Error("This subscription no longer exists.");
  if (sub.pausedAt === undefined) throw new Error(`${sub.name} isn't paused.`);
  if (!Number.isFinite(data.amount) || data.amount <= 0) throw new Error("Enter an amount greater than zero.");
  if (!Number.isFinite(data.renewalDate) || startOfDay(data.renewalDate) < startOfDay(Date.now())) {
    throw new Error("Choose today or a later date for the next renewal.");
  }
  await db.subscriptions.update(id, {
    pausedAt: undefined,
    resumeOn: undefined,
    amount: data.amount,
    renewalDate: data.renewalDate,
    renewalDay: new Date(data.renewalDate).getDate(),
    failedRenewalDate: undefined,
    failureReason: undefined,
  });
};

export const updateSubscription = async (id: string, updates: Partial<Subscription>) => {
  await db.subscriptions.update(id, updates);
};
