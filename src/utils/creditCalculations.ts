import type { Transaction, CreditCard, CreditLimitGroup } from "../db/db";

/* ======================
   💳 PER CARD LOGIC
====================== */

export const calculateCreditUsed = (
  transactions: Transaction[],
  creditCardId: string
) => {
  return Math.max(0, transactions.reduce((used, t) => {
    if (t.creditCardId !== creditCardId) return used;

    if (t.type === "CREDIT_SPEND") return used + t.amount;
    if (t.type === "CREDIT_REPAY") return used - t.amount;

    return used;
  }, 0));
};

export const calculateAvailableLimit = (
  totalLimit: number,
  used: number
) => {
  return totalLimit - used;
};

export const calculateRecommendedLimit = (
  totalLimit: number
) => {
  return totalLimit * 0.3;
};

/* ======================
   🔥 GLOBAL CREDIT LOGIC
====================== */

export const calculateTotalCreditUsed = (
  transactions: Transaction[]
) => {
  const cardIds = new Set(transactions.flatMap((transaction) => transaction.creditCardId ? [transaction.creditCardId] : []));
  return [...cardIds].reduce((total, cardId) => total + calculateCreditUsed(transactions, cardId), 0);
};

export const calculateTotalCreditLimit = (
  cards: CreditCard[],
  groups: CreditLimitGroup[] = [],
) => {
  const groupsById = new Map(groups.map((group) => [group.id, group]));
  const countedGroups = new Set<string>();
  return cards.reduce((sum, card) => {
    if (!card.limitGroupId) return sum + card.totalLimit;
    const group = groupsById.get(card.limitGroupId);
    if (!group) return sum + card.totalLimit;
    if (countedGroups.has(group.id)) return sum;
    countedGroups.add(group.id);
    return sum + group.totalLimit;
  }, 0);
};

export const calculateCreditUtilization = (
  used: number,
  totalLimit: number
) => {
  if (!totalLimit) return 0;

  return (used / totalLimit) * 100;
};

/** Remaining spendable limit on a card, honouring a shared pool if the card is in one. */
export const calculateCardHeadroom = (
  transactions: Transaction[],
  card: CreditCard,
  cards: CreditCard[],
  groups: CreditLimitGroup[] = [],
) => {
  const own = card.totalLimit - calculateCreditUsed(transactions, card.id);
  const group = card.limitGroupId ? groups.find((g) => g.id === card.limitGroupId) : undefined;
  if (!group) return own;
  const poolUsed = cards
    .filter((c) => c.limitGroupId === group.id)
    .reduce((sum, c) => sum + calculateCreditUsed(transactions, c.id), 0);
  return Math.min(own, group.totalLimit - poolUsed);
};

/** Card dues split into all cards (what you owe) and active cards only (what counts toward utilization). */
export const calculateCardDues = (transactions: Transaction[], cards: CreditCard[]) => {
  let total = 0;
  let active = 0;
  for (const card of cards) {
    const used = calculateCreditUsed(transactions, card.id);
    total += used;
    if (card.status !== "CLOSED") active += used;
  }
  return { total, active };
};

/** Local midnight on the 1st of the current month. */
export const startOfMonth = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), 1).getTime();

/** Card spending (not repayments) since a point in time — used for the monthly spend plan. */
export const calculateCreditSpendSince = (transactions: Transaction[], since: number) =>
  transactions.reduce((sum, t) => (t.type === "CREDIT_SPEND" && t.createdAt >= since ? sum + t.amount : sum), 0);
