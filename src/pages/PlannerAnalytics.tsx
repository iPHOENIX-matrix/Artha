import { useEffect, useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { PieChart as PieIcon } from "lucide-react";
import { getAccounts } from "../services/accountService";
import { getTransactions } from "../services/transactionService";
import { getPlans, getPlanTransactions } from "../services/planService";
import { calculateBalance } from "../utils/calculations";
import { useFinanceStore } from "../store/useFinanceStore";
import Monogram from "../components/ui/Monogram";
import { Card, EmptyState, PageHeader, Stagger } from "../components/ui/primitives";
import { formatINR } from "../components/ui/format";

const COLORS = ["#a78bfa", "#818cf8", "#38bdf8", "#f472b6", "#fbbf24", "#fb7185", "#2dd4bf"];
const FREE_COLOR = "#34d399";

type Slice = { name: string; value: number };
type BankSummary = { id: string; bankName: string; total: number; free: number; pieData: Slice[] };

export default function PlannerAnalytics() {
  const [bankData, setBankData] = useState<BankSummary[]>([]);
  const refreshKey = useFinanceStore((s) => s.refreshKey);

  useEffect(() => {
    const load = async () => {
      const [accounts, txns, plans] = await Promise.all([getAccounts(), getTransactions(), getPlans()]);
      const bankBalance: Record<string, number> = Object.fromEntries(accounts.map((account) => [account.id, calculateBalance(txns, account.id)]));
      const planMap: Record<string, Record<string, number>> = {};

      for (const p of plans.filter((plan) => plan.status === "ACTIVE" || plan.status === "POSTPONED" || !plan.status)) {
        const planTxns = await getPlanTransactions(p.id);
        planTxns.forEach((t) => {
          planMap[t.bankAccountId] ??= {};
          planMap[t.bankAccountId][p.title] = (planMap[t.bankAccountId][p.title] ?? 0) + (t.type === "SAVE" ? t.amount : -t.amount);
        });
      }

      setBankData(
        accounts.map((acc) => {
          const totalBank = bankBalance[acc.id] || 0;
          const goals = planMap[acc.id] || {};
          const totalAllocated = Object.values(goals).reduce((a, b) => a + b, 0);
          const freeCash = totalBank - totalAllocated;
          const pieData = [...Object.entries(goals).map(([name, value]) => ({ name, value })), { name: "Free Cash", value: freeCash }].filter((d) => d.value > 0);
          return { id: acc.id, bankName: acc.name, total: totalBank, free: freeCash, pieData };
        }),
      );
    };
    void load();
  }, [refreshKey]);

  return (
    <Stagger className="space-y-5">
      <PageHeader back="planner" eyebrow="Goals" title="Insights" subtitle="How each bank balance is split between goals and free cash" />

      {bankData.map((bank) => {
        const colorFor = (name: string, index: number) => (name === "Free Cash" ? FREE_COLOR : COLORS[index % COLORS.length]);
        return (
          <Card key={bank.id} className="space-y-4">
            <div className="flex items-center gap-3">
              <Monogram name={bank.bankName} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{bank.bankName}</p>
                <p className="num text-xs text-zinc-500">{formatINR(bank.total)}</p>
              </div>
            </div>

            <div className="relative h-56 w-full">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={bank.pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={92} innerRadius={68} paddingAngle={3} cornerRadius={8} stroke="none" isAnimationActive animationDuration={1100}>
                    {bank.pieData.map((slice, index) => (
                      <Cell key={slice.name} fill={colorFor(slice.name, index)} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: "rgba(15,15,22,0.95)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, color: "#fff", backdropFilter: "blur(12px)" }}
                    itemStyle={{ color: "#fff" }}
                    formatter={(value) => formatINR(Number(value))}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="text-center">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-zinc-500">Free to spend</p>
                  <p className={`num mt-1 text-xl font-semibold ${bank.free < 0 ? "text-rose-300" : "text-emerald-300"}`}>{formatINR(bank.free, 0)}</p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {bank.pieData.map((item, i) => (
                <div key={item.name} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colorFor(item.name, i), boxShadow: `0 0 10px ${colorFor(item.name, i)}` }} />
                    <span className="text-zinc-300">{item.name}</span>
                  </div>
                  <span className="num text-zinc-400">{formatINR(item.value)}</span>
                </div>
              ))}
              {bank.pieData.length === 0 && <p className="text-center text-sm text-zinc-500">No balance to split yet.</p>}
            </div>
          </Card>
        );
      })}

      {bankData.length === 0 && <EmptyState icon={<PieIcon size={26} />} title="No bank accounts" description="Add a bank account to see how your goals are funded." />}
    </Stagger>
  );
}
