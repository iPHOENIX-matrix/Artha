import type { Transaction } from "../db/db";

const DAY = 86_400_000;

/** The given day of a month, pulled back to the month's last day when it's shorter (31 → 30, 28 or 29). */
const onDay = (year: number, month: number, day: number) => {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, lastDay));
};

const startOfDay = (time: number) => {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

export const isValidCycleDay = (day: unknown): day is number => typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= 31;

/** Most recent statement date on or before today. */
export const lastStatementDate = (statementDay: number, now = Date.now()) => {
  const today = new Date(now);
  const thisMonth = onDay(today.getFullYear(), today.getMonth(), statementDay);
  return thisMonth.getTime() <= startOfDay(now) ? thisMonth : onDay(today.getFullYear(), today.getMonth() - 1, statementDay);
};

/** First statement date after today. */
export const nextStatementDate = (statementDay: number, now = Date.now()) => {
  const last = lastStatementDate(statementDay, now);
  return onDay(last.getFullYear(), last.getMonth() + 1, statementDay);
};

/**
 * Payment due date for a statement. The due day falls in the statement's month
 * when it comes after the statement day (statement 5th → due 25th), otherwise in the next month
 * (statement 20th → due 8th of next month).
 */
export const dueDateFor = (statement: Date, statementDay: number, dueDay: number) =>
  onDay(statement.getFullYear(), statement.getMonth() + (dueDay > statementDay ? 0 : 1), dueDay);

/** Whole days from today to a date (negative when it's past). */
export const daysUntil = (date: Date, now = Date.now()) => Math.round((startOfDay(date.getTime()) - startOfDay(now)) / DAY);

export type BillStatus =
  | { kind: "unset" }
  | { kind: "none"; nextDue?: Date }
  | { kind: "paid"; due: Date; nextDue?: Date }
  | { kind: "due"; due: Date; days: number }
  | { kind: "overdue"; due: Date; days: number };

export interface CardCycle {
  lastStatement?: Date;
  nextStatement?: Date;
  /** Balance on the card when the last statement was generated. */
  billed: number;
  /** What's still unpaid of that statement. */
  billRemaining: number;
  /** Spending since the last statement that will appear on the next one. */
  unbilled: number;
  outstanding: number;
  status: BillStatus;
}

/**
 * Works out the current bill for one card from its transactions.
 * The statement covers everything up to the end of the statement day; repayments after that pay it down first.
 */
export const cardCycle = (transactions: Transaction[], cardId: string, statementDay?: number, dueDay?: number, now = Date.now()): CardCycle => {
  let outstanding = 0;
  let atStatement = 0;
  let repaidSince = 0;
  const last = isValidCycleDay(statementDay) ? lastStatementDate(statementDay, now) : undefined;
  const cutoff = last ? last.getTime() + DAY : Infinity; // end of the statement day

  for (const transaction of transactions) {
    if (transaction.creditCardId !== cardId) continue;
    const sign = transaction.type === "CREDIT_SPEND" ? 1 : transaction.type === "CREDIT_REPAY" ? -1 : 0;
    if (!sign) continue;
    outstanding += sign * transaction.amount;
    if (transaction.createdAt < cutoff) atStatement += sign * transaction.amount;
    else if (sign < 0) repaidSince += transaction.amount;
  }

  outstanding = Math.max(0, round2(outstanding));
  const billed = last ? Math.max(0, round2(atStatement)) : 0;
  const billRemaining = Math.max(0, round2(billed - repaidSince));
  const unbilled = Math.max(0, round2(outstanding - billRemaining));
  const next = last && isValidCycleDay(statementDay) ? nextStatementDate(statementDay, now) : undefined;

  let status: BillStatus = { kind: "unset" };
  if (last && next && isValidCycleDay(statementDay) && isValidCycleDay(dueDay)) {
    const due = dueDateFor(last, statementDay, dueDay);
    const nextDue = dueDateFor(next, statementDay, dueDay);
    const days = daysUntil(due, now);
    if (billed < 0.005) status = { kind: "none", nextDue: unbilled > 0 ? nextDue : undefined };
    else if (billRemaining < 0.005) status = { kind: "paid", due, nextDue: unbilled > 0 ? nextDue : undefined };
    else if (days < 0) status = { kind: "overdue", due, days: -days };
    else status = { kind: "due", due, days };
  }

  return { lastStatement: last, nextStatement: next, billed, billRemaining, unbilled, outstanding, status };
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** "5th", "22nd", "31st". */
export const ordinal = (day: number) => {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th";
  return `${day}${suffix}`;
};
