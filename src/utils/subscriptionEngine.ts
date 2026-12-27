import { db } from "../db/db";
import type { Subscription } from "../db/db";
import { calculateBalance } from "./calculations";
import { addLoanMonths } from "./loanCalculations";
import { assertCardCanSpend } from "../services/transactionService";

const CYCLE_MONTHS: Record<Subscription["billingCycle"], number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
/** Safety cap so a very old renewal date can't spin forever (5 years of monthly renewals). */
const MAX_CYCLES_PER_RUN = 60;

/**
 * Next renewal after `from`, pinned to the subscription's renewal day and clamped to the
 * month's length: Jan 31 → Feb 28 → Mar 31, never Jan 31 → Mar 3.
 */
export const nextRenewalDate = (sub: Pick<Subscription, "billingCycle" | "renewalDay">, from: number) =>
  addLoanMonths(from, CYCLE_MONTHS[sub.billingCycle], sub.renewalDay ?? new Date(from).getDate());

/** Stable id per subscription per cycle, so the same renewal can never be charged twice — even from two tabs. */
const renewalTransactionId = (sub: Subscription) => `sub-${sub.id}-${sub.renewalDate}`;

type Step = "charged" | "done" | "failed";

const processOneCycle = (subscriptionId: string) =>
  db.transaction("rw", [db.subscriptions, db.transactions, db.accounts, db.creditCards, db.creditLimitGroups], async (): Promise<Step> => {
    const sub = await db.subscriptions.get(subscriptionId);
    if (!sub || isPaused(sub) || !sub.autoDebit || sub.renewalDate > Date.now()) return "done";

    const advance = () =>
      db.subscriptions.update(sub.id, {
        renewalDate: nextRenewalDate(sub, sub.renewalDate),
        renewalDay: sub.renewalDay ?? new Date(sub.renewalDate).getDate(),
        lastProcessedDate: sub.renewalDate,
        failedRenewalDate: undefined,
        failureReason: undefined,
      });

    const id = renewalTransactionId(sub);
    if (await db.transactions.get(id)) {
      await advance();
      return "charged";
    }

    const source = sub.paymentSource === "CREDIT" ? "CREDIT" : "BANK";
    const transactions = await db.transactions.toArray();
    try {
      if (!Number.isFinite(sub.amount) || sub.amount <= 0) throw new Error("Its amount isn't above zero. Delete it and add it again.");
      if (source === "BANK") {
        if (!sub.bankAccountId) throw new Error("No bank account is set for auto-debit.");
        const account = await db.accounts.get(sub.bankAccountId);
        if (!account) throw new Error("Its bank account no longer exists.");
        if (account.status === "CLOSED") throw new Error(`${account.name} is closed.`);
        const balance = calculateBalance(transactions, sub.bankAccountId);
        if (sub.amount > balance) throw new Error(`Not enough balance in ${account.name}.`);
      } else {
        await assertCardCanSpend(sub.creditCardId, sub.amount, transactions);
      }
    } catch (error) {
      // Keep the renewal date where it is so the charge is retried, and remember why it failed.
      await db.subscriptions.update(sub.id, {
        failedRenewalDate: sub.renewalDate,
        failureReason: error instanceof Error ? error.message : "Payment failed.",
      });
      return "failed";
    }

    await db.transactions.add({
      id,
      type: source === "CREDIT" ? "CREDIT_SPEND" : "EXPENSE",
      amount: sub.amount,
      category: `${sub.name} Subscription`,
      bankAccountId: source === "BANK" ? sub.bankAccountId : undefined,
      creditCardId: source === "CREDIT" ? sub.creditCardId : undefined,
      subscriptionId: sub.id,
      // Recorded on the day it actually renewed, not the day the app was opened.
      createdAt: Math.min(sub.renewalDate, Date.now()),
    });
    await advance();
    return "charged";
  });

let running: Promise<number> | null = null;

/** Paused subscriptions whose resume day has come are switched back on, with billing restarting that day. */
const resumeDue = async () => {
  const now = Date.now();
  const due = (await db.subscriptions.toArray()).filter((sub) => isPaused(sub) && sub.resumeOn !== undefined && sub.resumeOn <= now);
  for (const sub of due) {
    await db.subscriptions.update(sub.id, {
      pausedAt: undefined,
      resumeOn: undefined,
      renewalDate: sub.resumeOn,
      renewalDay: new Date(sub.resumeOn!).getDate(),
      failedRenewalDate: undefined,
      failureReason: undefined,
    });
  }
};

const runAll = async () => {
  let charged = 0;
  await resumeDue();
  const subs = await db.subscriptions.toArray();
  for (const sub of subs) {
    if (!sub.autoDebit) continue;
    for (let i = 0; i < MAX_CYCLES_PER_RUN; i += 1) {
      const step = await processOneCycle(sub.id);
      if (step !== "charged") break;
      charged += 1;
    }
  }
  return charged;
};

/**
 * Records every auto-debit renewal that has come due, catching up missed cycles.
 * Failed charges are not skipped: the subscription stays on that renewal and is retried next time.
 * Returns how many renewals were charged.
 */
export const runSubscriptionEngine = async (): Promise<number> => {
  if (running) return running;
  running = (async () => {
    try {
      // Serialise across tabs where supported; the stable transaction ids make it safe either way.
      if (typeof navigator !== "undefined" && navigator.locks) {
        return (await navigator.locks.request("artha-subscription-engine", runAll)) as number;
      }
      return await runAll();
    } finally {
      running = null;
    }
  })();
  return running;
};

/** User chose to skip a renewal that couldn't be charged (e.g. they paid it some other way). */
export const skipFailedRenewal = async (subscriptionId: string) =>
  db.transaction("rw", db.subscriptions, async () => {
    const sub = await db.subscriptions.get(subscriptionId);
    if (!sub) return;
    await db.subscriptions.update(sub.id, {
      renewalDate: nextRenewalDate(sub, sub.renewalDate),
      renewalDay: sub.renewalDay ?? new Date(sub.renewalDate).getDate(),
      lastProcessedDate: sub.renewalDate,
      failedRenewalDate: undefined,
      failureReason: undefined,
    });
  });

export const isPaused = (sub: Pick<Subscription, "pausedAt">) => sub.pausedAt !== undefined;

export const hasFailedRenewal = (sub: Subscription) => !isPaused(sub) && sub.autoDebit && sub.failedRenewalDate !== undefined && sub.failedRenewalDate === sub.renewalDate;
