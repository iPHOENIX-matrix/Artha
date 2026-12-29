import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { WalletCards, Repeat, BadgeCheck, Landmark, Bell, HandCoins, Lock, Settings as SettingsIcon, ChevronRight, ArrowUpRight, Sparkles, AlertTriangle } from "lucide-react";
import { getTransactions } from "../services/transactionService";
import { getCreditLimitGroups, getAccounts, getCreditCards, getMonthlyCreditSpendLimit } from "../services/accountService";
import { getFDs } from "../services/fdService";
import { getSubscriptions } from "../services/subscriptionService";
import { getLoans } from "../services/loanService";
import { calculateBalance, calculateTotalBalance } from "../utils/calculations";
import { calculateCardDues, calculateMonthPlanUsage, calculateTotalCreditLimit, calculateCreditUtilization, startOfMonth } from "../utils/creditCalculations";
import { useFinanceStore } from "../store/useFinanceStore";
import TransferModal from "../components/accounts/TransferModal";
import SpendModal from "../components/dashboard/SpendModal";
import TransactionItem from "../components/transactions/TransactionItem";
import { hasFailedRenewal, isPaused } from "../utils/subscriptionEngine";
import { getCardEmis, statementFlows } from "../services/emiService";
import { useLockStore } from "../security/useLockStore";
import type { BankAccount, CreditCard, Transaction } from "../db/db";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import TiltCard from "../components/ui/TiltCard";
import { Card, IconButton, Item, Ring, SectionTitle, Stagger, rise } from "../components/ui/primitives";
import { formatCompactINR, formatINR, greeting } from "../components/ui/format";

export default function Dashboard() {
  const [assets, setAssets] = useState(0);
  const [bankTotal, setBankTotal] = useState(0);
  const [creditUsed, setCreditUsed] = useState(0);
  const [activeCreditUsed, setActiveCreditUsed] = useState(0);
  const [planUsage, setPlanUsage] = useState({ spent: 0, repaid: 0, open: 0 });
  const [failedSubs, setFailedSubs] = useState<string[]>([]);
  const [creditLimit, setCreditLimit] = useState(0);
  const [plannedLimit, setPlannedLimit] = useState(0);
  const [counts, setCounts] = useState({ fds: 0, subs: 0, loans: 0 });
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);

  const [showTransfer, setShowTransfer] = useState(false);
  const [showSpend, setShowSpend] = useState(false);
  const [showCreditRepay, setShowCreditRepay] = useState(false);

  const refreshKey = useFinanceStore((s) => s.refreshKey);
  const setPage = useFinanceStore((s) => s.setPage);
  const lockApp = useLockStore((s) => s.lock);

  useEffect(() => {
    const load = async () => {
      const [allTransactions, allAccounts, allCards, limitGroups, fds, monthlyLimit, subs, loans] = await Promise.all([
        getTransactions(),
        getAccounts(true),
        getCreditCards(true),
        getCreditLimitGroups(),
        getFDs(),
        getMonthlyCreditSpendLimit(),
        getSubscriptions(),
        getLoans(),
      ]);

      const dues = calculateCardDues(allTransactions, allCards);
      setAssets(calculateTotalBalance(allTransactions, allAccounts, fds));
      setBankTotal(allAccounts.reduce((sum, account) => sum + calculateBalance(allTransactions, account.id), 0));
      // You still owe dues on a closed card, but utilization only compares active cards with active limits.
      setCreditUsed(dues.total);
      setActiveCreditUsed(dues.active);
      // EMI purchases count month by month (each EMI as it is billed), not as one big spend.
      setPlanUsage(calculateMonthPlanUsage(statementFlows(allTransactions, await getCardEmis()), startOfMonth()));
      setFailedSubs(subs.filter(hasFailedRenewal).map((sub) => sub.name));
      setCreditLimit(calculateTotalCreditLimit(allCards.filter((card) => card.status !== "CLOSED"), limitGroups));
      setPlannedLimit(monthlyLimit);
      setCounts({
        fds: fds.filter((fd) => fd.status === "ACTIVE").length,
        subs: subs.filter((sub) => !isPaused(sub)).length,
        loans: loans.filter((loan) => loan.status === "ACTIVE").length,
      });
      setTransactions(allTransactions);
      setAccounts(allAccounts);
      setCards(allCards);
    };
    void load();
  }, [refreshKey]);

  const totalUtilization = calculateCreditUtilization(activeCreditUsed, creditLimit);
  // What is still unpaid from this month's card spending; repaid spending shows as a green tail.
  const plannedUtilization = calculateCreditUtilization(planUsage.open, plannedLimit);
  const plannedRepaid = calculateCreditUtilization(planUsage.repaid, plannedLimit);
  const overPlan = plannedLimit > 0 && planUsage.spent > plannedLimit;
  const fdValue = assets - bankTotal;
  // Net worth = total bank balance + FD value. Dues are shown alongside, not subtracted.
  const netWorth = assets;
  const recent = useMemo(() => [...transactions].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5), [transactions]);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  const actions = [
    { label: "Spend", icon: WalletCards, onClick: () => setShowSpend(true), gradient: "from-rose-500 to-orange-400", glow: "shadow-rose-500/40" },
    { label: "Transfer", icon: Repeat, onClick: () => setShowTransfer(true), gradient: "from-sky-500 to-indigo-500", glow: "shadow-sky-500/40" },
    { label: "Repay", icon: BadgeCheck, onClick: () => setShowCreditRepay(true), gradient: "from-emerald-400 to-teal-500", glow: "shadow-emerald-500/40" },
  ];

  const explore = [
    { label: "Fixed deposits", sub: counts.fds ? `${counts.fds} active` : "Grow savings", icon: Landmark, page: "fds" as const, tint: "from-violet-500/30 to-indigo-500/5 text-violet-200" },
    { label: "Subscriptions", sub: counts.subs ? `${counts.subs} active` : "Track renewals", icon: Bell, page: "subs" as const, tint: "from-pink-500/30 to-fuchsia-500/5 text-pink-200" },
    { label: "Loans", sub: counts.loans ? `${counts.loans} active` : "Track EMIs", icon: HandCoins, page: "loans" as const, tint: "from-emerald-500/30 to-teal-500/5 text-emerald-200" },
  ];

  return (
    <Stagger className="space-y-6">
      {/* Greeting */}
      <motion.header variants={rise} className="flex items-center justify-between pt-2">
        <div>
          <p className="eyebrow">{today}</p>
          <h1 className="mt-1.5 text-[26px] font-semibold tracking-[-0.02em] text-white">
            {greeting()}, <span className="font-display text-[30px] font-normal italic text-gradient-accent">Raj</span>
          </h1>
        </div>
        <div className="flex gap-2">
          <IconButton label="Lock Artha" onClick={lockApp}>
            <Lock size={17} />
          </IconButton>
          <IconButton label="Settings" onClick={() => setPage("settings")}>
            <SettingsIcon size={18} />
          </IconButton>
        </div>
      </motion.header>

      {/* Net worth hero */}
      <TiltCard className="rounded-[2rem] shadow-glow">
        <div className="absolute inset-0 bg-[linear-gradient(135deg,#6d4aff_0%,#4f46e5_38%,#1e3a8a_75%,#0c4a6e_100%)]" />
        <div className="absolute -right-20 -top-24 h-64 w-64 rounded-full bg-fuchsia-400/40 blur-3xl" />
        <div className="absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-sky-400/30 blur-3xl" />
        <div className="noise absolute inset-0 opacity-[0.12] mix-blend-overlay" />
        <div className="absolute inset-0 rounded-[2rem] ring-1 ring-inset ring-white/20" />

        <div className="relative p-6">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-medium text-white/80">
              <Sparkles size={14} /> Net worth
            </p>
            <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur">Bank + FDs</span>
          </div>
          <p className="mt-4 text-[42px] font-semibold leading-none tracking-[-0.03em] text-white drop-shadow-[0_2px_20px_rgba(0,0,0,0.25)]">
            <AnimatedNumber value={netWorth} format={fmt} />
          </p>
          <div className="mt-7 grid grid-cols-3 gap-2">
            {[
              { label: "In banks", value: bankTotal },
              { label: "In FDs", value: fdValue },
              { label: "Card dues", value: creditUsed },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl bg-black/15 px-3 py-2.5 ring-1 ring-inset ring-white/10 backdrop-blur-sm">
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/60">{item.label}</p>
                <p className="num mt-0.5 truncate text-sm font-semibold text-white">{formatCompactINR(item.value)}</p>
              </div>
            ))}
          </div>
        </div>
      </TiltCard>

      {failedSubs.length > 0 && (
        <Item>
          <button onClick={() => setPage("subs")} className="flex w-full items-center gap-3 rounded-2xl border border-rose-400/20 bg-rose-500/[0.08] p-3.5 text-left text-sm text-rose-200">
            <AlertTriangle size={16} className="shrink-0" />
            <span className="flex-1">
              {failedSubs.join(", ")} {failedSubs.length === 1 ? "renewal" : "renewals"} couldn't be charged
            </span>
            <ChevronRight size={16} />
          </button>
        </Item>
      )}

      {/* Quick actions */}
      <Item className="grid grid-cols-3 gap-3">
        {actions.map(({ label, icon: Icon, onClick, gradient, glow }) => (
          <motion.button
            key={label}
            onClick={onClick}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.93 }}
            className="glass group flex flex-col items-center gap-2.5 rounded-3xl py-4"
          >
            <span className={`grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br ${gradient} text-white shadow-lg ${glow} transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[-6deg]`}>
              <Icon size={20} />
            </span>
            <span className="text-[13px] font-medium text-zinc-200">{label}</span>
          </motion.button>
        ))}
      </Item>

      {/* Credit health */}
      <SectionTitle action={<button onClick={() => setPage("credit")} className="flex items-center gap-0.5 text-xs font-medium text-violet-300">Cards <ChevronRight size={14} /></button>}>
        Credit health
      </SectionTitle>
      <Card glow={totalUtilization > 30 ? "rose" : "emerald"} className="!p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-zinc-400">Outstanding</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight">
              <AnimatedNumber value={creditUsed} format={fmt} />
            </p>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${totalUtilization > 30 ? "bg-rose-500/15 text-rose-300" : "bg-emerald-500/15 text-emerald-300"}`}>
            {totalUtilization > 30 ? "Above 30% guide" : "Healthy"}
          </span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          {[
            {
              label: "of plan this month",
              sub: !plannedLimit ? "No plan set" : planUsage.repaid > 0 ? `${formatCompactINR(planUsage.open)} unpaid / ${formatCompactINR(plannedLimit)}` : `${formatCompactINR(planUsage.spent)} / ${formatCompactINR(plannedLimit)}`,
              note: plannedLimit && planUsage.repaid > 0 ? `${formatCompactINR(planUsage.repaid)} repaid` : "",
              value: plannedUtilization,
              trail: plannedRepaid,
              tone: overPlan ? ("rose" as const) : ("amber" as const),
            },
            { label: "of total limit", sub: formatCompactINR(creditLimit), note: "", value: totalUtilization, trail: 0, tone: totalUtilization > 30 ? ("rose" as const) : ("emerald" as const) },
          ].map((ring) => (
            <div key={ring.label} className="flex flex-col items-center gap-2 rounded-2xl border border-white/[0.06] bg-black/20 px-2 py-4">
              <Ring value={ring.value} trail={ring.trail} size={76} stroke={7} tone={ring.tone}>
                <span className="num text-[15px] font-semibold">{Math.round(ring.value)}%</span>
              </Ring>
              <div className="text-center">
                <p className="text-xs text-zinc-400">{ring.label}</p>
                <p className="num mt-0.5 text-xs font-medium text-zinc-500">{ring.sub}</p>
                {ring.note && <p className="num mt-0.5 text-[11px] font-medium text-emerald-300/90">{ring.note}</p>}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Explore */}
      <SectionTitle>Your money</SectionTitle>
      <Item className="grid grid-cols-3 gap-3">
        {explore.map(({ label, sub, icon: Icon, page, tint }) => (
          <motion.button
            key={label}
            onClick={() => setPage(page)}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.95 }}
            className="glass hairline-top flex flex-col items-start gap-3 rounded-3xl p-4 text-left"
          >
            <span className={`grid h-10 w-10 place-items-center rounded-2xl border border-white/10 bg-gradient-to-b ${tint}`}>
              <Icon size={18} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium text-white">{label}</span>
              <span className="mt-0.5 block truncate text-[11px] text-zinc-500">{sub}</span>
            </span>
          </motion.button>
        ))}
      </Item>

      {/* Recent activity */}
      <SectionTitle action={<button onClick={() => setPage("transactions")} className="flex items-center gap-0.5 text-xs font-medium text-violet-300">See all <ChevronRight size={14} /></button>}>
        Recent activity
      </SectionTitle>
      <Card className="!p-2">
        {recent.length ? (
          <Stagger>
            {recent.map((t) => (
              <TransactionItem key={t.id} t={t} accounts={accounts} cards={cards} showDate />
            ))}
          </Stagger>
        ) : (
          <div className="flex items-center gap-3 p-4 text-sm text-zinc-500">
            <ArrowUpRight size={16} /> Your latest transactions will appear here.
          </div>
        )}
      </Card>

      {showSpend && <SpendModal onClose={() => setShowSpend(false)} />}
      {showCreditRepay && <SpendModal initialMode="CREDIT_REPAY" modeLocked onClose={() => setShowCreditRepay(false)} />}
      {showTransfer && <TransferModal onClose={() => setShowTransfer(false)} />}
    </Stagger>
  );
}
