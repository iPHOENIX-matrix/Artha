import type { Transaction, FD, BankAccount } from "../db/db";
import { calculateFDMaturityValue } from "./fdCalculations";

export const calculateBalance = (
  transactions: Transaction[],
  accountId: string
) => {
  let balance = 0;

  transactions.forEach((t) => {
    if (t.type === "INCOME" && t.bankAccountId === accountId)
      balance += t.amount;

    if (t.type === "EXPENSE" && t.bankAccountId === accountId)
      balance -= t.amount;

    if (t.type === "CREDIT_REPAY" && t.bankAccountId === accountId)
      balance -= t.amount;

    if (t.type === "LOAN_DISBURSEMENT" && t.bankAccountId === accountId)
      balance += t.amount;

    if (t.type === "LOAN_PAYMENT" && t.bankAccountId === accountId)
      balance -= t.amount;

    if (t.type === "TRANSFER" && t.bankAccountId === accountId)
      balance -= t.amount;

    if (t.type === "TRANSFER" && t.toBankAccountId === accountId)
      balance += t.amount;
  });

  return balance;
};

export const calculateTotalBalance = (
  transactions: Transaction[],
  bankAccounts: BankAccount[] = [],
  fds: FD[] = [],
) => {
  const bankTotal = bankAccounts.reduce((sum, account) => sum + calculateBalance(transactions, account.id), 0);

  const now = Date.now();
  const fdTotal = fds.reduce((sum, fd) => {
    if (fd.status !== "ACTIVE") return sum;
    const estimatedAsOf = Math.min(now, fd.maturityDate);
    return sum + calculateFDMaturityValue(fd.amount, fd.annualInterestRate ?? 0, fd.createdAt, estimatedAsOf, fd.compoundingFrequency ?? "QUARTERLY");
  }, 0);
  return bankTotal + fdTotal;
};
