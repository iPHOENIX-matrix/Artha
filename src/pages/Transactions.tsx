import { useEffect, useMemo, useState, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownLeft, ArrowUpRight, Receipt, Search } from "lucide-react";
import { getTransactionsInRange, managedBy } from "../services/transactionService";
import { getAccounts, getCreditCards } from "../services/accountService";
import TransactionItem from "../components/transactions/TransactionItem";
import { useFinanceStore } from "../store/useFinanceStore";
import type { BankAccount, CreditCard, Transaction } from "../db/db";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import { Card, EmptyState, Item, PageHeader, Segmented, Stagger, ease } from "../components/ui/primitives";
import { formatCompactINR, formatINR } from "../components/ui/format";

type Period = "DAY" | "WEEK" | "MONTH" | "YEAR";
type Filter = "ALL" | "OUT" | "IN" | "MOVE";

const OUT_TYPES = new Set(["EXPENSE", "CREDIT_SPEND", "LOAN_PAYMENT"]);
const IN_TYPES = new Set(["INCOME", "LOAN_DISBURSEMENT"]);
/** Booking an FD or getting it paid out just moves your own money; it isn't spending or income. */
const isFd = (t: Transaction) => managedBy(t) === "fd";
const isOut = (t: Transaction) => OUT_TYPES.has(t.type) && !isFd(t);
const isIn = (t: Transaction) => IN_TYPES.has(t.type) && !isFd(t);
const dayKey = () => new Date().toDateString();

const rangeFor = (period: Period) => {
  const now = new Date();
  let start: Date;
  let end: Date;
  if (period === "DAY") {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  } else if (period === "WEEK") {
    const mondayOffset = (now.getDay() + 6) % 7;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  } else if (period === "YEAR") {
    start = new Date(now.getFullYear(), 0, 1);
    end = new Date(now.getFullYear() + 1, 0, 1);
  } else {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  }
  return { start, end };
};

/** Splits the period into chart buckets and labels them. */
const bucketsFor = (period: Period, start: Date, end: Date) => {
  if (period === "DAY") return Array.from({ length: 6 }, (_, i) => ({ label: `${i * 4}h`, from: start.getTime() + i * 4 * 36e5, to: start.getTime() + (i + 1) * 4 * 36e5 }));
  if (period === "WEEK")
    return Array.from({ length: 7 }, (_, i) => {
      const from = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { label: "MTWTFSS"[i], from: from.getTime(), to: new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1).getTime() };
    });
  if (period === "YEAR")
    return Array.from({ length: 12 }, (_, i) => ({
      label: "JFMAMJJASOND"[i],
      from: new Date(start.getFullYear(), i, 1).getTime(),
      to: new Date(start.getFullYear(), i + 1, 1).getTime(),
    }));
  const days = Math.round((end.getTime() - start.getTime()) / 864e5);
  return Array.from({ length: days }, (_, i) => {
    const from = new Date(start.getFullYear(), start.getMonth(), i + 1);
    return { label: (i + 1) % 5 === 0 || i === 0 ? String(i + 1) : "", from: from.getTime(), to: new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1).getTime() };
  });
};

const dayLabel = (timestamp: number) => {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
};

export default function Transactions() {
  const [data, setData] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState<Period>(() => {
    const stored = localStorage.getItem("artha.transactionPeriod");
    return stored === "DAY" || stored === "WEEK" || stored === "YEAR" ? stored : "MONTH";
  });
  const refreshKey = useFinanceStore((s) => s.refreshKey);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  // Re-evaluate "today"/"this month" if the app stays open past midnight or is reopened on a later day.
  const [day, setDay] = useState(dayKey);
  useEffect(() => {
    const check = () => setDay(dayKey());
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { start, end } = useMemo(() => rangeFor(period), [period, day]);

  useEffect(() => {
    void getTransactionsInRange(start.getTime(), end.getTime() - 1).then(setData);
    void getAccounts(true).then(setAccounts);
    void getCreditCards(true).then(setCards);
  }, [refreshKey, start, end]);

  const spend = data.reduce((total, t) => (isOut(t) ? total + t.amount : total), 0);
  const income = data.reduce((total, t) => (isIn(t) ? total + t.amount : total), 0);

  const buckets = useMemo(() => {
    const ranges = bucketsFor(period, start, end);
    return ranges.map((range) => ({
      ...range,
      value: data.reduce((sum, t) => (isOut(t) && t.createdAt >= range.from && t.createdAt < range.to ? sum + t.amount : sum), 0),
    }));
  }, [data, period, start, end]);
  const maxBucket = Math.max(1, ...buckets.map((bucket) => bucket.value));
  const nowTs = Date.now();

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return data.filter((t) => {
      if (filter === "OUT" && !isOut(t)) return false;
      if (filter === "IN" && !isIn(t)) return false;
      if (filter === "MOVE" && (isOut(t) || isIn(t))) return false;
      if (!needle) return true;
      const haystack = [t.category, t.type.replace(/_/g, " "), accounts.find((a) => a.id === t.bankAccountId)?.name, cards.find((c) => c.id === t.creditCardId)?.name].join(" ").toLowerCase();
      return haystack.includes(needle);
    });
  }, [data, filter, query, accounts, cards]);

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of visible) {
      const key = new Date(t.createdAt).toDateString();
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return [...map.entries()];
  }, [visible]);

  const selectPeriod = (value: Period) => {
    setPeriod(value);
    localStorage.setItem("artha.transactionPeriod", value);
  };

  const periodLabel = { DAY: "today", WEEK: "this week", MONTH: start.toLocaleDateString("en-IN", { month: "long" }), YEAR: String(start.getFullYear()) }[period];

  return (
    <Stagger className="space-y-5">
      <PageHeader eyebrow="Activity" title="Transactions" />

      <Item>
        <Segmented
          value={period}
          onChange={selectPeriod}
          options={[
            { value: "DAY", label: "Day" },
            { value: "WEEK", label: "Week" },
            { value: "MONTH", label: "Month" },
            { value: "YEAR", label: "Year" },
          ]}
        />
      </Item>

      <Card glow="rose" className="space-y-5">
        <div>
          <p className="text-sm text-zinc-400">Spent {periodLabel}</p>
          <p className="mt-1 text-[34px] font-semibold leading-none tracking-[-0.03em] text-white">
            <AnimatedNumber value={spend} format={fmt} />
          </p>
        </div>

        <div className="flex h-24 items-end gap-[3px]">
          {buckets.map((bucket, index) => {
            const isCurrent = nowTs >= bucket.from && nowTs < bucket.to;
            return (
              <div key={`${period}-${index}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(bucket.value ? 6 : 3, (bucket.value / maxBucket) * 100)}%` }}
                  transition={{ duration: 0.8, ease, delay: index * 0.02 }}
                  title={`${formatINR(bucket.value)}`}
                  className={`w-full max-w-[22px] rounded-full ${
                    bucket.value
                      ? isCurrent
                        ? "bg-gradient-to-t from-rose-500 to-orange-300 shadow-[0_0_14px_rgba(251,113,133,0.6)]"
                        : "bg-gradient-to-t from-violet-600/80 to-indigo-300/80"
                      : "bg-white/[0.07]"
                  }`}
                />
                <span className={`h-3 text-[9px] font-medium ${isCurrent ? "text-rose-300" : "text-zinc-600"}`}>{bucket.label}</span>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300">
              <ArrowDownLeft size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] text-zinc-500">Money in</p>
              <p className="num truncate text-sm font-semibold text-emerald-300">{formatCompactINR(income)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-500/15 text-rose-300">
              <ArrowUpRight size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] text-zinc-500">Money out</p>
              <p className="num truncate text-sm font-semibold text-rose-300">{formatCompactINR(spend)}</p>
            </div>
          </div>
        </div>
      </Card>

      <Item className="space-y-3">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search category, bank or card" className="field pl-11" />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ["ALL", "All"],
              ["OUT", "Spends"],
              ["IN", "Income"],
              ["MOVE", "Transfers & repays"],
            ] as const
          ).map(([value, label]) => (
            <motion.button
              key={value}
              whileTap={{ scale: 0.94 }}
              onClick={() => setFilter(value)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                filter === value ? "border-violet-400/50 bg-violet-500/20 text-white" : "border-white/[0.07] bg-white/[0.03] text-zinc-400"
              }`}
            >
              {label}
            </motion.button>
          ))}
          <span className="ml-auto shrink-0 self-center pl-2 text-xs text-zinc-600">{visible.length} records</span>
        </div>
      </Item>

      <AnimatePresence mode="popLayout">
        {groups.map(([key, items]) => (
          <motion.section key={`${period}-${key}`} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease }}>
            <div className="mb-1.5 flex items-center justify-between px-2">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-zinc-500">{dayLabel(items[0].createdAt)}</p>
              <p className="num text-xs text-zinc-600">
                {formatINR(items.reduce((sum, t) => (isOut(t) ? sum + t.amount : sum), 0), 0)} out
              </p>
            </div>
            <div className="glass p-1.5">
              <Stagger>
                {items.map((t) => (
                  <TransactionItem key={t.id} t={t} accounts={accounts} cards={cards} />
                ))}
              </Stagger>
            </div>
          </motion.section>
        ))}
      </AnimatePresence>

      {visible.length === 0 && (
        <EmptyState
          icon={<Receipt size={26} />}
          title={data.length ? "No matches" : "Nothing here yet"}
          description={data.length ? "Try a different filter or search." : `No transactions ${period === "MONTH" ? "this month" : period === "YEAR" ? "this year" : periodLabel}.`}
        />
      )}
    </Stagger>
  );
}
