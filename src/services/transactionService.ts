import { db } from "../db/db";
import type { Transaction } from "../db/db";
import { calculateBalance } from "../utils/calculations";
import { calculateCardHeadroom } from "../utils/creditCalculations";

const money = (value: number) => `${value < 0 ? "−" : ""}₹${Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const addTransaction = async (data: {
  type:
    | "INCOME"
    | "EXPENSE"
    | "CREDIT_SPEND"
    | "CREDIT_REPAY"
    | "FD_BOOKED";
  amount: number;
  category?: string;
  bankAccountId?: string;
  creditCardId?: string;
}) => {
  if (!Number.isFinite(data.amount) || data.amount <= 0) throw new Error("Amount must be greater than zero.");
  await db.transaction("rw", [db.transactions, db.creditCards, db.creditLimitGroups, db.accounts], async () => {
    if (data.bankAccountId) {
      const account = await db.accounts.get(data.bankAccountId);
      if (!account) throw new Error("That bank account no longer exists.");
      if (account.status === "CLOSED") throw new Error(`${account.name} is closed.`);
    }
    const transactions = await db.transactions.toArray();
    if ((data.type === "EXPENSE" || data.type === "CREDIT_REPAY") && data.bankAccountId) {
      const balance = calculateBalance(transactions, data.bankAccountId);
      if (data.amount > balance) throw new Error(`Insufficient bank balance. This payment would leave ${money(balance - data.amount)} in the account.`);
    }
    if (data.type === "CREDIT_SPEND") await assertCardCanSpend(data.creditCardId, data.amount, transactions);
    if (data.type === "CREDIT_REPAY") {
      if (!data.creditCardId || !data.bankAccountId) throw new Error("Choose the card and the bank account.");
      const due = Math.max(0, rawCardUsed(transactions, data.creditCardId));
      if (data.amount > due + 0.005) {
        const name = (await db.creditCards.get(data.creditCardId))?.name ?? "This card";
        throw new Error(due > 0 ? `${name} only has ${money(due)} due. Pay that amount or less.` : `${name} has nothing due.`);
      }
    }

    await db.transactions.add({
      id: crypto.randomUUID(),
      type: data.type,
      amount: data.amount,
      category: data.category,
      bankAccountId: data.bankAccountId,
      creditCardId: data.creditCardId,
      createdAt: Date.now(),
    });
  });
};

/** Throws if the card is missing, closed, or the spend would go over its (or its pool's) limit. Call inside a transaction that includes creditCards and creditLimitGroups. */
export const assertCardCanSpend = async (cardId: string | undefined, amount: number, transactions: Transaction[]) => {
  if (!cardId) throw new Error("Choose a credit card.");
  const [card, cards, groups] = await Promise.all([db.creditCards.get(cardId), db.creditCards.toArray(), db.creditLimitGroups.toArray()]);
  if (!card) throw new Error("That credit card no longer exists.");
  if (card.status === "CLOSED") throw new Error(`${card.name} is closed. Reopen it in Settings to record spends.`);
  const headroom = calculateCardHeadroom(transactions, card, cards, groups);
  if (amount > headroom + 0.005) {
    throw new Error(`Over limit. ${card.name} has only ${money(Math.max(0, headroom))} available.`);
  }
};

const FD_CATEGORIES = new Set(["FD Created", "FD Deduction", "FD Closed Early", "FD Matured"]);

/** Rows owned by an FD or a loan can only be changed from that FD or loan, or their numbers fall out of sync. */
export const managedBy = (t: Transaction): "fd" | "loan" | "emi" | null => {
  if (t.emiId) return "emi";
  if (t.loanId || t.type === "LOAN_PAYMENT" || t.type === "LOAN_DISBURSEMENT") return "loan";
  if (t.fdId || t.type === "FD_BOOKED" || (t.category && FD_CATEGORIES.has(t.category) && (t.type === "EXPENSE" || t.type === "INCOME"))) return "fd";
  return null;
};

const rawCardUsed = (transactions: Transaction[], cardId: string) =>
  transactions.reduce((sum, t) => (t.creditCardId !== cardId ? sum : t.type === "CREDIT_SPEND" ? sum + t.amount : t.type === "CREDIT_REPAY" ? sum - t.amount : sum), 0);

/**
 * Deletes a transaction unless that would leave a bank account below zero (e.g. deleting income
 * that has already been spent) or a card with more repaid than spent.
 */
export const deleteTransaction = async (id: string) => {
  await db.transaction("rw", [db.transactions, db.accounts, db.creditCards], async () => {
    const t = await db.transactions.get(id);
    if (!t) return;
    const owner = managedBy(t);
    if (owner === "fd") throw new Error("This belongs to a fixed deposit. Delete or close the FD instead.");
    if (owner === "loan") throw new Error("This belongs to a loan. Manage it from the Loans screen.");
    if (owner === "emi") throw new Error("This belongs to a card EMI. Delete or preclose the EMI from the Cards screen.");
    const all = await db.transactions.toArray();
    const rest = all.filter((x) => x.id !== id);
    for (const accountId of [t.bankAccountId, t.toBankAccountId].filter((x): x is string => Boolean(x))) {
      const after = calculateBalance(rest, accountId);
      if (after < -0.005 && after < calculateBalance(all, accountId)) {
        const name = (await db.accounts.get(accountId))?.name ?? "The account";
        throw new Error(`${name} would drop to −${money(-after)}. That money has already been spent or moved, so delete those later transactions first.`);
      }
    }
    if (t.creditCardId && t.type === "CREDIT_SPEND" && rawCardUsed(rest, t.creditCardId) < -0.005) {
      const name = (await db.creditCards.get(t.creditCardId))?.name ?? "this card";
      throw new Error(`This spend has already been repaid on ${name}. Delete the repayment first.`);
    }
    await db.transactions.delete(id);
  });
};

export const transferMoney = async (
  fromAccountId: string,
  toAccountId: string,
  amount: number
) => {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Transfer amount must be greater than zero.");
  if (fromAccountId === toAccountId) throw new Error("Choose two different accounts.");
  await db.transaction("rw", db.transactions, db.accounts, async () => {
    const [from, to] = await Promise.all([db.accounts.get(fromAccountId), db.accounts.get(toAccountId)]);
    if (!from || !to) throw new Error("One of these accounts no longer exists.");
    if (from.status === "CLOSED" || to.status === "CLOSED") throw new Error(`${from.status === "CLOSED" ? from.name : to.name} is closed.`);
    const balance = calculateBalance(await db.transactions.toArray(), fromAccountId);
    if (amount > balance) throw new Error(`Insufficient balance. This transfer would leave ${money(balance - amount)} in the source account.`);
    await db.transactions.add({
      id: crypto.randomUUID(),
      type: "TRANSFER",
      amount,
      bankAccountId: fromAccountId,
      toBankAccountId: toAccountId,
      createdAt: Date.now(),
    });
  });
};

export const getTransactions = async () => {
  return await db.transactions.toArray();
};

export const getTransactionsInRange = async (startAt: number, endAt: number) => {
  return db.transactions.where("createdAt").between(startAt, endAt, true, true).reverse().toArray();
};
