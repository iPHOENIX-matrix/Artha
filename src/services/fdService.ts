import { db } from "../db/db";
import { formatINR } from "../components/ui/format";
import type { FD, Transaction } from "../db/db";
import { calculateFDMaturityValue } from "../utils/fdCalculations";
import { calculateBalance } from "../utils/calculations";
import type { CompoundingFrequency } from "../utils/fdCalculations";

const round2 = (value: number) => Math.round(value * 100) / 100;

export const createFD = async (data: {
  bankAccountId: string;
  amount: number;
  maturityDate: number;
  deductFromBank: boolean;
  annualInterestRate: number;
  compoundingFrequency: CompoundingFrequency;
}) => {
  const time = Date.now();
  if (!Number.isFinite(data.amount) || data.amount <= 0) throw new Error("Enter an FD amount above zero.");
  if (!Number.isFinite(data.annualInterestRate) || data.annualInterestRate < 0 || data.annualInterestRate > 100) throw new Error("Enter a valid interest rate.");
  if (!Number.isFinite(data.maturityDate) || data.maturityDate <= time) throw new Error("Choose a maturity date in the future.");
  const fdId = crypto.randomUUID();
  const maturityAmount = round2(calculateFDMaturityValue(data.amount, data.annualInterestRate, time, data.maturityDate, data.compoundingFrequency));
  await db.transaction("rw", db.fds, db.transactions, db.accounts, async () => {
    const account = await db.accounts.get(data.bankAccountId);
    if (!account || account.status === "CLOSED") throw new Error("Choose an open bank account.");
    if (data.deductFromBank) {
      const balance = calculateBalance(await db.transactions.toArray(), data.bankAccountId);
      if (data.amount > balance) throw new Error(`Not enough balance: the account has only ${formatINR(balance)}.`);
    }
    await db.fds.add({
      id: fdId,
      bankAccountId: data.bankAccountId,
      amount: data.amount,
      createdAt: time,
      maturityDate: data.maturityDate,
      status: "ACTIVE",
      annualInterestRate: data.annualInterestRate,
      compoundingFrequency: data.compoundingFrequency,
      maturityAmount,
    });

    await db.transactions.add({
      id: crypto.randomUUID(),
      type: "FD_BOOKED",
      amount: data.amount,
      category: "FD Created",
      bankAccountId: data.bankAccountId,
      fdId,
      createdAt: time,
    });

    if (data.deductFromBank) {
      await db.transactions.add({
        id: crypto.randomUUID(),
        type: "EXPENSE",
        amount: data.amount,
        category: "FD Deduction",
        bankAccountId: data.bankAccountId,
        fdId,
        createdAt: time,
      });
    }
  });
};

export const withdrawFD = async (id: string, closurePenalty = 0) => {
  await db.transaction("rw", db.fds, db.transactions, async () => {
    const fd = await db.fds.get(id);
    if (!fd || fd.status !== "ACTIVE") return;
    const now = Date.now();
    // Money is stored to the paisa: unrounded interest leaves fractions like ₹0.0000004 that block closing the account.
    const grossValue = round2(now >= fd.maturityDate
      ? fd.maturityAmount ?? fd.amount
      : calculateFDMaturityValue(fd.amount, fd.annualInterestRate ?? 0, fd.createdAt, now, fd.compoundingFrequency ?? "QUARTERLY"));
    const appliedPenalty = round2(Math.min(grossValue, Math.max(0, closurePenalty)));
    const netValue = round2(grossValue - appliedPenalty);
    await db.fds.update(id, { status: "WITHDRAWN", withdrawnAt: now, closurePenalty: appliedPenalty, closedValue: netValue });
    await db.transactions.add({
      id: crypto.randomUUID(),
      type: "INCOME",
      amount: netValue,
      category: now < fd.maturityDate ? "FD Closed Early" : "FD Matured",
      bankAccountId: fd.bankAccountId,
      fdId: fd.id,
      createdAt: now,
    });
  });
};

/** Transactions that belong to an FD: booking log, bank deduction and payout. Older FDs have no fdId, so match them by time. */
const linkedTransactions = (fd: FD, transactions: Transaction[]) =>
  transactions.filter((t) => {
    if (t.fdId) return t.fdId === fd.id;
    if (t.bankAccountId !== fd.bankAccountId) return false;
    const isBooking = t.createdAt === fd.createdAt && Math.abs(t.amount - fd.amount) < 0.005 && (t.type === "FD_BOOKED" || (t.type === "EXPENSE" && t.category === "FD Deduction"));
    const isPayout = fd.withdrawnAt !== undefined && t.createdAt === fd.withdrawnAt && t.type === "INCOME" && (t.category === "FD Closed Early" || t.category === "FD Matured");
    return isBooking || isPayout;
  });

/**
 * Deleting an FD means "this FD never existed": its deduction is returned to the bank and any payout is removed,
 * so balances are exactly as they would be without it.
 */
export const deleteFD = async (id: string) => {
  await db.transaction("rw", db.fds, db.transactions, async () => {
    const fd = await db.fds.get(id);
    if (!fd) return;
    const transactions = await db.transactions.toArray();
    const linked = linkedTransactions(fd, transactions);
    const linkedIds = new Set(linked.map((t) => t.id));
    const remaining = transactions.filter((t) => !linkedIds.has(t.id));
    if (calculateBalance(remaining, fd.bankAccountId) < 0 && calculateBalance(remaining, fd.bankAccountId) < calculateBalance(transactions, fd.bankAccountId)) {
      throw new Error("The payout from this FD has already been spent, so deleting it would make the bank balance negative.");
    }
    await db.transactions.bulkDelete([...linkedIds]);
    await db.fds.delete(id);
  });
};

export const getFDs = async () => {
  return await db.fds.toArray();
};
