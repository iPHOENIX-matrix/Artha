import type { Loan, LoanPayment } from "../db/db";

const DAY_MS = 24 * 60 * 60 * 1000;

export const calculateLoanEMI = (loan: Pick<Loan, "principalAmount" | "openingOutstandingPrincipal" | "emiAmount" | "annualInterestRate" | "interestMethod" | "tenureMonths">) => {
  if (loan.emiAmount && loan.emiAmount > 0) return loan.emiAmount;
  const principal = loan.openingOutstandingPrincipal ?? loan.principalAmount;
  const months = Math.max(1, loan.tenureMonths);
  const monthlyRate = loan.annualInterestRate / 1200;
  if (loan.interestMethod === "FLAT_RATE") {
    // Flat rate: interest is always charged on the ORIGINAL principal, the balance is spread over the remaining months.
    return principal / months + loan.principalAmount * monthlyRate;
  }
  if (monthlyRate === 0) return principal / months;
  const factor = (1 + monthlyRate) ** months;
  return principal * monthlyRate * factor / (factor - 1);
};

/**
 * Works out the annual rate implied by an EMI.
 * `principal` is what is still owed, over `tenureMonths` remaining installments. For flat-rate loans the
 * interest is charged on `originalPrincipal`, so the rate must be measured against that, not the balance.
 */
export const inferLoanTermsFromEMI = (principal: number, emi: number, tenureMonths: number, method: Loan["interestMethod"], originalPrincipal = principal) => {
  if (![principal, emi, tenureMonths, originalPrincipal].every(Number.isFinite) || principal <= 0 || emi <= 0 || tenureMonths < 1 || !Number.isInteger(tenureMonths) || originalPrincipal <= 0) return undefined;
  const totalInterest = emi * tenureMonths - principal;
  if (totalInterest < -0.01) return undefined;
  if (method === "FLAT_RATE") {
    const monthlyInterest = Math.max(0, emi - principal / tenureMonths);
    return { annualInterestRate: monthlyInterest * 1200 / originalPrincipal, totalInterest: Math.max(0, totalInterest) };
  }

  const minimumEmi = principal / tenureMonths;
  if (emi < minimumEmi - 0.01) return undefined;
  if (Math.abs(emi - minimumEmi) <= 0.01) return { annualInterestRate: 0, totalInterest: 0 };
  const paymentAtMonthlyRate = (rate: number) => {
    if (rate === 0) return minimumEmi;
    const factor = (1 + rate) ** tenureMonths;
    return principal * rate * factor / (factor - 1);
  };
  let low = 0;
  let high = 0.01;
  while (paymentAtMonthlyRate(high) < emi && high < 10) high *= 2;
  if (paymentAtMonthlyRate(high) < emi) return undefined;
  for (let index = 0; index < 100; index += 1) {
    const middle = (low + high) / 2;
    if (paymentAtMonthlyRate(middle) < emi) low = middle;
    else high = middle;
  }
  return { annualInterestRate: ((low + high) / 2) * 1200, totalInterest: Math.max(0, totalInterest) };
};

export const calculateLoanOutstanding = (loan: Loan, payments: LoanPayment[]) => {
  const principalPaid = payments
    .filter((payment) => payment.loanId === loan.id)
    .reduce((sum, payment) => sum + payment.principalApplied, 0);
  return Math.max(0, (loan.openingOutstandingPrincipal ?? loan.principalAmount) - principalPaid);
};

/** Where a loan is in its repayment schedule. Advance credit pre-pays whole EMIs and moves the schedule forward. */
export const getLoanSchedule = (loan: Loan, payments: LoanPayment[]) => {
  const own = payments.filter((payment) => payment.loanId === loan.id);
  const emi = calculateLoanEMI(loan);
  const emiCount = own.filter((payment) => payment.kind === "EMI").length;
  const advanceCredit = own.reduce((sum, payment) => sum + payment.advanceCredit, 0);
  const coveredEmis = Math.floor(advanceCredit / Math.max(emi, 0.01));
  return {
    emi,
    emiCount,
    advanceCredit,
    coveredEmis,
    remainingEmis: Math.max(0, loan.tenureMonths - emiCount - coveredEmis),
    nextDue: addLoanMonths(loan.firstDueDate, emiCount + coveredEmis, loan.dueDay),
  };
};

/**
 * Interest portion of one EMI, the way lenders amortize: one month of interest on the
 * outstanding principal (reducing balance) or on the original principal (flat rate).
 */
export const calculateMonthlyInterest = (loan: Loan, outstanding: number) =>
  (loan.interestMethod === "FLAT_RATE" ? loan.principalAmount : outstanding) * loan.annualInterestRate / 1200;

const round2 = (value: number) => Math.round(value * 100) / 100;

export const getLoanMaturityDate = (loan: Loan) => addLoanMonths(loan.firstDueDate, loan.tenureMonths - 1, loan.dueDay);

export const calculateLoanPreclosureQuote = (loan: Loan, payments: LoanPayment[], asOf = Date.now()) => {
  const outstandingPrincipal = calculateLoanOutstanding(loan, payments);
  const prior = payments.filter((payment) => payment.loanId === loan.id && (payment.kind === "EMI" || payment.principalApplied > 0)).sort((a, b) => b.paidAt - a.paidAt)[0];
  const accrualStart = Math.max(prior?.paidAt ?? loan.trackingStartedAt, loan.trackingStartedAt);
  const elapsedYears = Math.max(0, asOf - accrualStart) / (365 * DAY_MS);
  const interestBase = loan.interestMethod === "FLAT_RATE" ? loan.principalAmount : outstandingPrincipal;
  const accruedInterest = round2(interestBase * loan.annualInterestRate / 100 * elapsedYears);
  // No fee once the schedule is complete (matured, or the last installments were covered by advance credit).
  const scheduleDone = getLoanSchedule(loan, payments).remainingEmis <= 0;
  const fee = scheduleDone || asOf >= getLoanMaturityDate(loan) || !loan.preclosureAllowed || loan.preclosureFeeType === "NONE"
    ? 0
    : loan.preclosureFeeType === "PERCENT"
      ? round2(outstandingPrincipal * loan.preclosureFeeValue / 100)
      : loan.preclosureFeeType === "PERCENT_PRINCIPAL"
        ? round2(loan.principalAmount * loan.preclosureFeeValue / 100)
        : loan.preclosureFeeValue;
  const advanceCredit = payments.filter((payment) => payment.loanId === loan.id).reduce((sum, payment) => sum + payment.advanceCredit, 0);
  const owed = outstandingPrincipal + accruedInterest + fee;
  return {
    outstandingPrincipal,
    accruedInterest,
    fee,
    advanceCredit,
    total: round2(Math.max(0, owed - advanceCredit)),
    /** Advance credit left over after settling everything — returned to the bank on closure. */
    refund: round2(Math.max(0, advanceCredit - owed)),
  };
};

export const addLoanMonths = (timestamp: number, months: number, requestedDay?: number) => {
  const source = new Date(timestamp);
  const day = requestedDay ?? source.getDate();
  const firstOfTarget = new Date(source.getFullYear(), source.getMonth() + months, 1, source.getHours(), source.getMinutes(), source.getSeconds(), source.getMilliseconds());
  const lastDay = new Date(firstOfTarget.getFullYear(), firstOfTarget.getMonth() + 1, 0).getDate();
  firstOfTarget.setDate(Math.min(day, lastDay));
  return firstOfTarget.getTime();
};
