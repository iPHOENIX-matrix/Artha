import { db } from "../db/db";
import { formatINR } from "../components/ui/format";
import type { Loan, LoanFeeType, LoanInterestMethod, LoanPayment, LoanPaymentKind } from "../db/db";
import { addLoanMonths, calculateLoanEMI, calculateLoanOutstanding, calculateLoanPreclosureQuote, calculateMonthlyInterest, getLoanSchedule } from "../utils/loanCalculations";
import { calculateBalance } from "../utils/calculations";

export type CreateLoanInput = {
  lender: string;
  purpose?: string;
  principalAmount: number;
  openingOutstandingPrincipal: number;
  annualInterestRate: number;
  interestMethod: LoanInterestMethod;
  tenureMonths: number;
  startDate: number;
  firstDueDate: number;
  bankAccountId: string;
  disbursementRecorded: boolean;
  preclosureAllowed: boolean;
  preclosureFeeType: LoanFeeType;
  preclosureFeeValue: number;
  advancePaymentAllowed: boolean;
  emiAmount?: number;
  autoDebit: boolean;
};

export const createLoan = async (input: CreateLoanInput) => {
  if (!input.lender.trim()) throw new Error("Enter the lender's name.");
  if (!Number.isFinite(input.principalAmount) || input.principalAmount <= 0) throw new Error("Enter a loan amount above zero.");
  if (!Number.isFinite(input.openingOutstandingPrincipal) || input.openingOutstandingPrincipal <= 0 || input.openingOutstandingPrincipal > input.principalAmount + 0.005) throw new Error("Outstanding principal must be above zero and no more than the loan amount.");
  if (!Number.isFinite(input.annualInterestRate) || input.annualInterestRate < 0 || input.annualInterestRate > 100) throw new Error("Enter a valid interest rate.");
  if (!Number.isInteger(input.tenureMonths) || input.tenureMonths < 1) throw new Error("Enter the number of installments left.");
  if (!Number.isFinite(input.startDate) || !Number.isFinite(input.firstDueDate)) throw new Error("Choose valid dates.");
  if (input.emiAmount !== undefined && (!Number.isFinite(input.emiAmount) || input.emiAmount <= 0)) throw new Error("Enter a valid EMI.");
  const id = crypto.randomUUID();
  const trackingStartedAt = Date.now();
  await db.transaction("rw", db.loans, db.transactions, async () => {
    const loan: Loan = { ...input, id, trackingStartedAt, autoDebitSince: input.autoDebit ? trackingStartedAt : undefined, dueDay: new Date(input.firstDueDate).getDate(), status: "ACTIVE" };
    await db.loans.add(loan);
    if (input.disbursementRecorded) {
      await db.transactions.add({
        id: crypto.randomUUID(),
        type: "LOAN_DISBURSEMENT",
        amount: input.principalAmount,
        category: `${input.lender} loan disbursement`,
        bankAccountId: input.bankAccountId,
        loanId: id,
        createdAt: input.startDate,
      });
    }
  });
  return id;
};

export const getLoans = async () => db.loans.toArray();
export const getAllLoanPayments = async () => db.loanPayments.toArray();
export const getLoanPayments = async (loanId: string) => db.loanPayments.where("loanId").equals(loanId).sortBy("paidAt");
export const updateLoanPaymentSettings = async (loanId: string, updates: Pick<Loan, "emiAmount" | "annualInterestRate" | "autoDebit" | "bankAccountId" | "disbursementRecorded">) => {
  if (updates.emiAmount !== undefined && (!Number.isFinite(updates.emiAmount) || updates.emiAmount <= 0)) throw new Error("Enter a valid lender EMI amount.");
  if (!Number.isFinite(updates.annualInterestRate) || updates.annualInterestRate < 0) throw new Error("Enter a valid annual interest rate.");
  await db.transaction("rw", db.loans, db.transactions, async () => {
    const loan = await db.loans.get(loanId);
    if (!loan) throw new Error("Loan not found.");
    const transactions = await db.transactions.toArray();
    const disbursements = transactions.filter((transaction) => transaction.loanId === loanId && transaction.type === "LOAN_DISBURSEMENT");
    const desiredAccountId = updates.bankAccountId;
    const projected = transactions.filter((transaction) => !(transaction.loanId === loanId && transaction.type === "LOAN_DISBURSEMENT"));
    if (updates.disbursementRecorded) projected.push({ id: "projected-disbursement", type: "LOAN_DISBURSEMENT", amount: loan.principalAmount, bankAccountId: desiredAccountId, loanId, createdAt: loan.startDate });
    const affectedAccountIds = new Set([...disbursements.map((transaction) => transaction.bankAccountId).filter((id): id is string => Boolean(id)), desiredAccountId]);
    for (const accountId of affectedAccountIds) {
      if (calculateBalance(projected, accountId) < 0) throw new Error("Changing this proceeds setting would make a bank account negative. Review its balance before changing the loan record.");
    }
    if (updates.disbursementRecorded) {
      const [first, ...duplicates] = disbursements;
      if (first) await db.transactions.update(first.id, { amount: loan.principalAmount, bankAccountId: desiredAccountId });
      else await db.transactions.add({ id: crypto.randomUUID(), type: "LOAN_DISBURSEMENT", amount: loan.principalAmount, bankAccountId: desiredAccountId, loanId, category: `${loan.lender} loan disbursement`, createdAt: loan.startDate });
      await Promise.all(duplicates.map((transaction) => db.transactions.delete(transaction.id)));
    } else {
      await Promise.all(disbursements.map((transaction) => db.transactions.delete(transaction.id)));
    }
    const turningOn = updates.autoDebit && !loan.autoDebit;
    await db.loans.update(loanId, {
      ...updates,
      // EMIs that fell due before auto-debit was switched on are left for you to record.
      ...(turningOn ? { autoDebitSince: Date.now(), autoDebitError: undefined, lastAutoDebitAttemptDueAt: undefined } : {}),
      ...(!updates.autoDebit ? { autoDebitError: undefined } : {}),
    });
  });
};

export const recordLoanPayment = async (input: {
  loanId: string;
  kind: Exclude<LoanPaymentKind, "PRECLOSURE">;
  amount: number;
  bankAccountId: string;
  applyToPrincipal: boolean;
  note?: string;
  /** Stable id for automatic payments, so the same installment is never recorded twice. */
  id?: string;
  /** When the payment happened (defaults to now; never in the future). */
  paidAt?: number;
}) => {
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("Payment amount must be greater than zero.");
  return db.transaction("rw", [db.loans, db.loanPayments, db.transactions, db.accounts], async () => {
    if (input.id) {
      const existing = await db.loanPayments.get(input.id);
      if (existing) return existing;
    }
    const loan = await db.loans.get(input.loanId);
    if (!loan || loan.status !== "ACTIVE") throw new Error("This loan is not active.");
    const account = await db.accounts.get(input.bankAccountId);
    if (!account) throw new Error("Choose the bank account this was paid from.");
    if (account.status === "CLOSED") throw new Error(`${account.name} is closed. Pay from another account.`);
    if (input.kind === "ADVANCE" && !loan.advancePaymentAllowed) throw new Error("Advance payments are not allowed for this loan.");
    const previousPayments = await db.loanPayments.where("loanId").equals(loan.id).toArray();
    const bankBalance = calculateBalance(await db.transactions.toArray(), input.bankAccountId);
    if (input.amount > bankBalance) throw new Error(`Not enough balance: the account has only ${formatINR(bankBalance)}.`);
    const outstanding = calculateLoanOutstanding(loan, previousPayments);
    const now = Math.min(input.paidAt ?? Date.now(), Date.now());
    let principalApplied = 0;
    let interestPaid = 0;
    let advanceCredit = 0;

    if (input.kind === "ADVANCE") {
      if (input.applyToPrincipal) principalApplied = Math.min(outstanding, input.amount);
      else advanceCredit = input.amount;
    } else {
      const payoff = outstanding + calculateMonthlyInterest(loan, outstanding);
      if (input.amount > payoff + 0.01) {
        throw new Error(`Only ₹${payoff.toLocaleString("en-IN", { maximumFractionDigits: 2 })} is left on this loan. Pay that amount to finish it.`);
      }
      interestPaid = Math.min(input.amount, calculateMonthlyInterest(loan, outstanding));
      principalApplied = Math.min(outstanding, Math.max(0, input.amount - interestPaid));
      advanceCredit = Math.max(0, input.amount - interestPaid - principalApplied);
    }

    const payment: LoanPayment = {
      id: input.id ?? crypto.randomUUID(), loanId: loan.id, kind: input.kind, amount: input.amount,
      paidAt: now, bankAccountId: input.bankAccountId, principalApplied, interestPaid,
      feePaid: 0, advanceCredit, note: input.note,
    };
    await db.loanPayments.add(payment);
    await db.transactions.add({
      id: crypto.randomUUID(), type: "LOAN_PAYMENT", amount: input.amount,
      category: `${loan.lender} ${input.kind === "EMI" ? "loan installment" : "advance payment"}`,
      bankAccountId: input.bankAccountId, loanId: loan.id, createdAt: now,
    });
    if (calculateLoanOutstanding(loan, [...previousPayments, payment]) <= 0.005) {
      await db.loans.update(loan.id, { status: "CLOSED", closedAt: now });
    }
    return payment;
  });
};

/** A payoff quote stays valid for this long after it is shown, so interest ticking up while you confirm can't make it fail. */
const QUOTE_VALID_MS = 30 * 60 * 1000;

export const precloseLoan = async (loanId: string, bankAccountId: string, quotedAt = Date.now()) =>
  db.transaction("rw", [db.loans, db.loanPayments, db.transactions, db.accounts], async () => {
    const loan = await db.loans.get(loanId);
    if (!loan || loan.status !== "ACTIVE") throw new Error("This loan is not active.");
    if (quotedAt > Date.now() || Date.now() - quotedAt > QUOTE_VALID_MS) throw new Error("This payoff quote has expired. Close and reopen it to get a fresh amount.");
    const payments = await db.loanPayments.where("loanId").equals(loanId).toArray();
    const quote = calculateLoanPreclosureQuote(loan, payments, quotedAt);
    const bankBalance = calculateBalance(await db.transactions.toArray(), bankAccountId);
    if (quote.total > bankBalance) throw new Error(`Not enough balance: the account has only ${formatINR(bankBalance)}.`);
    const maturityDate = addLoanMonths(loan.firstDueDate, loan.tenureMonths - 1, loan.dueDay);
    const scheduleDone = getLoanSchedule(loan, payments).remainingEmis <= 0;
    if (Date.now() < maturityDate && !loan.preclosureAllowed && !scheduleDone) throw new Error("The lender terms do not allow preclosure yet.");
    const account = await db.accounts.get(bankAccountId);
    if (!account || account.status === "CLOSED") throw new Error("Choose an open bank account.");
    const payment: LoanPayment = {
      id: crypto.randomUUID(), loanId, kind: "PRECLOSURE", amount: quote.total,
      paidAt: Date.now(), bankAccountId, principalApplied: quote.outstandingPrincipal,
      interestPaid: quote.accruedInterest, feePaid: quote.fee, advanceCredit: 0,
      note: "Estimated preclosure settlement",
    };
    await db.loanPayments.add(payment);
    if (quote.total > 0) {
      await db.transactions.add({
        id: crypto.randomUUID(), type: "LOAN_PAYMENT", amount: quote.total,
        category: `${loan.lender} loan preclosure`, bankAccountId, loanId, createdAt: payment.paidAt,
      });
    }
    if (quote.refund > 0) {
      await db.transactions.add({
        id: crypto.randomUUID(), type: "INCOME", amount: quote.refund,
        category: `${loan.lender} unused advance refunded`, bankAccountId, loanId, createdAt: payment.paidAt,
      });
    }
    await db.loans.update(loanId, { status: "CLOSED", closedAt: payment.paidAt });
    return payment;
  });

export const calculateLoanQuote = (loan: Loan, payments: LoanPayment[], asOf = Date.now()) => calculateLoanPreclosureQuote(loan, payments, asOf);
export const getEstimatedLoanEMI = (loan: Loan) => calculateLoanEMI(loan);

/** Most installments one app open will catch up per loan (a year), as a safety net. */
const MAX_CATCH_UP = 12;
const startOfDay = (timestamp: number) => {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

const runLoanAutoDebits = async () => {
  let recorded = 0;
  const loans = await getLoans();
  for (const { id } of loans) {
    for (let i = 0; i < MAX_CATCH_UP; i += 1) {
      const loan = await db.loans.get(id);
      if (!loan || loan.status !== "ACTIVE" || !loan.autoDebit) break;
      const payments = await getLoanPayments(loan.id);
      const { emi, nextDue, remainingEmis } = getLoanSchedule(loan, payments);
      const outstanding = calculateLoanOutstanding(loan, payments);
      // Advance credit covered the last installments: settle what's left (often ₹0, or a refund) and close.
      if (remainingEmis <= 0 && outstanding > 0 && calculateLoanPreclosureQuote(loan, payments).total <= 0) {
        try {
          await precloseLoan(loan.id, loan.bankAccountId);
          recorded += 1;
        } catch {
          // Leave it for the user to close from the Loans page.
        }
        break;
      }
      const since = startOfDay(loan.autoDebitSince ?? loan.trackingStartedAt);
      // Not due yet, schedule finished, or due before auto-debit was on (record that one yourself).
      if (remainingEmis <= 0 || nextDue > Date.now() || nextDue < since) break;
      try {
        await recordLoanPayment({
          id: `loan-${loan.id}-${nextDue}`,
          loanId: loan.id,
          kind: "EMI",
          // Never take more than what is actually left (e.g. after prepayments, the last EMI is smaller).
          amount: Math.ceil(Math.min(emi, outstanding + calculateMonthlyInterest(loan, outstanding)) * 100) / 100,
          bankAccountId: loan.bankAccountId,
          applyToPrincipal: false,
          paidAt: nextDue,
          note: "Auto-debit recorded in Artha ledger",
        });
        await db.loans.update(loan.id, { lastAutoDebitAttemptDueAt: nextDue, autoDebitError: undefined });
        recorded += 1;
      } catch (error) {
        // Leave the installment due; it is retried every time the app opens until it goes through.
        await db.loans.update(loan.id, {
          lastAutoDebitAttemptDueAt: nextDue,
          autoDebitError: error instanceof Error ? error.message : "Payment failed.",
        });
        break;
      }
    }
  }
  return recorded;
};

let autoDebitRun: Promise<number> | null = null;

/** Records every EMI that has fallen due since auto-debit was switched on, including ones missed while the app was closed. */
export const processDueLoanAutoDebits = async (): Promise<number> => {
  if (autoDebitRun) return autoDebitRun;
  autoDebitRun = (async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.locks) {
        return (await navigator.locks.request("artha-loan-autodebit", runLoanAutoDebits)) as number;
      }
      return await runLoanAutoDebits();
    } finally {
      autoDebitRun = null;
    }
  })();
  return autoDebitRun;
};
