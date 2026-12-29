import Dexie from "dexie";

export interface BankAccount {
  id: string;
  name: string;
  status?: "ACTIVE" | "CLOSED";
  closedAt?: number;
}

export interface CreditCard {
  id: string;
  name: string;
  totalLimit: number;
  customLimit?: number;
  status?: "ACTIVE" | "CLOSED";
  closedAt?: number;
  limitGroupId?: string;
  /** Day of the month (1–31) the bill is generated; short months use their last day. */
  statementDay?: number;
  /** Day of the month (1–31) the bill must be paid by. */
  dueDay?: number;
}

export interface CreditLimitGroup {
  id: string;
  name: string;
  totalLimit: number;
}

export type LoanInterestMethod = "REDUCING_BALANCE" | "FLAT_RATE";
export type LoanStatus = "ACTIVE" | "CLOSED";
/** PERCENT = % of outstanding principal; PERCENT_PRINCIPAL = % of the original loan amount. */
export type LoanFeeType = "NONE" | "PERCENT" | "PERCENT_PRINCIPAL" | "FIXED";
export type LoanPaymentKind = "EMI" | "ADVANCE" | "PRECLOSURE";

export interface Loan {
  id: string;
  lender: string;
  purpose?: string;
  principalAmount: number;
  openingOutstandingPrincipal?: number;
  emiAmount?: number;
  annualInterestRate: number;
  interestMethod: LoanInterestMethod;
  tenureMonths: number;
  startDate: number;
  trackingStartedAt: number;
  firstDueDate: number;
  dueDay: number;
  bankAccountId: string;
  autoDebit: boolean;
  lastAutoDebitAttemptDueAt?: number;
  /** When auto-debit was switched on; dues before this are never auto-paid. */
  autoDebitSince?: number;
  /** Why the last automatic EMI could not be recorded (cleared on success). */
  autoDebitError?: string;
  disbursementRecorded: boolean;
  preclosureAllowed: boolean;
  preclosureFeeType: LoanFeeType;
  preclosureFeeValue: number;
  advancePaymentAllowed: boolean;
  status: LoanStatus;
  closedAt?: number;
}

export interface LoanPayment {
  id: string;
  loanId: string;
  kind: LoanPaymentKind;
  amount: number;
  paidAt: number;
  bankAccountId: string;
  principalApplied: number;
  interestPaid: number;
  feePaid: number;
  advanceCredit: number;
  note?: string;
}

export type TransactionType =
  | "INCOME"
  | "EXPENSE"
  | "TRANSFER"
  | "CREDIT_SPEND"
  | "CREDIT_REPAY"
  | "FD_BOOKED"
  | "LOAN_DISBURSEMENT"
  | "LOAN_PAYMENT";

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category?: string;
  bankAccountId?: string;
  toBankAccountId?: string;
  creditCardId?: string;
  loanId?: string;
  /** Links FD booking / deduction / payout rows to their FD so deleting the FD can undo them. */
  fdId?: string;
  /** Links an auto-debited renewal to its subscription. */
  subscriptionId?: string;
  /** Links card EMI rows (the converted amount, monthly interest, fees) to their EMI plan. */
  emiId?: string;
  emiPart?: "PRINCIPAL" | "INTEREST" | "FEE";
  createdAt: number;
}

/** A card purchase converted to EMI. The schedule is worked out from these terms (see utils/emi.ts). */
export interface CardEmi {
  id: string;
  creditCardId: string;
  title: string;
  kind: "NO_COST" | "STANDARD";
  items: { name: string; amount: number; noCost: boolean }[];
  purchasedAt: number;
  listPrice: number;
  discount: number;
  /** Amount converted to EMI, blocked on the card limit and released as each EMI is billed. */
  principal: number;
  annualRate: number;
  tenureMonths: number;
  emi: number;
  processingFee: number;
  gstRate: number;
  /** Billing date of the first EMI, and the day of month later ones are billed on. */
  firstInstallmentAt: number;
  billingDay: number;
  /** EMIs whose interest has been recorded on the card. */
  chargedCount: number;
  status: "ACTIVE" | "COMPLETED" | "PRECLOSED";
  closedAt?: number;
  createdAt: number;
}

export interface FD {
  id: string;
  bankAccountId: string;
  amount: number;
  createdAt: number;
  maturityDate: number;
  status: "ACTIVE" | "WITHDRAWN";
  withdrawnAt?: number;
  annualInterestRate?: number;
  compoundingFrequency?: "SIMPLE" | "MONTHLY" | "QUARTERLY" | "YEARLY";
  closurePenalty?: number;
  maturityAmount?: number;
  closedValue?: number;
}

export interface SpendingLimit {
  id: string;
  bankMonthlyLimit: number;
  creditMonthlyLimit: number;
}

/* =========================
   🆕 FINANCE PLANNER TYPES
========================= */

export interface Plan {
  id: string;
  title: string;
  targetAmount: number;
  savedAmount: number;
  createdAt: number;
  targetDate?: number; // ✅ NEW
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
   🆕 SUBSCRIPTIONS
========================= */

export interface Subscription {
  id: string;
  name: string;
  amount: number;
  billingCycle: "MONTHLY" | "YEARLY" | "QUARTERLY";
  renewalDate: number;
  autoDebit: boolean;

  paymentSource?: "BANK" | "CREDIT";
  bankAccountId?: string;
  creditCardId?: string;

  lastProcessedDate?: number;
  /** Day of month the subscription renews on (keeps 31st-of-month renewals from drifting). */
  renewalDay?: number;
  /** Renewal date whose auto-debit last failed; it is retried on the next app open. */
  failedRenewalDate?: number;
  failureReason?: string;
  /** Set while the subscription is paused: nothing is charged until it is resumed. */
  pausedAt?: number;
  /** Optional day a paused subscription resumes by itself; billing restarts on that day. */
  resumeOn?: number;
}

class ArthaDB extends Dexie {
  accounts!: Dexie.Table<BankAccount, string>;
  creditCards!: Dexie.Table<CreditCard, string>;
  transactions!: Dexie.Table<Transaction, string>;
  fds!: Dexie.Table<FD, string>;
  limits!: Dexie.Table<SpendingLimit, string>;

  plans!: Dexie.Table<Plan, string>;
  planTransactions!: Dexie.Table<PlanTransaction, string>;

  subscriptions!: Dexie.Table<Subscription, string>;
  creditLimitGroups!: Dexie.Table<CreditLimitGroup, string>;
  loans!: Dexie.Table<Loan, string>;
  loanPayments!: Dexie.Table<LoanPayment, string>;
  cardEmis!: Dexie.Table<CardEmi, string>;

  constructor() {
    super("ArthaDB");

    this.version(2).stores({
      accounts: "id",
      creditCards: "id",
      transactions:
        "id, type, category, bankAccountId, toBankAccountId, creditCardId",
      fds: "id, bankAccountId",
      limits: "id",
    });

    this.version(3).stores({
      accounts: "id",
      creditCards: "id",
      transactions:
        "id, type, category, bankAccountId, toBankAccountId, creditCardId",
      fds: "id, bankAccountId",
      limits: "id",
      plans: "id",
      planTransactions: "id, planId, bankAccountId",
    });

    // ✅ NEW VERSION (SAFE UPGRADE)
    this.version(4).stores({
      accounts: "id",
      creditCards: "id",
      transactions:
        "id, type, category, bankAccountId, toBankAccountId, creditCardId",
      fds: "id, bankAccountId",
      limits: "id",
      plans: "id, targetDate",
      planTransactions: "id, planId, bankAccountId",
    });

    this.version(5).stores({
      accounts: "id",
      creditCards: "id",
      transactions:
        "id, type, category, bankAccountId, toBankAccountId, creditCardId",
      fds: "id, bankAccountId",
      limits: "id",
      plans: "id, targetDate",
      planTransactions: "id, planId, bankAccountId",

      // 🆕 NEW
      subscriptions: "id, renewalDate",
    });

    this.version(6).stores({
      accounts: "id, status",
      creditCards: "id, status, limitGroupId",
      creditLimitGroups: "id",
      transactions: "id, type, category, bankAccountId, toBankAccountId, creditCardId, createdAt",
      fds: "id, bankAccountId, status",
      limits: "id",
      plans: "id, targetDate, status",
      planTransactions: "id, planId, bankAccountId",
      subscriptions: "id, renewalDate",
    });

    this.version(7).stores({
      accounts: "id, status",
      creditCards: "id, status, limitGroupId",
      creditLimitGroups: "id",
      transactions: "id, type, category, bankAccountId, toBankAccountId, creditCardId, loanId, createdAt",
      fds: "id, bankAccountId, status",
      limits: "id",
      plans: "id, targetDate, status",
      planTransactions: "id, planId, bankAccountId",
      subscriptions: "id, renewalDate",
      loans: "id, status, bankAccountId",
      loanPayments: "id, loanId, kind, paidAt, bankAccountId",
    });

    this.version(8).stores({
      accounts: "id, status",
      creditCards: "id, status, limitGroupId",
      creditLimitGroups: "id",
      transactions: "id, type, category, bankAccountId, toBankAccountId, creditCardId, loanId, createdAt",
      fds: "id, bankAccountId, status",
      limits: "id",
      plans: "id, targetDate, status",
      planTransactions: "id, planId, bankAccountId",
      subscriptions: "id, renewalDate",
      loans: "id, status, bankAccountId",
      loanPayments: "id, loanId, kind, paidAt, bankAccountId",
    }).upgrade((transaction) => transaction.table("loans").toCollection().modify((loan: Loan) => {
      loan.autoDebit ??= false;
    }));

    this.version(9).stores({
      accounts: "id, status",
      creditCards: "id, status, limitGroupId",
      creditLimitGroups: "id",
      transactions: "id, type, category, bankAccountId, toBankAccountId, creditCardId, loanId, createdAt",
      fds: "id, bankAccountId, status",
      limits: "id",
      plans: "id, targetDate, status",
      planTransactions: "id, planId, bankAccountId",
      subscriptions: "id, renewalDate",
      loans: "id, status, bankAccountId",
      loanPayments: "id, loanId, kind, paidAt, bankAccountId",
      cardEmis: "id, creditCardId, status",
    });
  }
}

export const db = new ArthaDB();
