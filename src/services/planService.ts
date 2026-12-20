import { db } from "../db/db";
import { calculateBalance } from "../utils/calculations";

/* =========================
   📦 TYPES
========================= */

export interface Plan {
  id: string;
  title: string;
  targetAmount: number;
  savedAmount: number;
  createdAt: number;
  targetDate?: number; // ✅ already supported
  status?: "ACTIVE" | "COMPLETED" | "POSTPONED" | "CANCELLED";
}

export interface PlanTransaction {
  id: string;
  planId: string;
  amount: number;
  bankAccountId: string;
  type: "SAVE" | "WITHDRAW";
  createdAt: number;
}

/* =========================
   📊 PLAN CRUD
========================= */

export const getPlans = async () => {
  return await db.plans.toArray();
};

export const createPlan = async ({
  title,
  targetAmount,
  targetDate,
}: {
  title: string;
  targetAmount: number;
  targetDate?: number;
}) => {
  if (!title.trim()) throw new Error("Give the goal a name.");
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) throw new Error("Enter a target above zero.");
  if (targetDate !== undefined && !Number.isFinite(targetDate)) throw new Error("Choose a valid target month.");
  await db.plans.add({
    id: crypto.randomUUID(),
    title,
    targetAmount,
    savedAmount: 0,
    createdAt: Date.now(),
    targetDate,
    status: "ACTIVE",
  });
};

export const updatePlanStatus = async (
  planId: string,
  status: NonNullable<Plan["status"]>,
  targetDate?: number,
) => {
  const updates: Partial<Plan> = { status };
  if (status === "POSTPONED" && targetDate !== undefined) updates.targetDate = targetDate;
  await db.plans.update(planId, updates);
};

const isOpen = (plan: Plan) => !plan.status || plan.status === "ACTIVE" || plan.status === "POSTPONED";
const money = (value: number) => `₹${Math.max(0, value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * How much of a bank account is free to earmark, and how much a given goal has earmarked there.
 * Only open goals hold money; completed or cancelled goals have released theirs.
 */
export const getEarmarkInfo = async (bankAccountId: string, planId?: string) => {
  const [transactions, plans, planTxns] = await Promise.all([db.transactions.toArray(), db.plans.toArray(), db.planTransactions.toArray()]);
  const openIds = new Set(plans.filter(isOpen).map((p) => p.id));
  let earmarked = 0;
  let inThisPlan = 0;
  for (const t of planTxns) {
    if (t.bankAccountId !== bankAccountId) continue;
    const signed = t.type === "SAVE" ? t.amount : -t.amount;
    if (openIds.has(t.planId)) earmarked += signed;
    if (t.planId === planId) inThisPlan += signed;
  }
  const balance = calculateBalance(transactions, bankAccountId);
  return { balance, earmarked, free: balance - earmarked, inThisPlan: Math.max(0, inThisPlan) };
};

export const addToPlan = async ({
  planId,
  amount,
  bankAccountId,
}: {
  planId: string;
  amount: number;
  bankAccountId: string;
}) => {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter an amount greater than zero.");
  await db.transaction("rw", [db.plans, db.planTransactions, db.transactions], async () => {
    const plan = await db.plans.get(planId);
    if (!plan) throw new Error("Goal not found.");
    const { free } = await getEarmarkInfo(bankAccountId, planId);
    if (amount > free + 0.005) throw new Error(`Only ${money(free)} in this account isn't already set aside.`);

    await db.planTransactions.add({
      id: crypto.randomUUID(),
      planId,
      amount,
      bankAccountId,
      type: "SAVE",
      createdAt: Date.now(),
    });
    await db.plans.update(planId, { savedAmount: plan.savedAmount + amount });
  });
};

export const withdrawFromPlan = async ({
  planId,
  amount,
  bankAccountId,
}: {
  planId: string;
  amount: number;
  bankAccountId: string;
}) => {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter an amount greater than zero.");
  await db.transaction("rw", [db.plans, db.planTransactions, db.transactions], async () => {
    const plan = await db.plans.get(planId);
    if (!plan) throw new Error("Goal not found.");
    if (amount > plan.savedAmount + 0.005) throw new Error(`This goal only has ${money(plan.savedAmount)} saved.`);
    const { inThisPlan } = await getEarmarkInfo(bankAccountId, planId);
    if (amount > inThisPlan + 0.005) throw new Error(`This goal has ${money(inThisPlan)} set aside in that account. Pick the account the money was saved from.`);

    await db.planTransactions.add({
      id: crypto.randomUUID(),
      planId,
      amount,
      bankAccountId,
      type: "WITHDRAW",
      createdAt: Date.now(),
    });
    await db.plans.update(planId, { savedAmount: plan.savedAmount - amount });
  });
};

export const getPlanTransactions = async (planId: string) => {
  return await db.planTransactions
    .where("planId")
    .equals(planId)
    .toArray();
};

/* =========================
   🗑️ DELETE TRANSACTION
========================= */

export const deletePlanTransaction = async (txnId: string) => {
  await db.transaction("rw", [db.plans, db.planTransactions, db.transactions], async () => {
    const txn = await db.planTransactions.get(txnId);
    if (!txn) return;
    const plan = await db.plans.get(txn.planId);
    if (!plan) {
      await db.planTransactions.delete(txnId);
      return;
    }
    const remaining = (await db.planTransactions.where("planId").equals(plan.id).toArray()).filter((t) => t.id !== txnId);
    // What this goal would still hold in that account without this entry. Below zero means a later
    // withdrawal took out money that only this entry put in.
    const inAccount = remaining.filter((t) => t.bankAccountId === txn.bankAccountId).reduce((s, t) => s + (t.type === "SAVE" ? t.amount : -t.amount), 0);
    if (inAccount < -0.005) throw new Error("Money from this entry was withdrawn later. Delete that withdrawal first.");
    if (txn.type === "WITHDRAW" && isOpen(plan)) {
      // Undoing a withdrawal sets that money aside again, so it must still be free in the account.
      const { free } = await getEarmarkInfo(txn.bankAccountId, plan.id);
      if (txn.amount > free + 0.005) throw new Error(`Undoing this would set aside ${money(txn.amount)}, but only ${money(free)} is free in that account.`);
    }
    await db.planTransactions.delete(txnId);
    // Recompute from the entries themselves so the goal's total can never drift from its history.
    const saved = remaining.reduce((s, t) => s + (t.type === "SAVE" ? t.amount : -t.amount), 0);
    await db.plans.update(plan.id, { savedAmount: Math.max(0, Math.round(saved * 100) / 100) });
  });
};
