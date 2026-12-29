import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { CalendarClock, CalendarCheck2, FileText, Info, Settings2, CheckCircle2, AlertTriangle, Repeat, Layers } from "lucide-react";
import type { CardEmi, CreditCard, Subscription, Transaction } from "../../db/db";
import { getCardEmis, statementFlows } from "../../services/emiService";
import Sheet from "../ui/Sheet";
import CardFace from "./CardFace";
import { Badge, Button, Progress } from "../ui/primitives";
import { formatCompactINR, formatDate, formatINR } from "../ui/format";
import { cardCycle, daysUntil, emiStatus, ordinal } from "../../utils/billingCycle";
import { calculateCreditUtilization, startOfMonth } from "../../utils/creditCalculations";
import { getTransactions } from "../../services/transactionService";
import { getSubscriptions } from "../../services/subscriptionService";
import { isPaused } from "../../utils/subscriptionEngine";
import { useFinanceStore } from "../../store/useFinanceStore";
import { emiSummary } from "../emi/emiText";

const short = (date: Date) => formatDate(date.getTime(), { day: "numeric", month: "short" });
const inDays = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

function Row({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <span className="text-sm text-zinc-400">{label}</span>
      <span className="text-right">
        <span className="num block text-sm font-medium text-white">{children}</span>
        {hint && <span className="block text-[11px] text-zinc-500">{hint}</span>}
      </span>
    </div>
  );
}

function Group({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] px-4 pt-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
        {icon} {title}
      </p>
      <div className="divide-y divide-white/[0.05]">{children}</div>
    </div>
  );
}

/** Everything about one card: limits, the current bill and when it's due, and what's charged to it. */
export default function CardInfoSheet({
  card,
  poolName,
  poolLimit,
  poolUsed,
  onClose,
}: {
  card: CreditCard;
  poolName?: string;
  poolLimit?: number;
  poolUsed?: number;
  onClose: () => void;
}) {
  const openCardEditor = useFinanceStore((s) => s.openCardEditor);
  const [transactions, setTransactions] = useState<Transaction[] | null>(null);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [emis, setEmis] = useState<CardEmi[]>([]);

  useEffect(() => {
    void Promise.all([getTransactions(), getSubscriptions(), getCardEmis()]).then(([allTransactions, allSubs, allEmis]) => {
      setEmis(allEmis.filter((emi) => emi.creditCardId === card.id));
      setTransactions(allTransactions);
      setSubs(allSubs.filter((sub) => sub.paymentSource === "CREDIT" && sub.creditCardId === card.id));
    });
  }, [card.id]);

  const cycle = cardCycle(transactions ?? [], card.id, card.statementDay, card.dueDay, Date.now(), emis);
  // An EMI stays listed until everything on it is paid, even after its last installment is billed.
  const emiRows = transactions
    ? emis.map((emi) => ({ emi, status: emiStatus(emi, transactions, emis, card.statementDay, card.dueDay) })).filter((row) => row.status.leftToPay > 0.005)
    : [];
  const monthStart = startOfMonth();
  const monthSpend = statementFlows(transactions ?? [], emis).reduce((sum, t) => (t.creditCardId === card.id && t.type === "CREDIT_SPEND" && t.createdAt >= monthStart ? sum + t.amount : sum), 0);
  const shared = poolLimit !== undefined;
  const limit = poolLimit ?? card.totalLimit;
  const used = shared ? poolUsed ?? cycle.outstanding : cycle.outstanding;
  const available = limit - used;
  const utilization = calculateCreditUtilization(used, limit);
  const datesSet = card.statementDay !== undefined && card.dueDay !== undefined;
  const status = cycle.status;

  const edit = () => {
    onClose();
    openCardEditor(card.id);
  };

  const hero = (() => {
    switch (status.kind) {
      case "due":
        return {
          tone: status.days <= 3 ? "amber" : "violet",
          icon: <CalendarClock size={20} />,
          title: `${formatINR(cycle.billRemaining)} due ${inDays(status.days)}`,
          sub: `Pay by ${formatDate(status.due.getTime())}${cycle.billRemaining < cycle.billed ? ` · ${formatINR(cycle.billed - cycle.billRemaining)} already paid` : ""}`,
        };
      case "overdue":
        return {
          tone: "rose",
          icon: <AlertTriangle size={20} />,
          title: `${formatINR(cycle.billRemaining)} overdue`,
          sub: `Was due ${formatDate(status.due.getTime())} · ${status.days} day${status.days === 1 ? "" : "s"} late`,
        };
      case "paid":
        return {
          tone: "emerald",
          icon: <CheckCircle2 size={20} />,
          title: "Bill paid",
          sub: status.nextDue ? `Next bill due ${formatDate(status.nextDue.getTime())}` : `${formatINR(cycle.billed)} statement cleared`,
        };
      case "none":
        return {
          tone: "emerald",
          icon: <CheckCircle2 size={20} />,
          title: "No bill due",
          sub: status.nextDue ? `Next bill due ${formatDate(status.nextDue.getTime())}` : "Nothing on the last statement",
        };
      default:
        return null;
    }
  })();

  const heroTone: Record<string, string> = {
    violet: "border-violet-400/25 bg-violet-500/10 text-violet-200",
    amber: "border-amber-400/30 bg-amber-500/10 text-amber-200",
    rose: "border-rose-400/30 bg-rose-500/10 text-rose-200",
    emerald: "border-emerald-400/25 bg-emerald-500/10 text-emerald-200",
  };

  return (
    <Sheet
      onClose={onClose}
      title="Card details"
      subtitle={card.name}
      icon={<Info size={20} />}
      tone="violet"
      footer={
        <Button block size="lg" variant="secondary" icon={<Settings2 size={16} />} onClick={edit}>
          {datesSet ? "Edit card in Settings" : "Add billing dates in Settings"}
        </Button>
      }
    >
      <div className="mx-auto w-full max-w-[19rem]">
        <CardFace
          name={card.name}
          seed={card.id}
          footer={
            <>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">Outstanding</p>
                <p className="num mt-0.5 text-xl font-semibold tracking-tight">{formatINR(cycle.outstanding)}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">{shared ? "Pool limit" : "Limit"}</p>
                <p className="num mt-0.5 text-sm font-semibold">{formatCompactINR(limit)}</p>
              </div>
            </>
          }
        />
      </div>

      {transactions &&
        (hero ? (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`flex items-center gap-3 rounded-2xl border p-4 ${heroTone[hero.tone]}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10">{hero.icon}</span>
            <div className="min-w-0">
              <p className="num text-base font-semibold text-white">{hero.title}</p>
              <p className="text-xs opacity-80">{hero.sub}</p>
            </div>
          </motion.div>
        ) : (
          <button
            type="button"
            onClick={edit}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-4 text-left transition-colors hover:bg-white/[0.05]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-zinc-300">
              <CalendarClock size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Set your billing dates</p>
              <p className="text-xs text-zinc-500">Add the statement and due day to see what's billed and when to pay.</p>
            </div>
          </button>
        ))}

      <Group title="Billing cycle" icon={<CalendarCheck2 size={12} />}>
        <Row label="Statement date" hint={card.statementDay && cycle.nextStatement ? `Next on ${short(cycle.nextStatement)} · ${inDays(daysUntil(cycle.nextStatement))}` : undefined}>
          {card.statementDay ? `${ordinal(card.statementDay)} of every month` : <span className="text-zinc-500">Not set</span>}
        </Row>
        <Row
          label="Last date to pay"
          hint={
            status.kind === "due" || status.kind === "overdue"
              ? `This bill: ${formatDate(status.due.getTime())}`
              : (status.kind === "paid" || status.kind === "none") && status.nextDue
                ? `Next: ${formatDate(status.nextDue.getTime())}`
                : card.dueDay && !card.statementDay
                  ? "Add the statement day too"
                  : undefined
          }
        >
          {card.dueDay ? `${ordinal(card.dueDay)} of every month` : <span className="text-zinc-500">Not set</span>}
        </Row>
        {card.statementDay !== undefined && (
          <>
            {cycle.emiLocked > 0 && (
              <Row label="EMI still to come" hint="Billed month by month">
                {formatINR(cycle.emiLocked)}
              </Row>
            )}
          </>
        )}
      </Group>

      <Group title="Limit & usage" icon={shared ? <Layers size={12} /> : <FileText size={12} />}>
        <Row label={shared ? "Pool limit" : "Credit limit"} hint={shared ? poolName : undefined}>
          {formatINR(limit, 0)}
        </Row>
        {shared && <Row label="This card's own limit">{formatINR(card.totalLimit, 0)}</Row>}
        <Row label="Outstanding">{formatINR(cycle.outstanding)}</Row>
        <Row label={shared ? "Pool available" : "Available"}>
          <span className={available < 0 ? "text-rose-300" : ""}>{formatINR(available)}</span>
        </Row>
        <div className="py-3">
          <Progress value={utilization} tone="auto" />
          <div className="mt-2 flex justify-between text-[11px] text-zinc-500">
            <span className="num">{utilization.toFixed(1)}% utilization</span>
            <span className="num">Spent this month {formatINR(monthSpend, 0)}</span>
          </div>
        </div>
      </Group>

      {emiRows.length > 0 && (
        <Group title="EMIs on this card" icon={<CalendarClock size={12} />}>
          {emiRows.map(({ emi, status }) => {
            return (
              <Row
                key={emi.id}
                label={<span className="line-clamp-1">{emi.title}</span>}
                hint={emiSummary(status)}
              >
                {formatINR(status.leftToPay)}
                <span className="text-zinc-500"> left</span>
              </Row>
            );
          })}
        </Group>
      )}

      {subs.length > 0 && (
        <Group title="Charged to this card" icon={<Repeat size={12} />}>
          {subs.map((sub) => (
            <Row key={sub.id} label={<span className="line-clamp-1">{sub.name}</span>} hint={isPaused(sub) ? "Paused" : `Renews ${formatDate(sub.renewalDate, { day: "numeric", month: "short" })}`}>
              {formatINR(sub.amount)}
              {sub.autoDebit && !isPaused(sub) && (
                <span className="ml-1.5 align-middle">
                  <Badge tone="emerald">Autopay</Badge>
                </span>
              )}
            </Row>
          ))}
        </Group>
      )}
    </Sheet>
  );
}
