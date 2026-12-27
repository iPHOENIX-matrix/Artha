import { db } from "../db/db";
import type { BankAccount, CreditCard, CreditLimitGroup } from "../db/db";
import { calculateBalance } from "../utils/calculations";
import { calculateCreditUsed } from "../utils/creditCalculations";
import { isValidCycleDay } from "../utils/billingCycle";

const money = (value: number) => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const list = (names: string[]) => names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");

/* =======================
   🏦 BANK ACCOUNTS
======================= */

export const addAccount = async (name: string) => {
  if (!name.trim()) throw new Error("Give the account a name.");
  await db.accounts.add({
    id: crypto.randomUUID(),
    name,
  });
};

export const getAccounts = async (includeClosed = false) => {
  const accounts = await db.accounts.toArray();
  return includeClosed ? accounts : accounts.filter((account) => account.status !== "CLOSED");
};

export const updateAccount = async (id: string, updates: Partial<Pick<BankAccount, "name">>) => {
  if (updates.name !== undefined && !updates.name.trim()) throw new Error("Give the account a name.");
  return db.accounts.update(id, updates.name !== undefined ? { ...updates, name: updates.name.trim() } : updates);
};
/** Reasons an account can't be closed yet: money still in it, or things still paying from it. */
export const getAccountCloseBlockers = async (id: string) => {
  const [transactions, loans, fds, subs, plans, planTxns] = await Promise.all([
    db.transactions.toArray(), db.loans.toArray(), db.fds.toArray(), db.subscriptions.toArray(), db.plans.toArray(), db.planTransactions.toArray(),
  ]);
  const blockers: string[] = [];
  const balance = calculateBalance(transactions, id);
  if (Math.abs(balance) >= 0.005) blockers.push(`it still holds ${money(balance)} — transfer it out first`);
  const activeLoans = loans.filter((l) => l.status === "ACTIVE" && l.bankAccountId === id);
  if (activeLoans.length) blockers.push(`EMIs for ${list(activeLoans.map((l) => l.lender))} are paid from it`);
  if (fds.some((f) => f.status === "ACTIVE" && f.bankAccountId === id)) blockers.push("an active FD will pay out to it");
  const debits = subs.filter((s) => s.autoDebit && s.paymentSource !== "CREDIT" && s.bankAccountId === id);
  if (debits.length) blockers.push(`${list(debits.map((s) => s.name))} auto-debit${debits.length === 1 ? "s" : ""} from it`);
  const open = new Set(plans.filter((p) => !p.status || p.status === "ACTIVE" || p.status === "POSTPONED").map((p) => p.id));
  const earmarked = planTxns.filter((t) => t.bankAccountId === id && open.has(t.planId)).reduce((s, t) => s + (t.type === "SAVE" ? t.amount : -t.amount), 0);
  if (earmarked > 0.005) blockers.push(`${money(earmarked)} is set aside in it for goals`);
  return blockers;
};

export const closeAccount = async (id: string) => {
  const blockers = await getAccountCloseBlockers(id);
  if (blockers.length) throw new Error(`Can't close yet: ${blockers.join("; ")}.`);
  await db.accounts.update(id, { status: "CLOSED", closedAt: Date.now() });
};
export const reopenAccount = async (id: string) => db.accounts.update(id, { status: "ACTIVE", closedAt: undefined });

/* =======================
   💳 CREDIT CARDS
======================= */

export const addCreditCard = async (data: {
  name: string;
  totalLimit: number;
  customLimit?: number;
}) => {
  if (!data.name.trim()) throw new Error("Give the card a name.");
  if (!Number.isFinite(data.totalLimit) || data.totalLimit <= 0) throw new Error("Enter a credit limit above zero.");
  await db.creditCards.add({
    id: crypto.randomUUID(),
    name: data.name,
    totalLimit: data.totalLimit,
    customLimit: data.customLimit,
  });
};

export const getCreditCards = async (includeClosed = false) => {
  const cards = await db.creditCards.toArray();
  return includeClosed ? cards : cards.filter((card) => card.status !== "CLOSED");
};

export const updateCreditCard = async (id: string, updates: Partial<Pick<CreditCard, "name" | "totalLimit" | "customLimit" | "limitGroupId" | "statementDay" | "dueDay">>) => {
  if (updates.name !== undefined && !updates.name.trim()) throw new Error("Give the card a name.");
  for (const [key, label] of [["statementDay", "Statement day"], ["dueDay", "Due day"]] as const) {
    if (key in updates && updates[key] !== undefined && !isValidCycleDay(updates[key])) throw new Error(`${label} must be a day from 1 to 31.`);
  }
  if (updates.statementDay !== undefined && updates.statementDay === updates.dueDay) throw new Error("The due day can't be the same as the statement day.");
  if (updates.totalLimit !== undefined && (!Number.isFinite(updates.totalLimit) || updates.totalLimit <= 0)) throw new Error("Enter a credit limit above zero.");
  if (updates.limitGroupId && !(await db.creditLimitGroups.get(updates.limitGroupId))) throw new Error("That shared pool no longer exists.");
  return db.creditCards.update(id, updates);
};
export const closeCreditCard = async (id: string) => {
  const [transactions, subs] = await Promise.all([db.transactions.toArray(), db.subscriptions.toArray()]);
  const blockers: string[] = [];
  const due = calculateCreditUsed(transactions, id);
  if (due >= 0.005) blockers.push(`${money(due)} is still due — repay it first`);
  const charges = subs.filter((s) => s.autoDebit && s.paymentSource === "CREDIT" && s.creditCardId === id);
  if (charges.length) blockers.push(`${list(charges.map((s) => s.name))} ${charges.length === 1 ? "is" : "are"} charged to it`);
  if (blockers.length) throw new Error(`Can't close yet: ${blockers.join("; ")}.`);
  await db.creditCards.update(id, { status: "CLOSED", closedAt: Date.now() });
};
export const reopenCreditCard = async (id: string) => db.creditCards.update(id, { status: "ACTIVE", closedAt: undefined });

export const getCreditLimitGroups = async () => db.creditLimitGroups.toArray();
export const createCreditLimitGroup = async (name: string, totalLimit: number) => {
  if (!name.trim()) throw new Error("Give the pool a name.");
  if (!Number.isFinite(totalLimit) || totalLimit <= 0) throw new Error("Enter a shared limit above zero.");
  const group: CreditLimitGroup = { id: crypto.randomUUID(), name: name.trim(), totalLimit };
  await db.creditLimitGroups.add(group);
  return group;
};
export const updateCreditLimitGroup = async (id: string, updates: Partial<Pick<CreditLimitGroup, "name" | "totalLimit">>) => {
  if (updates.name !== undefined && !updates.name.trim()) throw new Error("Give the pool a name.");
  if (updates.totalLimit !== undefined && (!Number.isFinite(updates.totalLimit) || updates.totalLimit <= 0)) throw new Error("Enter a shared limit above zero.");
  return db.creditLimitGroups.update(id, updates);
};
export const deleteCreditLimitGroup = async (id: string) => db.transaction("rw", db.creditLimitGroups, db.creditCards, async () => {
  await db.creditCards.where("limitGroupId").equals(id).modify({ limitGroupId: undefined });
  await db.creditLimitGroups.delete(id);
});

export const getCreditCardById = async (
  id: string
) => {
  return await db.creditCards.get(id);
};

/* =======================
   📊 MONTHLY CREDIT LIMIT
======================= */

const LIMIT_ID = "global_limit";

export const setMonthlyCreditSpendLimit = async (
  amount: number
) => {
  const existing = await db.limits.get(LIMIT_ID);

  if (existing) {
    await db.limits.update(LIMIT_ID, {
      creditMonthlyLimit: amount,
    });
  } else {
    await db.limits.add({
      id: LIMIT_ID,
      bankMonthlyLimit: 0,
      creditMonthlyLimit: amount,
    });
  }
};

export const getMonthlyCreditSpendLimit =
  async () => {
    const data = await db.limits.get(LIMIT_ID);

    return data?.creditMonthlyLimit || 0;
  };
