import { db, type CardEmi, type Transaction } from "../db/db";
import { assertCardCanSpend } from "./transactionService";
import { buildSchedule, computeEmi, type EmiBreakdown, firstInstallmentDate, installmentDate, round2, type EmiItem } from "../utils/emi";
import { formatINR } from "../components/ui/format";

const money = (value: number) => formatINR(value);

export interface EmiInstallment {
  index: number;
  date: number;
  principal: number;
  interest: number;
  gst: number;
  total: number;
  balance: number;
  billed: boolean;
}

/** The plan's month-by-month schedule with billing dates. A preclosed plan bills all remaining principal on the day it was closed. */
export const emiSchedule = (emi: CardEmi, now = Date.now()): EmiInstallment[] => {
  const rows = buildSchedule(emi.principal, emi.annualRate, emi.tenureMonths, emi.gstRate, emi.emi).map((row) => {
    const date = installmentDate(emi.firstInstallmentAt, emi.billingDay, row.index);
    return { ...row, date, billed: date <= now };
  });
  if (emi.status !== "PRECLOSED" || emi.closedAt === undefined) return rows;
  const kept = rows.filter((row) => row.date <= emi.closedAt!);
  const rest = rows.filter((row) => row.date > emi.closedAt!);
  if (!rest.length) return kept;
  const principal = round2(rest.reduce((sum, row) => sum + row.principal, 0));
  return [...kept, { index: kept.length + 1, date: emi.closedAt, principal, interest: 0, gst: 0, total: principal, balance: 0, billed: true }];
};

/** The breakdown shown when the EMI was added, rebuilt from its saved terms. */
export const emiBreakdown = (emi: CardEmi): EmiBreakdown =>
  computeEmi({ items: emi.items, tenureMonths: emi.tenureMonths, annualRate: emi.annualRate, discount: emi.discount, processingFee: emi.processingFee, gstRate: emi.gstRate });

/**
 * Card transactions as the statement sees them: an EMI purchase isn't billed in one go, its principal
 * arrives month by month on each EMI date. Use this for bills and monthly spending, not for the limit
 * (the whole principal stays blocked until billed).
 */
export const statementFlows = (transactions: Transaction[], emis: CardEmi[], now = Date.now()): Transaction[] => {
  const plans = new Map(emis.map((emi) => [emi.id, emi]));
  const flows = transactions.filter((t) => t.createdAt <= now && !(t.emiPart === "PRINCIPAL" && t.emiId && plans.has(t.emiId)));
  for (const emi of emis) {
    for (const row of emiSchedule(emi, now)) {
      if (row.date > now) continue;
      flows.push({ id: `${emi.id}:${row.index}`, type: "CREDIT_SPEND", amount: row.principal, creditCardId: emi.creditCardId, emiId: emi.id, createdAt: row.date });
    }
  }
  return flows;
};

export const getCardEmis = () => db.cardEmis.toArray();

export interface NewEmiPurchase {
  creditCardId: string;
  title: string;
  kind: CardEmi["kind"];
  items: EmiItem[];
  purchasedAt: number;
  tenureMonths: number;
  annualRate: number;
  discount?: number;
  processingFee: number;
  gstRate: number;
}

/** Records a purchase converted to EMI: blocks the converted amount on the card and books any processing fee. */
export const createEmiPurchase = async (data: NewEmiPurchase) => {
  const title = data.title.trim();
  const items = data.items.filter((item) => item.amount > 0).map((item) => ({ ...item, name: item.name.trim() || title, amount: round2(item.amount) }));
  if (!title) throw new Error("Say what you bought.");
  if (!items.length) throw new Error("Enter the price.");
  if (items.some((item) => !Number.isFinite(item.amount))) throw new Error("Check the amounts.");
  if (!Number.isInteger(data.tenureMonths) || data.tenureMonths < 2 || data.tenureMonths > 60) throw new Error("Choose a tenure between 2 and 60 months.");
  if (!Number.isFinite(data.annualRate) || data.annualRate < 0 || data.annualRate > 60) throw new Error("Interest rate should be between 0% and 60%.");
  if (data.kind === "NO_COST" && data.annualRate === 0 && (data.discount ?? 0) > 0) throw new Error("Enter the bank's rate so the discount can be checked.");
  if (!(data.processingFee >= 0)) throw new Error("Processing fee can't be negative.");
  if (data.purchasedAt > Date.now() + 60_000) throw new Error("The purchase date can't be in the future.");

  const terms = { items: items.map((item) => ({ ...item, noCost: data.kind === "NO_COST" && item.noCost })), tenureMonths: data.tenureMonths, annualRate: data.annualRate, discount: data.discount, processingFee: data.processingFee, gstRate: data.gstRate };
  const breakdown = computeEmi(terms);
  if (!(breakdown.principal > 0)) throw new Error("The amount to convert must be above zero.");

  const id = crypto.randomUUID();
  await db.transaction("rw", [db.cardEmis, db.transactions, db.creditCards, db.creditLimitGroups], async () => {
    const card = await db.creditCards.get(data.creditCardId);
    if (!card) throw new Error("That credit card no longer exists.");
    const transactions = await db.transactions.toArray();
    const feeTotal = round2(breakdown.processingFee + breakdown.feeGst);
    await assertCardCanSpend(card.id, round2(breakdown.principal + feeTotal), transactions);

    const firstInstallmentAt = firstInstallmentDate(data.purchasedAt, card.statementDay);
    await db.cardEmis.add({
      id,
      creditCardId: card.id,
      title,
      kind: data.kind,
      items: terms.items,
      purchasedAt: data.purchasedAt,
      listPrice: breakdown.listPrice,
      discount: breakdown.discount,
      principal: breakdown.principal,
      annualRate: data.annualRate,
      tenureMonths: data.tenureMonths,
      emi: breakdown.emi,
      processingFee: breakdown.processingFee,
      gstRate: data.gstRate,
      firstInstallmentAt,
      billingDay: card.statementDay ?? new Date(firstInstallmentAt).getDate(),
      chargedCount: 0,
      status: "ACTIVE",
      createdAt: Date.now(),
    });
    await db.transactions.add({ id: crypto.randomUUID(), type: "CREDIT_SPEND", amount: breakdown.principal, category: title, creditCardId: card.id, emiId: id, emiPart: "PRINCIPAL", createdAt: data.purchasedAt });
    if (feeTotal > 0) {
      await db.transactions.add({ id: crypto.randomUUID(), type: "CREDIT_SPEND", amount: feeTotal, category: `EMI processing fee · ${title}`, creditCardId: card.id, emiId: id, emiPart: "FEE", createdAt: data.purchasedAt });
    }
  });
  await processEmiCharges();
  return id;
};

/**
 * Books each EMI's interest (+ GST) on its billing date, catching up on any missed while the app was closed.
 * Safe to run any number of times.
 */
export const processEmiCharges = async (now = Date.now()) => {
  await db.transaction("rw", [db.cardEmis, db.transactions], async () => {
    const active = await db.cardEmis.where("status").equals("ACTIVE").toArray();
    for (const emi of active) {
      const schedule = emiSchedule(emi, now);
      const due = schedule.filter((row) => row.billed);
      for (const row of due.slice(emi.chargedCount)) {
        const charge = round2(row.interest + row.gst);
        if (charge < 0.005) continue;
        await db.transactions.add({
          id: crypto.randomUUID(),
          type: "CREDIT_SPEND",
          amount: charge,
          category: `EMI ${row.index}/${emi.tenureMonths} interest${row.gst ? " + GST" : ""} · ${emi.title}`,
          creditCardId: emi.creditCardId,
          emiId: emi.id,
          emiPart: "INTEREST",
          createdAt: row.date,
        });
      }
      const chargedCount = Math.max(emi.chargedCount, due.length);
      if (chargedCount !== emi.chargedCount || chargedCount >= emi.tenureMonths) {
        await db.cardEmis.update(emi.id, { chargedCount, ...(chargedCount >= emi.tenureMonths ? { status: "COMPLETED" as const } : {}) });
      }
    }
  });
};

/** Closes the EMI early: the remaining principal goes on the next bill, with an optional foreclosure charge (+ GST). */
export const precloseEmi = async (id: string, foreclosureFee = 0) => {
  if (!(foreclosureFee >= 0)) throw new Error("Foreclosure charge can't be negative.");
  await db.transaction("rw", [db.cardEmis, db.transactions], async () => {
    const emi = await db.cardEmis.get(id);
    if (!emi) throw new Error("That EMI no longer exists.");
    if (emi.status !== "ACTIVE") throw new Error(`${emi.title} is already ${emi.status === "COMPLETED" ? "fully paid" : "closed"}.`);
    const now = Date.now();
    await db.cardEmis.update(id, { status: "PRECLOSED", closedAt: now });
    const fee = round2(foreclosureFee + (foreclosureFee * emi.gstRate) / 100);
    if (fee > 0) {
      await db.transactions.add({ id: crypto.randomUUID(), type: "CREDIT_SPEND", amount: fee, category: `EMI foreclosure charge · ${emi.title}`, creditCardId: emi.creditCardId, emiId: id, emiPart: "FEE", createdAt: now });
    }
  });
};

/** Removes an EMI entered by mistake, with everything it put on the card. */
export const deleteEmi = async (id: string) => {
  await db.transaction("rw", [db.cardEmis, db.transactions, db.creditCards], async () => {
    const emi = await db.cardEmis.get(id);
    if (!emi) return;
    const all = await db.transactions.toArray();
    const rest = all.filter((t) => t.emiId !== id);
    const used = rest.reduce((sum, t) => (t.creditCardId !== emi.creditCardId ? sum : t.type === "CREDIT_SPEND" ? sum + t.amount : t.type === "CREDIT_REPAY" ? sum - t.amount : sum), 0);
    if (used < -0.005) {
      const name = (await db.creditCards.get(emi.creditCardId))?.name ?? "the card";
      throw new Error(`${money(-used)} of this EMI has already been repaid on ${name}. Delete those repayments first, or preclose the EMI instead.`);
    }
    await db.transactions.where("id").anyOf(all.filter((t) => t.emiId === id).map((t) => t.id)).delete();
    await db.cardEmis.delete(id);
  });
};
