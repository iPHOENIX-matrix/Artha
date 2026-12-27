import { motion } from "framer-motion";
import { ShieldCheck, AlertTriangle, Info, CalendarClock, CheckCircle2 } from "lucide-react";
import type { CardCycle } from "../../utils/billingCycle";
import { calculateAvailableLimit, calculateRecommendedLimit, calculateCreditUtilization } from "../../utils/creditCalculations";
import CardFace from "./CardFace";
import TiltCard from "../ui/TiltCard";
import { Progress, rise } from "../ui/primitives";
import { formatCompactINR, formatDate, formatINR } from "../ui/format";

export default function CreditCardItem({
  id,
  name,
  totalLimit,
  used,
  sharedLimit,
  sharedUsed,
  poolName,
  cycle,
  onInfo,
}: {
  id?: string;
  name: string;
  totalLimit: number;
  used: number;
  sharedLimit?: number;
  sharedUsed?: number;
  poolName?: string;
  cycle?: CardCycle;
  onInfo?: () => void;
}) {
  const shared = sharedLimit !== undefined;
  const available = shared ? calculateAvailableLimit(sharedLimit, sharedUsed ?? used) : calculateAvailableLimit(totalLimit, used);
  const effectiveLimit = sharedLimit ?? totalLimit;
  const effectiveUsed = shared ? sharedUsed ?? used : used;
  const recommended = calculateRecommendedLimit(effectiveLimit);
  const utilization = calculateCreditUtilization(effectiveUsed, effectiveLimit);
  const isOverLimit = utilization > 30;

  return (
    <motion.div variants={rise} className="space-y-3">
      <TiltCard intensity={10} className="rounded-[1.4rem]">
        <CardFace
          name={name}
          seed={id ?? name}
          action={
            onInfo && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.85 }}
                onClick={onInfo}
                aria-label={`Details for ${name}`}
                className="-mr-1.5 -mt-1.5 grid h-9 w-9 place-items-center rounded-full border border-white/25 bg-white/15 text-white shadow-lg backdrop-blur-md transition-colors hover:bg-white/25"
              >
                <Info size={17} strokeWidth={2.4} />
              </motion.button>
            )
          }
          footer={
            <>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">Outstanding</p>
                <p className="num mt-0.5 text-2xl font-semibold tracking-tight">{formatINR(used)}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">{shared ? "Pool limit" : "Limit"}</p>
                <p className="num mt-0.5 text-sm font-semibold">{formatCompactINR(effectiveLimit)}</p>
              </div>
            </>
          }
        />
      </TiltCard>

      <div className="glass rounded-2xl p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="text-zinc-400">{shared ? `Shared available${poolName ? ` · ${poolName}` : ""}` : "Available"}</span>
          <span className={`num font-semibold ${available < 0 ? "text-rose-300" : "text-white"}`}>{formatINR(available)}</span>
        </div>
        <Progress value={utilization} tone="auto" className="mt-3" />
        <div className="mt-3 flex items-center justify-between text-xs">
          <span className={`flex items-center gap-1.5 ${isOverLimit ? "text-rose-300" : "text-emerald-300"}`}>
            {isOverLimit ? <AlertTriangle size={13} /> : <ShieldCheck size={13} />}
            {utilization.toFixed(1)}% {shared ? "pool " : ""}utilization
          </span>
          <span className="num text-zinc-500">Safe ≤ {formatCompactINR(recommended)}</span>
        </div>
        {cycle && <BillLine cycle={cycle} onClick={onInfo} />}
      </div>
    </motion.div>
  );
}

/** One line under the card about the current bill, when billing dates are set. */
function BillLine({ cycle, onClick }: { cycle: CardCycle; onClick?: () => void }) {
  const status = cycle.status;
  if (status.kind === "unset") return null;
  const when = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
  const line =
    status.kind === "due"
      ? { tone: status.days <= 3 ? "text-amber-200 bg-amber-500/10 border-amber-400/20" : "text-violet-200 bg-violet-500/10 border-violet-400/20", icon: <CalendarClock size={14} />, text: `Bill ${formatINR(cycle.billRemaining)} due ${when(status.days)}` }
      : status.kind === "overdue"
        ? { tone: "text-rose-200 bg-rose-500/10 border-rose-400/25", icon: <AlertTriangle size={14} />, text: `Bill ${formatINR(cycle.billRemaining)} overdue by ${status.days} day${status.days === 1 ? "" : "s"}` }
        : { tone: "text-emerald-200 bg-emerald-500/10 border-emerald-400/20", icon: <CheckCircle2 size={14} />, text: status.kind === "paid" ? "Bill paid" : "No bill due" };
  return (
    <button type="button" onClick={onClick} className={`num mt-3 flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium ${line.tone}`}>
      {line.icon}
      <span className="flex-1">{line.text}</span>
      {"nextDue" in status && status.nextDue && <span className="text-[11px] opacity-70">next {formatDate(status.nextDue.getTime(), { day: "numeric", month: "short" })}</span>}
    </button>
  );
}
