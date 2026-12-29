import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Info, Sparkles } from "lucide-react";
import { formatDate, formatINR } from "../ui/format";
import { installmentDate, type EmiBreakdown, type EmiItem } from "../../utils/emi";

function Line({ label, value, hint, tone, strong }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: "emerald" | "amber" | "muted"; strong?: boolean }) {
  const color = tone === "emerald" ? "text-emerald-300" : tone === "amber" ? "text-amber-200" : tone === "muted" ? "text-zinc-400" : "text-white";
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className={`text-sm ${strong ? "font-medium text-zinc-200" : "text-zinc-400"}`}>
        {label}
        {hint && <span className="block text-[11px] text-zinc-500">{hint}</span>}
      </span>
      <span className={`num shrink-0 text-sm ${strong ? "text-base font-semibold" : "font-medium"} ${color}`}>{value}</span>
    </div>
  );
}

/** The full EMI picture: monthly EMI, what's blocked, discount, interest, GST, true cost and the schedule. Used when adding an EMI and when looking one up later. */
export default function EmiBreakdownCard({
  breakdown,
  items,
  kind,
  rate,
  months,
  firstAt,
  billingDay,
  scheduleOpen = false,
}: {
  breakdown: EmiBreakdown;
  items: EmiItem[];
  kind: "NO_COST" | "STANDARD";
  rate: number;
  months: number;
  firstAt: number;
  billingDay: number;
  scheduleOpen?: boolean;
}) {
  const [showSchedule, setShowSchedule] = useState(scheduleOpen);
  const gst = breakdown.gst > 0;
  const lastAt = installmentDate(firstAt, billingDay, Math.max(1, months));
  return (
        <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-3xl border border-amber-400/20 bg-gradient-to-b from-amber-500/[0.09] to-white/[0.02]">
      <div className="flex items-end justify-between gap-3 px-4 pt-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-200/70">Monthly EMI</p>
          <p className="num mt-0.5 text-3xl font-semibold tracking-tight">
            {formatINR(breakdown.emi)}
            <span className="text-base font-normal text-zinc-400"> × {months}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-zinc-500">On card now</p>
          <p className="num text-base font-semibold text-amber-100">{formatINR(breakdown.principal)}</p>
        </div>
      </div>
      {breakdown.gst > 0 && <p className="num px-4 text-[11px] text-zinc-500">Statement shows about {formatINR(breakdown.schedule[0].total)} for the 1st EMI (with GST on interest)</p>}

      <div className="mt-3 divide-y divide-white/[0.05] border-t border-white/[0.06] px-4">
        <div className="py-1.5">
          {items.filter((item) => item.amount > 0).map((item, index) => (
            <Line key={index} label={index === 0 ? "Price" : item.name || "Add-on"} hint={index === 0 && item.name ? item.name : undefined} value={formatINR(item.amount)} />
          ))}
          {breakdown.discount > 0 && <Line label="No Cost EMI discount" value={`−${formatINR(breakdown.discount)}`} tone="emerald" />}
          <Line strong label="Converted to EMI" hint="Blocked on your card limit, released as EMIs are billed" value={formatINR(breakdown.principal)} />
        </div>
        <div className="py-1.5">
          <Line label={`Interest at ${rate.toFixed(2)}%`} hint={breakdown.discount > 0 ? `${formatINR(breakdown.discount)} of it already given back as the discount` : undefined} value={formatINR(breakdown.interest)} tone="muted" />
          {breakdown.gst > 0 && <Line label="GST on interest" value={formatINR(breakdown.gst)} tone="muted" />}
          {breakdown.processingFee > 0 && <Line label="Processing fee + GST" value={formatINR(breakdown.processingFee + breakdown.feeGst)} tone="muted" />}
        </div>
        <div className="py-1.5">
          <Line strong label="Total you'll pay" value={formatINR(breakdown.totalPaid)} />
        </div>
      </div>

      <div className="px-4 pb-4">
        {breakdown.extraCost >= 1 ? (
          <div className="flex gap-2.5 rounded-2xl border border-amber-400/20 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100/90">
            <Info size={15} className="mt-0.5 shrink-0 text-amber-300" />
            <span>
              This costs <b className="num">{formatINR(breakdown.extraCost)}</b> more than paying in full
              {kind === "NO_COST"
                ? ` (${[breakdown.gst > 0 && "GST on the bank's interest", breakdown.netInterest >= 0.5 && "interest on add-ons outside the offer", breakdown.processingFee > 0 && "processing fee"].filter(Boolean).join(", ") || "bank charges"}).`
                : `, about ${formatINR(breakdown.extraCost / months)} a month.`}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-xs text-emerald-100">
            <Sparkles size={15} className="text-emerald-300" /> Truly no extra cost.
          </div>
        )}

        <button type="button" onClick={() => setShowSchedule((open) => !open)} className="mt-3 flex w-full items-center justify-between text-left text-xs text-zinc-400">
          <span className="num">
            EMIs billed {formatDate(firstAt, { day: "numeric", month: "short" })} → {formatDate(lastAt, { day: "numeric", month: "short", year: "numeric" })}
          </span>
          <span className="flex items-center gap-1 font-medium text-amber-200">
            Schedule <ChevronDown size={14} className={`transition-transform ${showSchedule ? "rotate-180" : ""}`} />
          </span>
        </button>
        <AnimatePresence initial={false}>
          {showSchedule && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <table className="num mt-2 w-full text-[11px]">
                <thead className="text-zinc-500">
                  <tr>
                    <th className="py-1 text-left font-medium">Bill</th>
                    <th className="py-1 text-right font-medium">Principal</th>
                    <th className="py-1 text-right font-medium">Interest</th>
                    {gst && <th className="py-1 text-right font-medium">GST</th>}
                    <th className="py-1 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] text-zinc-300">
                  {breakdown.schedule.map((row) => (
                    <tr key={row.index}>
                      <td className="py-1.5">{formatDate(installmentDate(firstAt, billingDay, row.index), { day: "numeric", month: "short" })}</td>
                      <td className="py-1.5 text-right">{formatINR(row.principal)}</td>
                      <td className="py-1.5 text-right">{formatINR(row.interest)}</td>
                      {gst && <td className="py-1.5 text-right">{formatINR(row.gst)}</td>}
                      <td className="py-1.5 text-right font-semibold text-white">{formatINR(row.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
