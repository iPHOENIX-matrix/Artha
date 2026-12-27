import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { PieChart, ArrowDownCircle, ArrowUpCircle, Plus, History, ListChecks, Landmark, Target, MoreHorizontal, CalendarClock, Trophy, PauseCircle, PlayCircle, XCircle } from "lucide-react";
import { getPlans, createPlan, addToPlan, withdrawFromPlan, updatePlanStatus, getEarmarkInfo, type Plan } from "../services/planService";
import { getAccounts } from "../services/accountService";
import { useFinanceStore } from "../store/useFinanceStore";
import type { BankAccount } from "../db/db";
import Sheet from "../components/ui/Sheet";
import DateField, { daysFromToday, monthsFromToday } from "../components/ui/DateField";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import { AmountInput, Badge, Button, Card, EmptyState, Field, IconButton, Input, Item, Notice, PageHeader, Progress, Ring, Segmented, Select, Stagger } from "../components/ui/primitives";
import { formatCompactINR, formatINR, parseDateInput, toDateInput } from "../components/ui/format";

const statusTone = { ACTIVE: "violet", COMPLETED: "emerald", POSTPONED: "amber", CANCELLED: "zinc" } as const;

export default function FinancePlanner() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const refresh = useFinanceStore((s) => s.refresh);
  const setPage = useFinanceStore((s) => s.setPage);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [targetMonth, setTargetMonth] = useState("");
  const [createError, setCreateError] = useState("");

  const [showActionModal, setShowActionModal] = useState(false);
  const [actionType, setActionType] = useState<"SAVE" | "WITHDRAW">("SAVE");
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [amount, setAmount] = useState("");
  const [selectedBank, setSelectedBank] = useState("");
  const [actionError, setActionError] = useState("");
  const [earmark, setEarmark] = useState<{ free: number; inThisPlan: number } | null>(null);
  const [lifecyclePlanId, setLifecyclePlanId] = useState<string | null>(null);
  const [postponedDate, setPostponedDate] = useState("");
  const [pendingStatus, setPendingStatus] = useState<"COMPLETED" | "CANCELLED" | null>(null);
  const [filter, setFilter] = useState<"OPEN" | "DONE">("OPEN");

  const load = async () => {
    setPlans(await getPlans());
    setAccounts(await getAccounts());
  };

  const refreshKey = useFinanceStore((s) => s.refreshKey);
  useEffect(() => {
    void load();
  }, [refreshKey]);

  const handleCreate = async () => {
    setCreateError("");
    if (!title.trim() || !(Number(target) > 0)) {
      setCreateError("Give the goal a name and a target amount above zero.");
      return;
    }
    const targetDate = targetMonth ? parseDateInput(targetMonth) : undefined;
    try {
      await createPlan({ title: title.trim(), targetAmount: Number(target), targetDate });
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Could not create this goal.");
      return;
    }
    setShowCreate(false);
    setTitle("");
    setTarget("");
    setTargetMonth("");
    void load();
  };

  useEffect(() => {
    setActionError("");
    if (!selectedBank || !selectedPlan) {
      setEarmark(null);
      return;
    }
    void getEarmarkInfo(selectedBank, selectedPlan.id).then(setEarmark);
  }, [selectedBank, selectedPlan, showActionModal]);

  const handleAction = async () => {
    if (!amount || !selectedBank || !selectedPlan) return;
    setActionError("");
    try {
      if (actionType === "SAVE") {
        await addToPlan({ planId: selectedPlan.id, amount: Number(amount), bankAccountId: selectedBank });
      } else {
        await withdrawFromPlan({ planId: selectedPlan.id, amount: Number(amount), bankAccountId: selectedBank });
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update this goal.");
      return;
    }
    setShowActionModal(false);
    setAmount("");
    setSelectedBank("");
    void load();
    refresh();
  };

  const changePlanStatus = async (status: "COMPLETED" | "CANCELLED" | "POSTPONED") => {
    if (!lifecyclePlanId) return;
    const targetDate = status === "POSTPONED" && postponedDate ? parseDateInput(postponedDate) : undefined;
    if (status === "POSTPONED" && targetDate === undefined) return;
    await updatePlanStatus(lifecyclePlanId, status, targetDate);
    setLifecyclePlanId(null);
    setPostponedDate("");
    setPendingStatus(null);
    await load();
    refresh();
  };

  const openPlans = plans.filter((p) => (p.status ?? "ACTIVE") === "ACTIVE" || p.status === "POSTPONED");
  const donePlans = plans.filter((p) => p.status === "COMPLETED" || p.status === "CANCELLED");
  const shown = filter === "OPEN" ? openPlans : donePlans;
  const totalSaved = openPlans.reduce((sum, p) => sum + p.savedAmount, 0);
  const totalTarget = openPlans.reduce((sum, p) => sum + p.targetAmount, 0);
  const overall = totalTarget ? (totalSaved / totalTarget) * 100 : 0;
  const lifecyclePlan = plans.find((p) => p.id === lifecyclePlanId);

  const navTiles = [
    { label: "History", icon: History, page: "plannerDetails" as const },
    { label: "Tracker", icon: ListChecks, page: "plannerTracker" as const },
    { label: "Insights", icon: PieChart, page: "plannerAnalytics" as const },
    { label: "FDs", icon: Landmark, page: "fds" as const },
  ];

  return (
    <Stagger className="space-y-5">
      <PageHeader
        eyebrow="Finance planner"
        title="Goals"
        action={
          <Button size="sm" icon={<Plus size={15} />} onClick={() => setShowCreate(true)}>
            New goal
          </Button>
        }
      />

      <Card glow="violet" className="flex items-center gap-5 !p-6">
        <Ring value={overall} size={96} stroke={9} tone="violet">
          <div className="text-center">
            <p className="num text-lg font-semibold">{Math.round(overall)}%</p>
            <p className="text-[9px] uppercase tracking-wider text-zinc-500">funded</p>
          </div>
        </Ring>
        <div className="min-w-0">
          <p className="text-sm text-zinc-400">Set aside for goals</p>
          <p className="mt-1 text-[28px] font-semibold leading-tight tracking-tight text-gradient">
            <AnimatedNumber value={totalSaved} format={fmt} />
          </p>
          <p className="num mt-0.5 text-xs text-zinc-500">of {formatINR(totalTarget, 0)} across {openPlans.length} {openPlans.length === 1 ? "goal" : "goals"}</p>
        </div>
      </Card>

      <Item className="grid grid-cols-4 gap-2">
        {navTiles.map(({ label, icon: Icon, page }) => (
          <motion.button
            key={label}
            whileTap={{ scale: 0.92 }}
            whileHover={{ y: -2 }}
            onClick={() => setPage(page)}
            className="glass flex flex-col items-center gap-1.5 rounded-2xl py-3 text-xs font-medium text-zinc-300"
          >
            <Icon size={18} className="text-violet-300" />
            {label}
          </motion.button>
        ))}
      </Item>

      <Item>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: "OPEN", label: `In progress · ${openPlans.length}` },
            { value: "DONE", label: `Finished · ${donePlans.length}` },
          ]}
        />
      </Item>

      {shown.map((p) => {
        const progress = p.targetAmount ? (p.savedAmount / p.targetAmount) * 100 : 0;
        const status = p.status ?? "ACTIVE";
        const remaining = Math.max(0, p.targetAmount - p.savedAmount);
        const monthsLeft = p.targetDate ? Math.max(1, Math.ceil((p.targetDate - Date.now()) / (30.44 * 864e5))) : null;
        const perMonth = monthsLeft && remaining > 0 ? remaining / monthsLeft : null;
        const formattedDate = p.targetDate ? new Date(p.targetDate).toLocaleString("en-IN", { month: "short", year: "numeric" }) : null;

        return (
          <Card key={p.id} className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-gradient-to-br from-violet-500/30 to-indigo-500/10 text-violet-200">
                {progress >= 100 ? <Trophy size={19} /> : <Target size={19} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-semibold">{p.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {status !== "ACTIVE" && <Badge tone={statusTone[status]}>{status.toLowerCase()}</Badge>}
                  {formattedDate && (
                    <span className="flex items-center gap-1 text-xs text-zinc-500">
                      <CalendarClock size={12} /> by {formattedDate}
                    </span>
                  )}
                </div>
              </div>
              {(status === "ACTIVE" || status === "POSTPONED") && (
                <IconButton
                  label="Manage goal"
                  className="h-9 w-9 rounded-xl"
                  onClick={() => {
                    setLifecyclePlanId(p.id);
                    setPostponedDate("");
                  }}
                >
                  <MoreHorizontal size={16} />
                </IconButton>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-end justify-between">
                <p className="num text-2xl font-semibold tracking-tight">{formatINR(p.savedAmount, 0)}</p>
                <p className="num text-sm text-zinc-500">of {formatCompactINR(p.targetAmount)}</p>
              </div>
              <Progress value={progress} tone={progress >= 100 ? "emerald" : "violet"} height="h-2.5" />
              <div className="mt-2 flex justify-between text-xs">
                <span className={progress >= 100 ? "text-emerald-300" : "text-violet-300"}>{progress.toFixed(1)}% there</span>
                {perMonth && status === "ACTIVE" && <span className="num text-zinc-500">{formatCompactINR(perMonth)}/mo to hit target</span>}
              </div>
            </div>

            {status === "ACTIVE" && (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="success"
                  size="md"
                  icon={<ArrowUpCircle size={16} />}
                  onClick={() => {
                    setSelectedPlan(p);
                    setActionType("SAVE");
                    setShowActionModal(true);
                  }}
                >
                  Add
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  icon={<ArrowDownCircle size={16} />}
                  onClick={() => {
                    setSelectedPlan(p);
                    setActionType("WITHDRAW");
                    setShowActionModal(true);
                  }}
                >
                  Withdraw
                </Button>
              </div>
            )}
          </Card>
        );
      })}

      {shown.length === 0 && (
        <EmptyState
          icon={<Target size={26} />}
          title={filter === "OPEN" ? "No goals in progress" : "No finished goals yet"}
          description={filter === "OPEN" ? "Set aside money for a trip, a gadget or an emergency fund. Artha earmarks it inside your bank balance." : "Completed and cancelled goals will appear here."}
          action={
            filter === "OPEN" ? (
              <Button icon={<Plus size={16} />} onClick={() => setShowCreate(true)}>
                New goal
              </Button>
            ) : undefined
          }
        />
      )}

      <Sheet
        open={showActionModal && !!selectedPlan}
        onClose={() => setShowActionModal(false)}
        title={actionType === "SAVE" ? "Add to goal" : "Withdraw from goal"}
        subtitle={selectedPlan?.title}
        icon={actionType === "SAVE" ? <ArrowUpCircle size={20} /> : <ArrowDownCircle size={20} />}
        tone={actionType === "SAVE" ? "emerald" : "rose"}
        footer={
          <Button block size="lg" variant={actionType === "SAVE" ? "success" : "primary"} disabled={!(Number(amount) > 0) || !selectedBank} onClick={() => void handleAction()}>
            {actionType === "SAVE" ? "Set aside" : "Withdraw"}
          </Button>
        }
      >
        <AmountInput value={amount} onChange={setAmount} tone={actionType === "SAVE" ? "emerald" : "rose"} />
        <Field label={actionType === "SAVE" ? "Earmark from" : "Release back to"}>
          <Select value={selectedBank} onChange={(e) => setSelectedBank(e.target.value)}>
            <option value="">Choose bank</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        {earmark && (
          <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-black/20 px-4 py-3 text-xs">
            <span className="text-zinc-400">{actionType === "SAVE" ? "Free to set aside" : "Saved from this account"}</span>
            <button
              type="button"
              className="num font-semibold text-white"
              onClick={() => {
                const max = actionType === "SAVE" ? earmark.free : Math.min(earmark.inThisPlan, selectedPlan?.savedAmount ?? 0);
                if (max > 0) setAmount(String(Math.floor(max * 100) / 100));
              }}
            >
              {formatINR(Math.max(0, actionType === "SAVE" ? earmark.free : Math.min(earmark.inThisPlan, selectedPlan?.savedAmount ?? 0)))}
            </button>
          </div>
        )}
        {actionError && <Notice>{actionError}</Notice>}
        <p className="px-1 text-xs text-zinc-500">Goal money stays in your bank account — Artha just earmarks it so you can see what's free to spend.</p>
      </Sheet>

      <Sheet
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="New goal"
        subtitle="What are you saving for?"
        icon={<Target size={20} />}
        footer={
          <Button block size="lg" onClick={() => void handleCreate()}>
            Create goal
          </Button>
        }
      >
        <Field label="Goal name">
          <Input placeholder="Japan trip, new laptop…" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Target amount">
          <Input prefix="₹" type="number" inputMode="decimal" placeholder="250000" value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <DateField label="Target month (optional)" mode="month" value={targetMonth} onChange={setTargetMonth} min={toDateInput(Date.now()).slice(0, 7)} placeholder="No deadline" optional />
        {createError && <Notice tone="rose">{createError}</Notice>}
      </Sheet>

      <Sheet
        open={!!lifecyclePlanId && !pendingStatus}
        onClose={() => setLifecyclePlanId(null)}
        title={lifecyclePlan?.title ?? "Goal"}
        subtitle="Changing the status keeps the goal and its history in Insights."
        icon={<MoreHorizontal size={20} />}
        size="sm"
      >
        <div className="space-y-2">
          <DateField label="Postpone to a new date" value={postponedDate} onChange={setPostponedDate} min={daysFromToday(1)} presets={[{ label: "In 3 months", value: monthsFromToday(3) }, { label: "In 6 months", value: monthsFromToday(6) }, { label: "In a year", value: monthsFromToday(12) }]} />
          <Button block variant="warning" disabled={!postponedDate} icon={<PauseCircle size={16} />} onClick={() => void changePlanStatus("POSTPONED")}>
            Postpone goal
          </Button>
        </div>
        <div className="grid gap-2 pt-1">
          {lifecyclePlan?.status === "POSTPONED" && (
            <Button
              variant="secondary"
              icon={<PlayCircle size={16} />}
              onClick={() =>
                void updatePlanStatus(lifecyclePlanId!, "ACTIVE").then(async () => {
                  setLifecyclePlanId(null);
                  await load();
                  refresh();
                })
              }
            >
              Resume goal
            </Button>
          )}
          <Button variant="success" icon={<Trophy size={16} />} onClick={() => setPendingStatus("COMPLETED")}>
            Mark completed
          </Button>
          <Button variant="ghost" className="text-rose-300" icon={<XCircle size={16} />} onClick={() => setPendingStatus("CANCELLED")}>
            Cancel goal
          </Button>
        </div>
      </Sheet>

      <Sheet
        open={!!lifecyclePlanId && !!pendingStatus}
        onClose={() => setPendingStatus(null)}
        title={pendingStatus === "COMPLETED" ? "Mark as completed?" : "Cancel this goal?"}
        subtitle="Its saved amount and history are kept. It will no longer count as an active allocation in Insights."
        icon={pendingStatus === "COMPLETED" ? <Trophy size={20} /> : <XCircle size={20} />}
        tone={pendingStatus === "COMPLETED" ? "emerald" : "rose"}
        size="sm"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={() => setPendingStatus(null)}>
              Go back
            </Button>
            <Button variant={pendingStatus === "COMPLETED" ? "success" : "danger"} onClick={() => pendingStatus && void changePlanStatus(pendingStatus)}>
              Confirm
            </Button>
          </div>
        }
      />
    </Stagger>
  );
}
