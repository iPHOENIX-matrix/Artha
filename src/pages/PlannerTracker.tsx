import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownCircle, ArrowUpCircle, ListChecks, Trash2 } from "lucide-react";
import { getPlans, getPlanTransactions, deletePlanTransaction, type Plan, type PlanTransaction } from "../services/planService";
import { getAccounts } from "../services/accountService";
import type { BankAccount } from "../db/db";
import Sheet from "../components/ui/Sheet";
import { Button, DeleteButton, EmptyState, Notice, PageHeader, Stagger, ease } from "../components/ui/primitives";
import { useFinanceStore } from "../store/useFinanceStore";
import { formatDate, formatINR, formatTime } from "../components/ui/format";

export default function PlannerTracker() {
  const [txns, setTxns] = useState<PlanTransaction[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const refreshKey = useFinanceStore((s) => s.refreshKey);

  const load = async () => {
    const plansData = await getPlans();
    setPlans(plansData);
    const all = (await Promise.all(plansData.map((p) => getPlanTransactions(p.id)))).flat();
    setTxns(all.sort((a, b) => b.createdAt - a.createdAt));
    setAccounts(await getAccounts(true));
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await deletePlanTransaction(deleteId);
      setDeleteId(null);
      setDeleteError("");
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete this entry.");
    }
    void load();
  };

  const target = txns.find((t) => t.id === deleteId);

  return (
    <Stagger className="space-y-5">
      <PageHeader back="planner" eyebrow="Goals" title="Tracker" subtitle="Every amount set aside or released" />

      <div className="relative space-y-3 pl-6">
        {txns.length > 0 && <div className="absolute bottom-4 left-[11px] top-4 w-px bg-gradient-to-b from-violet-500/50 via-white/10 to-transparent" />}
        <AnimatePresence initial={false}>
          {txns.map((t, index) => {
            const bank = accounts.find((a) => a.id === t.bankAccountId);
            const plan = plans.find((p) => p.id === t.planId);
            const isSave = t.type === "SAVE";
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0, transition: { delay: index * 0.04, duration: 0.45, ease } }}
                exit={{ opacity: 0, x: 40, transition: { duration: 0.25 } }}
                className="relative"
              >
                <span className={`absolute -left-6 top-5 grid h-[22px] w-[22px] place-items-center rounded-full ring-4 ring-ink-950 ${isSave ? "bg-emerald-500" : "bg-rose-500"}`}>
                  {isSave ? <ArrowUpCircle size={13} /> : <ArrowDownCircle size={13} />}
                </span>
                <div className="glass flex items-center gap-3 rounded-2xl p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{plan?.title || "Goal"}</p>
                    <p className="mt-0.5 truncate text-xs text-zinc-500">
                      {isSave ? "From" : "Back to"} {bank?.name ?? "account"} · {formatDate(t.createdAt, { day: "numeric", month: "short" })}, {formatTime(t.createdAt)}
                    </p>
                  </div>
                  <p className={`num text-[15px] font-semibold ${isSave ? "text-emerald-300" : "text-rose-300"}`}>
                    {isSave ? "+" : "−"}
                    {formatINR(t.amount)}
                  </p>
                  <DeleteButton size="sm" label="Delete entry" onClick={() => setDeleteId(t.id)} />
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {txns.length === 0 && <EmptyState icon={<ListChecks size={26} />} title="Nothing tracked yet" description="Amounts you add to or withdraw from goals appear here as a timeline." />}

      <Sheet
        open={!!deleteId}
        onClose={() => { setDeleteId(null); setDeleteError(""); }}
        title="Delete this entry?"
        subtitle="The goal's saved amount will be adjusted. This can't be undone."
        icon={<Trash2 size={20} />}
        tone="rose"
        size="sm"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => { setDeleteId(null); setDeleteError(""); }}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleDelete()}>
              Delete
            </Button>
          </div>
        }
      >
        {target && (
          <p className={`num text-center text-3xl font-semibold ${target.type === "SAVE" ? "text-emerald-300" : "text-rose-300"}`}>
            {target.type === "SAVE" ? "+" : "−"}
            {formatINR(target.amount)}
          </p>
        )}
        {deleteError && <Notice>{deleteError}</Notice>}
      </Sheet>
    </Stagger>
  );
}
