/**
 * Card EMI maths, as Indian banks do it.
 *
 * - The bank lends the order value at a yearly rate on a reducing balance: EMI = P·r(1+r)^n / ((1+r)^n − 1).
 * - "No Cost EMI": the seller knocks the bank's interest off the price upfront, so the discount D satisfies
 *   D = interest on (price − D), i.e. D = price · f / (1 + f) where f = n·factor − 1 is the interest share.
 *   The EMI then works out to price / n. Items without the offer (add-ons, services) carry real interest.
 * - The bank adds GST (18%) on every month's interest and on the processing fee. That's the hidden cost of "no cost".
 */

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export interface EmiItem {
  name: string;
  amount: number;
  /** Covered by the No Cost EMI offer (the seller pays the interest as a discount). */
  noCost: boolean;
}

export interface EmiTerms {
  items: EmiItem[];
  tenureMonths: number;
  /** Bank's yearly interest rate, in %. */
  annualRate: number;
  /** Exact discount from the order page; worked out from the rate when not given. */
  discount?: number;
  processingFee?: number;
  /** GST on interest and fees, in %. */
  gstRate?: number;
}

export interface Installment {
  index: number;
  principal: number;
  interest: number;
  gst: number;
  /** What the statement shows for this EMI: principal + interest + GST. */
  total: number;
  /** Principal still owed after this EMI. */
  balance: number;
}

export interface EmiBreakdown {
  listPrice: number;
  noCostBase: number;
  discount: number;
  /** Amount the bank converts to EMI: blocked on the card limit right away. */
  principal: number;
  emi: number;
  interest: number;
  gst: number;
  processingFee: number;
  feeGst: number;
  /** Everything that leaves your pocket over the tenure. */
  totalPaid: number;
  /** totalPaid − listPrice: what the EMI really costs you compared with paying in full. */
  extraCost: number;
  /** Interest the discount doesn't cover (it comes from add-ons outside the offer). */
  netInterest: number;
  schedule: Installment[];
}

const factor = (months: number, monthlyRate: number) => {
  if (monthlyRate <= 0) return 1 / months;
  const growth = (1 + monthlyRate) ** months;
  return (monthlyRate * growth) / (growth - 1);
};

/** Share of the principal paid as interest over the tenure. */
export const interestShare = (months: number, annualRate: number) => months * factor(months, annualRate / 1200) - 1;

/** Discount a seller gives on a No Cost EMI for this price, tenure and bank rate. */
export const noCostDiscount = (price: number, months: number, annualRate: number) => {
  const f = interestShare(months, annualRate);
  return round2((price * f) / (1 + f));
};

/** Month-by-month schedule. EMI is rounded to the paisa; the last one is adjusted so the loan closes exactly. */
export const buildSchedule = (principal: number, annualRate: number, months: number, gstRate = 0, emi?: number): Installment[] => {
  const r = annualRate / 1200;
  const payment = emi ?? round2(principal * factor(months, r));
  const rows: Installment[] = [];
  let balance = principal;
  for (let index = 1; index <= months; index += 1) {
    const interest = round2(balance * r);
    const principalPart = index === months ? round2(balance) : Math.min(round2(balance), round2(payment - interest));
    balance = round2(balance - principalPart);
    const gst = round2((interest * gstRate) / 100);
    rows.push({ index, principal: principalPart, interest, gst, total: round2(principalPart + interest + gst), balance });
  }
  return rows;
};

export const computeEmi = (terms: EmiTerms): EmiBreakdown => {
  const months = Math.max(1, Math.round(terms.tenureMonths));
  const gstRate = terms.gstRate ?? 0;
  const listPrice = round2(terms.items.reduce((sum, item) => sum + item.amount, 0));
  const noCostBase = round2(terms.items.reduce((sum, item) => sum + (item.noCost ? item.amount : 0), 0));
  const discount = Math.min(noCostBase, Math.max(0, terms.discount ?? noCostDiscount(noCostBase, months, terms.annualRate)));
  const principal = round2(listPrice - discount);
  const emi = round2(principal * factor(months, terms.annualRate / 1200));
  const schedule = buildSchedule(principal, terms.annualRate, months, gstRate, emi);
  const interest = round2(schedule.reduce((sum, row) => sum + row.interest, 0));
  const gst = round2(schedule.reduce((sum, row) => sum + row.gst, 0));
  const processingFee = round2(terms.processingFee ?? 0);
  const feeGst = round2((processingFee * gstRate) / 100);
  const totalPaid = round2(principal + interest + gst + processingFee + feeGst);
  return {
    listPrice,
    noCostBase,
    discount,
    principal,
    emi,
    interest,
    gst,
    processingFee,
    feeGst,
    totalPaid,
    extraCost: round2(totalPaid - listPrice),
    netInterest: round2(interest - discount),
    schedule,
  };
};

/** Finds the yearly rate (2 decimals) that produces a target value, for a value that grows with the rate. */
const solve = (target: number, valueAt: (rate: number) => number) => {
  if (!(target > 0)) return 0;
  let low = 0;
  let high = 60;
  if (valueAt(high) < target) return high;
  for (let step = 0; step < 60; step += 1) {
    const mid = (low + high) / 2;
    if (valueAt(mid) < target) low = mid;
    else high = mid;
  }
  return Math.round(((low + high) / 2) * 100) / 100;
};

/** Rate from the "No Cost EMI discount" shown on an order. */
export const rateFromDiscount = (discount: number, noCostBase: number, months: number) =>
  noCostBase > 0 ? solve(discount, (rate) => (noCostBase * interestShare(months, rate)) / (1 + interestShare(months, rate))) : 0;

/** Rate from the monthly EMI shown on an order (for EMIs with interest). */
export const rateFromEmi = (emi: number, principal: number, months: number) =>
  principal > 0 && emi * months > principal ? solve(emi, (rate) => principal * factor(months, rate / 1200)) : 0;

const onDay = (year: number, month: number, day: number) => {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, lastDay), 12);
};

/**
 * When the first EMI is billed: on the first statement after the purchase when the card's statement day is known,
 * otherwise a month after the purchase.
 */
export const firstInstallmentDate = (purchasedAt: number, statementDay?: number) => {
  const purchase = new Date(purchasedAt);
  if (!statementDay) return onDay(purchase.getFullYear(), purchase.getMonth() + 1, purchase.getDate()).getTime();
  const thisMonth = onDay(purchase.getFullYear(), purchase.getMonth(), statementDay);
  return (thisMonth.getDate() > purchase.getDate() ? thisMonth : onDay(purchase.getFullYear(), purchase.getMonth() + 1, statementDay)).getTime();
};

/** Billing date of the k-th EMI (1-based), keeping the billing day steady through short months. */
export const installmentDate = (firstDate: number, billingDay: number, index: number) => {
  const first = new Date(firstDate);
  return onDay(first.getFullYear(), first.getMonth() + index - 1, billingDay).getTime();
};
