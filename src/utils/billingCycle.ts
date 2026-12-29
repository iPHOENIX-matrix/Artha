import type { CardEmi, Transaction } from "../db/db";
import { emiSchedule, statementFlows } from "../services/emiService";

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
  /** Everything owed, including EMI principal not yet billed (what uses up the limit). */
  outstanding: number;
  /** EMI principal still to come on future statements. */
  emiLocked: number;
  /** What the next statement looks like so far: anything unpaid + new spends + the EMIs it will bill. */
  status: BillStatus;
}

/**
 * Works out the current bill for one card from its transactions.
 * The statement covers everything up to the end of the statement day; repayments after that pay it down first.
 */
export const cardCycle = (transactions: Transaction[], cardId: string, statementDay?: number, dueDay?: number, now = Date.now(), emis: CardEmi[] = []): CardCycle => {
  // The limit sees every EMI rupee at once; statements only see each month's EMI.
  const realOutstanding = Math.max(0, round2(transactions.reduce((sum, t) => (t.creditCardId !== cardId ? sum : t.type === "CREDIT_SPEND" ? sum + t.amount : t.type === "CREDIT_REPAY" ? sum - t.amount : sum), 0)));
  const flows = statementFlows(transactions, emis.filter((emi) => emi.creditCardId === cardId), now).filter((t) => t.createdAt <= now);
  let outstanding = 0;
  let atStatement = 0;
  let repaidSince = 0;
  const last = isValidCycleDay(statementDay) ? lastStatementDate(statementDay, now) : undefined;
  const cutoff = last ? last.getTime() + DAY : Infinity; // end of the statement day

  for (const transaction of flows) {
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


  return { lastStatement: last, nextStatement: next, billed, billRemaining, unbilled, outstanding: realOutstanding, emiLocked: Math.max(0, round2(realOutstanding - outstanding)), status };
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** "5th", "22nd", "31st". */
export const ordinal = (day: number) => {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th";
  return `${day}${suffix}`;
};

export interface EmiBillLine {
  emiId: string;
  title: string;
  index: number;
  of: number;
  principal: number;
  /** Interest + GST billed with this EMI. */
  charges: number;
  total: number;
}

/** EMIs that will be billed after `from` up to `until` (not yet on any statement). */
const upcomingEmis = (emis: CardEmi[], cardId: string, from: number, until: number): EmiBillLine[] =>
  emis
    .filter((emi) => emi.creditCardId === cardId && emi.status === "ACTIVE")
    .flatMap((emi) =>
      emiSchedule(emi, from)
        .filter((row) => row.date > from && row.date < until)
        .map((row) => ({ emiId: emi.id, title: emi.title, index: row.index, of: emi.tenureMonths, principal: row.principal, charges: round2(row.interest + row.gst), total: row.total })),
    );

export interface Statement {
  date: Date;
  due?: Date;
  /** What was owed after the previous statement (negative = credit). */
  opening: number;
  /** Repayments received during this cycle. */
  payments: number;
  /** Regular card spends this cycle. */
  spends: number;
  /** EMIs billed on this statement. */
  emis: EmiBillLine[];
  /** Processing / foreclosure charges. */
  fees: number;
  /** Closing balance: what this statement asks you to pay. */
  total: number;
  /** Paid towards it since (capped at total). */
  paid: number;
  remaining: number;
  status: "none" | "paid" | "partial" | "unpaid" | "overdue";
}

export interface NextBill {
  date: Date;
  due?: Date;
  carried: number;
  spends: number;
  /** Paid beyond the last bill: comes off the next one. */
  credit: number;
  emis: EmiBillLine[];
  estimate: number;
}

const flowSign = (t: Transaction) => (t.type === "CREDIT_SPEND" ? 1 : t.type === "CREDIT_REPAY" ? -1 : 0);

/**
 * The card's statements, laid out like the bank's: opening balance − payments + spends + EMIs (+ interest & GST) = amount due.
 * Also the next bill so far and how each past bill was paid. Needs the statement day.
 */
export const cardStatements = (transactions: Transaction[], emis: CardEmi[], cardId: string, statementDay?: number, dueDay?: number, now = Date.now(), count = 6) => {
  if (!isValidCycleDay(statementDay)) return null;
  const cardEmis = emis.filter((emi) => emi.creditCardId === cardId);
  const plans = new Map(cardEmis.map((emi) => [emi.id, emi]));
  const flows = statementFlows(transactions, cardEmis, now).filter((t) => t.creditCardId === cardId && t.createdAt <= now && flowSign(t) !== 0);
  const last = lastStatementDate(statementDay, now);
  const dates = Array.from({ length: count + 1 }, (_, back) => onDay(last.getFullYear(), last.getMonth() - back, statementDay)).reverse();
  const cutoffOf = (date: Date) => date.getTime() + DAY;
  const balanceBefore = (time: number) => round2(flows.reduce((sum, t) => (t.createdAt < time ? sum + flowSign(t) * t.amount : sum), 0));
  const firstActivity = flows.reduce((min, t) => Math.min(min, t.createdAt), Infinity);

  const statements: Statement[] = [];
  for (let k = 1; k < dates.length; k += 1) {
    const from = cutoffOf(dates[k - 1]);
    const to = cutoffOf(dates[k]);
    if (to <= firstActivity) continue;
    const inCycle = flows.filter((t) => t.createdAt >= from && t.createdAt < to);
    const emiLines = new Map<string, EmiBillLine>();
    let spends = 0;
    let fees = 0;
    let payments = 0;
    for (const t of inCycle) {
      if (t.type === "CREDIT_REPAY") payments += t.amount;
      else if (t.emiId && plans.has(t.emiId) && (t.emiPart === undefined || t.emiPart === "INTEREST")) {
        // Synthetic principal rows carry no emiPart; interest rows do. Group both under the EMI they belong to.
        const plan = plans.get(t.emiId)!;
        const row = emiSchedule(plan, now).find((r) => Math.abs(r.date - t.createdAt) < DAY);
        const index = row?.index ?? 0;
        const key = `${t.emiId}:${index}`;
        const line = emiLines.get(key) ?? { emiId: t.emiId, title: plan.title, index, of: plan.tenureMonths, principal: 0, charges: 0, total: 0 };
        if (t.emiPart === "INTEREST") line.charges = round2(line.charges + t.amount);
        else line.principal = round2(line.principal + t.amount);
        line.total = round2(line.principal + line.charges);
        emiLines.set(key, line);
      } else if (t.emiId) fees += t.amount;
      else spends += t.amount;
    }
    const opening = balanceBefore(from);
    const total = Math.max(0, balanceBefore(to));
    const nextCutoff = k + 1 < dates.length ? cutoffOf(dates[k + 1]) : Infinity;
    const repaidAfter = flows.filter((t) => t.type === "CREDIT_REPAY" && t.createdAt >= to && t.createdAt < nextCutoff).reduce((sum, t) => sum + t.amount, 0);
    const paid = round2(Math.min(total, repaidAfter));
    const remaining = round2(total - paid);
    const due = isValidCycleDay(dueDay) ? dueDateFor(dates[k], statementDay, dueDay) : undefined;
    const status: Statement["status"] = total < 0.005 ? "none" : remaining < 0.005 ? "paid" : due && daysUntil(due, now) < 0 ? "overdue" : paid > 0 ? "partial" : "unpaid";
    statements.push({ date: dates[k], due, opening, payments: round2(payments), spends: round2(spends), emis: [...emiLines.values()], fees: round2(fees), total, paid, remaining, status });
  }

  const current = statements[statements.length - 1];
  const next = onDay(last.getFullYear(), last.getMonth() + 1, statementDay);
  const sinceCutoff = flows.filter((t) => t.createdAt >= cutoffOf(last));
  const spendsSince = round2(sinceCutoff.filter((t) => t.type === "CREDIT_SPEND").reduce((sum, t) => sum + t.amount, 0));
  const repaidSince = round2(sinceCutoff.filter((t) => t.type === "CREDIT_REPAY").reduce((sum, t) => sum + t.amount, 0));
  const lastTotal = current?.total ?? Math.max(0, balanceBefore(cutoffOf(last)));
  const upcoming = upcomingEmis(cardEmis, cardId, now, cutoffOf(next));
  const carried = Math.max(0, round2(lastTotal - repaidSince));
  const credit = Math.max(0, round2(repaidSince - lastTotal));
  const nextBill: NextBill = {
    date: next,
    due: isValidCycleDay(dueDay) ? dueDateFor(next, statementDay, dueDay) : undefined,
    carried,
    spends: spendsSince,
    credit,
    emis: upcoming,
    estimate: Math.max(0, round2(carried + spendsSince - credit + upcoming.reduce((sum, row) => sum + row.total, 0))),
  };
  return { statements: statements.reverse(), next: nextBill };
};

export interface EmiStatusRow {
  index: number;
  date: number;
  total: number;
  /** paid: its bill has been paid · due: on a bill not yet paid · upcoming: not billed yet */
  state: "paid" | "due" | "upcoming";
}

export interface EmiStatus {
  paidCount: number;
  of: number;
  /** What you still have to pay for this EMI (unpaid EMIs, with interest and GST). */
  leftToPay: number;
  next?: EmiStatusRow;
  rows: EmiStatusRow[];
  /** Preclosed: the last row is everything that was left, billed in one go. */
  closedEarly: boolean;
}

/**
 * Simple EMI tracking: an EMI counts as paid once the bill it was on is paid.
 * Without a statement day, billed EMIs count as paid when the card has nothing left to pay.
 */
export const emiStatus = (emi: CardEmi, transactions: Transaction[], allEmis: CardEmi[], statementDay?: number, dueDay?: number, now = Date.now()): EmiStatus => {
  const schedule = emiSchedule(emi, now);
  const months = Math.ceil((now - emi.purchasedAt) / (30 * DAY)) + 2;
  const cycle = cardStatements(transactions, allEmis, emi.creditCardId, statementDay, dueDay, now, Math.min(60, Math.max(2, months)));
  const statements = cycle?.statements.slice().sort((a, b) => a.date.getTime() - b.date.getTime());
  let unpaidBilled = 0;
  if (!statements) {
    const flows = statementFlows(transactions, allEmis.filter((plan) => plan.creditCardId === emi.creditCardId), now);
    const balance = flows.reduce((sum, t) => (t.creditCardId !== emi.creditCardId ? sum : t.type === "CREDIT_SPEND" ? sum + t.amount : t.type === "CREDIT_REPAY" ? sum - t.amount : sum), 0);
    unpaidBilled = balance > 0.005 ? 1 : 0;
  }
  const billedCount = schedule.filter((row) => row.billed).length;
  const rows: EmiStatusRow[] = schedule.map((row, position) => {
    if (!row.billed) return { index: row.index, date: row.date, total: row.total, state: "upcoming" };
    if (statements) {
      // The first statement whose cycle closes after this EMI was billed carries it; none yet means it's on the coming bill.
      const statement = statements.find((s) => s.date.getTime() + DAY > row.date);
      // Billed after the last statement (e.g. a preclosure): it shows up on the next bill.
      if (!statement) return { index: row.index, date: cycle!.next.date.getTime(), total: row.total, state: "upcoming" };
      // An unpaid bill carries into the next one, so clearing any later bill also clears this EMI.
      const cleared = statements.some((s) => s.date.getTime() >= statement.date.getTime() && (s.status === "paid" || s.status === "none"));
      return { index: row.index, date: row.date, total: row.total, state: cleared ? "paid" : "due" };
    }
    return { index: row.index, date: row.date, total: row.total, state: position >= billedCount - unpaidBilled ? "due" : "paid" };
  });
  return {
    paidCount: rows.filter((row) => row.state === "paid").length,
    of: rows.length,
    leftToPay: round2(rows.filter((row) => row.state !== "paid").reduce((sum, row) => sum + row.total, 0)),
    next: rows.find((row) => row.state === "upcoming"),
    rows,
    closedEarly: emi.status === "PRECLOSED",
  };
};
