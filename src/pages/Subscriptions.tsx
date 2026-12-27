import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Bell, Plus, Trash2, CreditCard as CardIcon, Landmark, Wallet, RefreshCw, AlertTriangle, RotateCw, SkipForward, Pause, Play } from "lucide-react";
import { hasFailedRenewal, isPaused, runSubscriptionEngine, skipFailedRenewal } from "../utils/subscriptionEngine";
import { getSubscriptions, deleteSubscription } from "../services/subscriptionService";
import { useFinanceStore } from "../store/useFinanceStore";
import AddSubscriptionModal from "../components/subscriptions/AddSubscriptionModal";
import { PauseSheet, ResumeSheet } from "../components/subscriptions/PauseResumeSheets";
import { getAccounts, getCreditCards } from "../services/accountService";
import type { BankAccount, CreditCard, Subscription } from "../db/db";
import Sheet from "../components/ui/Sheet";
import Monogram from "../components/ui/Monogram";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import { Badge, Button, Card, DeleteButton, EditButton, EmptyState, PageHeader, IconChip, SectionTitle, Stagger, Stat } from "../components/ui/primitives";
import { formatCompactINR, formatDate, formatINR } from "../components/ui/format";

const perMonth = (sub: Subscription) => (sub.billingCycle === "YEARLY" ? sub.amount / 12 : sub.billingCycle === "QUARTERLY" ? sub.amount / 3 : sub.amount);

const relativeDays = (timestamp: number) => {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const target = new Date(timestamp);
  target.setHours(0, 0, 0, 0);
  const days = Math.round((target.getTime() - startOfToday.getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days < 0) return `${-days}d ago`;
  return `in ${days}d`;
};

export default function Subscriptions() {
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [expandedName, setExpandedName] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [selectedSub, setSelectedSub] = useState<Subscription | null>(null);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [pausingSub, setPausingSub] = useState<Subscription | null>(null);
  const [resumingSub, setResumingSub] = useState<Subscription | null>(null);

  const refreshKey = useFinanceStore((s) => s.refreshKey);
  const refresh = useFinanceStore((s) => s.refresh);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  useEffect(() => {
    const load = async () => {
      const [subscriptions, bankAccounts, creditCards] = await Promise.all([getSubscriptions(), getAccounts(true), getCreditCards(true)]);
      setSubs(subscriptions.sort((a, b) => a.renewalDate - b.renewalDate));
      setAccounts(bankAccounts);
      setCards(creditCards);
    };
    void load();
  }, [refreshKey]);

  const handleDelete = async () => {
    if (!selectedSub) return;
    await deleteSubscription(selectedSub.id);
    setSelectedSub(null);
    refresh();
  };

  const [busyId, setBusyId] = useState<string | null>(null);
  const retry = async (id: string) => {
    setBusyId(id);
    await runSubscriptionEngine();
    setBusyId(null);
    refresh();
  };
  const skip = async (id: string) => {
    setBusyId(id);
    await skipFailedRenewal(id);
    setBusyId(null);
    refresh();
  };

  // Paused subscriptions cost nothing and renew never, so they're left out of the totals.
  const active = subs.filter((sub) => !isPaused(sub));
  const paused = subs.filter(isPaused);
  const monthly = active.reduce((sum, sub) => sum + perMonth(sub), 0);
  const nextUp = active[0];

  return (
    <Stagger className="space-y-5">
      <PageHeader
        back
        eyebrow="Recurring"
        title="Subscriptions"
        action={
          <Button size="sm" icon={<Plus size={15} />} onClick={() => setShowModal(true)}>
            Add
          </Button>
        }
      />

      {subs.length > 0 && (
        <Card glow="rose" className="!p-6">
          <p className="text-sm text-zinc-400">Monthly cost</p>
          <p className="mt-2 text-[36px] font-semibold leading-none tracking-[-0.03em] text-gradient">
            <AnimatedNumber value={monthly} format={fmt} />
          </p>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
              <Stat label="Yearly" value={formatCompactINR(monthly * 12)} />
            </div>
            <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
              <Stat label="Active" value={active.length} sub={paused.length ? `${paused.length} paused` : undefined} />
            </div>
            <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
              <Stat label="Next" value={nextUp ? relativeDays(nextUp.renewalDate) : "—"} tone="amber" />
            </div>
          </div>
        </Card>
      )}

      {active.length > 0 && <SectionTitle>Upcoming renewals</SectionTitle>}
      {[...active, ...paused].map((s, index) => {
        const isOnHold = isPaused(s);
        const paymentAccount = accounts.find((account) => account.id === s.bankAccountId);
        const paymentCard = cards.find((card) => card.id === s.creditCardId);
        const SourceIcon = !s.autoDebit ? Wallet : s.paymentSource === "CREDIT" ? CardIcon : Landmark;
        const sourceTone = !s.autoDebit ? "zinc" : s.paymentSource === "CREDIT" ? "violet" : "sky";
        const paymentLabel = !s.autoDebit
          ? "Manual payment"
          : s.paymentSource === "BANK"
            ? paymentAccount?.name ?? "Account unavailable"
            : s.paymentSource === "CREDIT"
              ? paymentCard?.name ?? "Card unavailable"
              : "Payment source not set";
        const soon = s.renewalDate - Date.now() < 3 * 864e5;

        return (
          <div key={s.id} className="space-y-3">
          {isOnHold && index === active.length && <SectionTitle>Paused</SectionTitle>}
          <Card className={`!p-4 ${isOnHold ? "border-dashed !bg-white/[0.02]" : ""}`}>
            <div className={`flex items-start gap-3.5 ${isOnHold ? "opacity-60 grayscale-[60%]" : ""}`}>
              {/* Autopay lives on the logo as a corner seal, so the name gets the whole row. */}
              <div className="relative shrink-0">
                <Monogram name={s.name} size="lg" />
                {s.autoDebit && !isOnHold && (
                  <span
                    title="Autopay on"
                    className="absolute -bottom-1 -right-1 grid h-[22px] w-[22px] place-items-center rounded-full bg-gradient-to-br from-emerald-300 to-teal-500 text-ink-950 shadow-[0_0_14px_-2px_rgba(52,211,153,0.8)] ring-[3px] ring-[#121218]"
                  >
                    <RefreshCw size={11} strokeWidth={3} className="animate-[spin_6s_linear_infinite]" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                {/* Up to two lines; tap to show a longer name in full. */}
                <button
                  type="button"
                  title={s.name}
                  aria-expanded={expandedName === s.id}
                  onClick={() => setExpandedName((current) => (current === s.id ? null : s.id))}
                  className={`w-full break-words text-left text-[16px] font-semibold leading-snug ${expandedName === s.id ? "" : "line-clamp-2"}`}
                >
                  {s.name}
                </button>
                <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-zinc-400">
                  <IconChip icon={SourceIcon} tone={sourceTone} />
                  {s.autoDebit && <span className="shrink-0 font-semibold text-emerald-300">Autopay</span>}
                  {s.autoDebit && <span className="shrink-0 text-zinc-600">·</span>}
                  <span className="truncate">{paymentLabel}</span>
                </p>
              </div>
              <div className="shrink-0 pt-0.5 text-right">
                <p className="num text-[17px] font-semibold">{formatINR(s.amount)}</p>
                <p className="text-[11px] text-zinc-500">/{s.billingCycle === "MONTHLY" ? "mo" : s.billingCycle === "QUARTERLY" ? "qtr" : "yr"}</p>
              </div>
            </div>
            {hasFailedRenewal(s) && (
              <div className="mt-3 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-3">
                <p className="flex items-start gap-2 text-xs text-rose-200">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span>
                    Renewal of {formatDate(s.renewalDate, { day: "numeric", month: "short" })} couldn't be charged. {s.failureReason} It will retry automatically.
                  </span>
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <Button size="sm" variant="secondary" icon={<RotateCw size={13} />} loading={busyId === s.id} onClick={() => void retry(s.id)}>
                    Retry now
                  </Button>
                  <Button size="sm" variant="ghost" icon={<SkipForward size={13} />} disabled={busyId === s.id} onClick={() => void skip(s.id)}>
                    Paid elsewhere
                  </Button>
                </div>
              </div>
            )}
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
              {isOnHold ? (
                <div className="flex min-w-0 items-center gap-2">
                  <Badge tone="zinc">
                    <Pause size={10} strokeWidth={3} /> {s.resumeOn ? `Paused till ${formatDate(s.resumeOn, { day: "numeric", month: "short" })}` : "Paused"}
                  </Badge>
                </div>
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  <Badge tone={hasFailedRenewal(s) ? "rose" : soon ? "amber" : "violet"} pulse={soon}>
                    {relativeDays(s.renewalDate)}
                  </Badge>
                  <span className="truncate text-xs text-zinc-500">{formatDate(s.renewalDate)}</span>
                </div>
              )}
              <div className="flex shrink-0 items-center gap-2">
                {isOnHold ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => setResumingSub(s)}
                    className="flex h-9 items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-gradient-to-b from-emerald-400/20 to-emerald-500/10 px-3 text-xs font-semibold text-emerald-200 shadow-[0_0_18px_-8px_rgba(52,211,153,0.9)]"
                  >
                    <Play size={13} strokeWidth={2.5} /> Resume
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.86 }}
                    whileHover={{ scale: 1.06 }}
                    aria-label={`Pause ${s.name}`}
                    title={`Pause ${s.name}`}
                    onClick={() => setPausingSub(s)}
                    className="grid h-9 w-9 place-items-center rounded-xl border border-amber-400/20 bg-amber-500/10 text-amber-200 transition-colors hover:bg-amber-500/20 hover:text-white"
                  >
                    <Pause size={14} strokeWidth={2.4} />
                  </motion.button>
                )}
                <EditButton label={`Edit ${s.name}`} onClick={() => setEditingSub(s)} />
                <DeleteButton label={`Delete ${s.name}`} onClick={() => setSelectedSub(s)} />
              </div>
            </div>
          </Card>
          </div>
        );
      })}

      {subs.length === 0 && (
        <EmptyState
          icon={<Bell size={26} />}
          title="No subscriptions yet"
          description="Track Netflix, gym, cloud storage and more. Auto-debit ones are recorded for you on renewal."
          action={
            <Button icon={<Plus size={16} />} onClick={() => setShowModal(true)}>
              Add subscription
            </Button>
          }
        />
      )}

      {showModal && <AddSubscriptionModal onClose={() => setShowModal(false)} />}
      {editingSub && <AddSubscriptionModal key={editingSub.id} existing={editingSub} onClose={() => setEditingSub(null)} />}
      {pausingSub && (
        <PauseSheet
          key={pausingSub.id}
          sub={pausingSub}
          onClose={() => setPausingSub(null)}
          onDone={() => {
            setPausingSub(null);
            refresh();
          }}
        />
      )}
      {resumingSub && (
        <ResumeSheet
          key={resumingSub.id}
          sub={resumingSub}
          onClose={() => setResumingSub(null)}
          onDone={async () => {
            setResumingSub(null);
            // Billing may restart today: record that renewal straight away.
            await runSubscriptionEngine();
            refresh();
          }}
        />
      )}

      {selectedSub && (
        <Sheet
          onClose={() => setSelectedSub(null)}
          title="Delete subscription?"
          subtitle={`${selectedSub.name} will be removed permanently. Past payments stay in your history.`}
          icon={<Trash2 size={20} />}
          tone="rose"
          size="sm"
          footer={
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => setSelectedSub(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => void handleDelete()}>
                Delete
              </Button>
            </div>
          }
        >
          <div className="flex items-center justify-center gap-3 py-2">
            <Monogram name={selectedSub.name} size="lg" />
            <div>
              <p className="font-semibold">{selectedSub.name}</p>
              <p className="num text-sm text-zinc-400">{formatINR(selectedSub.amount)}</p>
            </div>
          </div>
        </Sheet>
      )}
    </Stagger>
  );
}
