import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Target, ArrowUpCircle, ArrowDownCircle, History } from "lucide-react";
import { getPlans, getPlanTransactions, type Plan, type PlanTransaction } from "../services/planService";
import { getAccounts } from "../services/accountService";
import type { BankAccount } from "../db/db";
import { useFinanceStore } from "../store/useFinanceStore";
import Monogram from "../components/ui/Monogram";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import { Badge, Card, EmptyState, PageHeader, Progress, Stagger, ease } from "../components/ui/primitives";
import { formatDate, formatINR, formatTime } from "../components/ui/format";

const statusTone = { ACTIVE: "violet", COMPLETED: "emerald", POSTPONED: "amber", CANCELLED: "rose" } as const;

export default function PlannerDetails() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [transactionsMap, setTransactionsMap] = useState<Record<string, PlanTransaction[]>>({});
  const fmt = useCallback((value: number) => formatINR(value, 0), []);
  const refreshKey = useFinanceStore((s) => s.refreshKey);

  useEffect(() => {
    const load = async () => {
      const [plansData, accs] = await Promise.all([getPlans(), getAccounts(true)]);
      setPlans(plansData);
      setAccounts(accs);
      const pairs = await Promise.all(plansData.map(async (p) => [p.id, await getPlanTransactions(p.id)] as const));
      setTransactionsMap(Object.fromEntries(pairs));
    };
    void load();
  }, [refreshKey]);

  const total = plans.reduce((acc, p) => acc + p.savedAmount, 0);
  const bankName = (id: string) => accounts.find((a) => a.id === id)?.name || "Account no longer available";

  return (
    <Stagger className="space-y-5">
      <PageHeader back="planner" eyebrow="Goals" title="Plan history" />

      <Card glow="emerald">
        <p className="text-sm text-zinc-400">Net saved across all goals</p>
        <p className="mt-2 text-[34px] font-semibold leading-none tracking-[-0.03em] text-emerald-300">
          <AnimatedNumber value={total} format={fmt} />
        </p>
      </Card>

      {plans.map((p) => {
        const txns = transactionsMap[p.id] || [];
        const progress = (p.savedAmount / p.targetAmount) * 100 || 0;
        const bankMap: Record<string, number> = {};
        txns.forEach((t) => {
          bankMap[t.bankAccountId] = (bankMap[t.bankAccountId] ?? 0) + (t.type === "SAVE" ? t.amount : -t.amount);
        });
        const isOpen = expanded === p.id;
        const status = p.status || "ACTIVE";

        return (
          <Card key={p.id} className="!p-0">
            <button onClick={() => setExpanded(isOpen ? null : p.id)} className="w-full space-y-3 p-5 text-left">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-white/10 bg-gradient-to-br from-violet-500/30 to-indigo-500/10 text-violet-200">
                  <Target size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.title}</p>
                  <p className="num text-xs text-zinc-500">
                    {formatINR(p.savedAmount, 0)} / {formatINR(p.targetAmount, 0)}
                  </p>
                </div>
                <Badge tone={statusTone[status]}>{status.toLowerCase()}</Badge>
                <motion.span animate={{ rotate: isOpen ? 180 : 0 }} className="text-zinc-500">
                  <ChevronDown size={16} />
                </motion.span>
              </div>
              <Progress value={progress} tone={progress >= 100 ? "emerald" : "violet"} height="h-1.5" />
            </button>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
                  <div className="space-y-4 border-t border-white/[0.06] p-5">
                    {Object.keys(bankMap).length > 0 && (
                      <div>
                        <p className="eyebrow mb-2">By bank</p>
                        <div className="space-y-2">
                          {Object.entries(bankMap).map(([bankId, amt]) => (
                            <div key={bankId} className="flex items-center gap-3 rounded-2xl bg-white/[0.03] p-2.5">
                              <Monogram name={bankName(bankId)} size="sm" />
                              <span className="flex-1 truncate text-sm">{bankName(bankId)}</span>
                              <span className={`num text-sm font-semibold ${amt >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{formatINR(amt)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div>
                      <p className="eyebrow mb-2">Movements</p>
                      <div className="space-y-1">
                        {txns
                          .slice()
                          .sort((a, b) => b.createdAt - a.createdAt)
                          .map((t) => (
                            <div key={t.id} className="flex items-center gap-3 rounded-2xl px-2 py-2.5">
                              <span className={`grid h-9 w-9 place-items-center rounded-xl ${t.type === "SAVE" ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>
                                {t.type === "SAVE" ? <ArrowUpCircle size={16} /> : <ArrowDownCircle size={16} />}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">
                                  {t.type === "SAVE" ? "Saved from" : "Withdrawn to"} {bankName(t.bankAccountId)}
                                </p>
                                <p className="text-xs text-zinc-500">
                                  {formatDate(t.createdAt)} · {formatTime(t.createdAt)}
                                </p>
                              </div>
                              <p className={`num text-sm font-semibold ${t.type === "SAVE" ? "text-emerald-300" : "text-rose-300"}`}>
                                {t.type === "SAVE" ? "+" : "−"}
                                {formatINR(t.amount)}
                              </p>
                            </div>
                          ))}
                        {txns.length === 0 && <p className="py-2 text-center text-xs text-zinc-500">No movements yet.</p>}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        );
      })}

      {plans.length === 0 && <EmptyState icon={<History size={26} />} title="No goals yet" description="Create a goal to see its history here." />}
    </Stagger>
  );
}
