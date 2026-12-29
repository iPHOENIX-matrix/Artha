import { useEffect, useState } from "react";
import { CalendarRange, CheckCircle2, CircleDot, Clock3, Trash2, FastForward } from "lucide-react";
import { db, type CardEmi } from "../../db/db";
import Sheet from "../ui/Sheet";
import { Button, Field, Input, Notice, Progress } from "../ui/primitives";
import { formatDate, formatINR } from "../ui/format";
import { deleteEmi, emiBreakdown, emiSchedule, getCardEmis, precloseEmi } from "../../services/emiService";
import { getTransactions } from "../../services/transactionService";
import { emiStatus, type EmiStatus } from "../../utils/billingCycle";
import EmiBreakdownCard from "./EmiBreakdownCard";
import { confirmIdentity } from "../../security/confirmIdentity";
import { round2 } from "../../utils/emi";

/** One EMI plan: what's left, the full schedule, and closing it early or removing a mistaken entry. */
export default function EmiDetailSheet({ emi, cardName, onClose, onChanged }: { emi: CardEmi; cardName?: string; onClose: () => void; onChanged: () => void }) {
  const [mode, setMode] = useState<"view" | "preclose">("view");
  const [fee, setFee] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [status, setStatus] = useState<EmiStatus | null>(null);

  useEffect(() => {
    void Promise.all([getTransactions(), getCardEmis(), db.creditCards.get(emi.creditCardId)]).then(([transactions, emis, card]) =>
      setStatus(emiStatus(emi, transactions, emis, card?.statementDay, card?.dueDay)),
    );
  }, [emi]);

  const schedule = emiSchedule(emi);
  const remainingPrincipal = round2(schedule.filter((row) => !row.billed).reduce((sum, row) => sum + row.principal, 0));
  const active = emi.status === "ACTIVE";
  const feeWithGst = round2(Number(fee || 0) * (1 + emi.gstRate / 100));

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
      onClose();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const preclose = () =>
    run(async () => {
      if (!(await confirmIdentity({ title: `Preclose ${emi.title}`, changes: [{ label: "Billed on next statement", from: "Monthly", to: formatINR(round2(remainingPrincipal + feeWithGst)) }] }))) throw new Error("");
      await precloseEmi(emi.id, Number(fee || 0));
    }).catch(() => undefined);

  const remove = () =>
    run(async () => {
      if (!(await confirmIdentity({ title: `Delete ${emi.title}`, danger: true }))) throw new Error("");
      await deleteEmi(emi.id);
    });

  return (
    <Sheet
      onClose={onClose}
      title={emi.title}
      subtitle={`${cardName ? `${cardName} · ` : ""}${emi.kind === "NO_COST" ? "No Cost EMI" : `${emi.annualRate}% EMI`} · ${emi.tenureMonths} months`}
      icon={<CalendarRange size={20} />}
      tone="amber"
      footer={
        mode === "preclose" ? (
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" onClick={() => setMode("view")}>
              Back
            </Button>
            <Button block size="lg" loading={busy} onClick={() => void preclose()}>
              Preclose EMI
            </Button>
          </div>
        ) : active ? (
          <Button block size="lg" variant="secondary" icon={<FastForward size={16} />} onClick={() => setMode("preclose")}>
            Preclose (pay off early)
          </Button>
        ) : undefined
      }
    >
      <div className="rounded-3xl border border-amber-400/20 bg-gradient-to-b from-amber-500/[0.09] to-white/[0.02] p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-200/70">
          {!status ? " " : status.closedEarly ? "Closed early" : `${status.paidCount} of ${status.of} EMIs paid`}
        </p>
        <p className="num mt-1 text-3xl font-semibold tracking-tight">{formatINR(status?.leftToPay ?? 0)}</p>
        <p className="text-xs text-zinc-400">{status && status.leftToPay < 0.005 ? "All paid" : "left to pay"}</p>
        <Progress className="mt-3" tone="amber" value={((status?.paidCount ?? 0) / Math.max(1, status?.of ?? emi.tenureMonths)) * 100} />
        {status && !status.next && status.leftToPay > 0.005 && <p className="mt-3 text-sm text-amber-100">{status.closedEarly ? "The rest is on your current bill" : "Last EMI is on your current bill"}</p>}
        {status?.next && (
          <p className="num mt-3 text-sm text-amber-100">
            {status.closedEarly ? "Rest" : "Next EMI"} ~{formatINR(status.next.total)} · {formatDate(status.next.date, { day: "numeric", month: "short" })} bill
          </p>
        )}
      </div>


      {mode === "preclose" ? (
        <>
          <Notice tone="amber" title="Paying off early">
            The remaining {formatINR(remainingPrincipal)} moves to your next statement and no further interest is added. Most banks charge a foreclosure fee (often 3%), plus GST.
          </Notice>
          <Field label="Foreclosure charge from the bank (before GST)" hint={feeWithGst > 0 ? `${formatINR(feeWithGst)} with ${emi.gstRate}% GST` : "Leave empty if there's none."}>
            <Input prefix="₹" type="number" inputMode="decimal" min="0" value={fee} onChange={(event) => setFee(event.target.value.replace(/-/g, ""))} placeholder="0" />
          </Field>
        </>
      ) : (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] px-4 py-2">
          {(status?.rows ?? []).map((row) => (
            <div key={row.index} className="flex items-center gap-3 border-b border-white/[0.04] py-2.5 last:border-0">
              {row.state === "paid" ? (
                <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />
              ) : row.state === "due" ? (
                <Clock3 size={16} className="shrink-0 text-amber-300" />
              ) : (
                <CircleDot size={16} className="shrink-0 text-zinc-600" />
              )}
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${row.state === "paid" ? "text-zinc-400" : "text-white"}`}>
                  {status?.closedEarly && row.index === status.of ? "Rest, closed early" : `EMI ${row.index}`}
                </p>
                <p className="num text-[11px] text-zinc-500">
                  {row.state === "paid" ? "Paid" : row.state === "due" ? "On your current bill" : "Upcoming"} · {formatDate(row.date, { day: "numeric", month: "short" })} bill
                </p>
              </div>
              <p className={`num text-sm font-semibold ${row.state === "paid" ? "text-zinc-400" : ""}`}>{formatINR(row.total)}</p>
            </div>
          ))}
        </div>
      )}

      {mode === "view" && (
        <>
          <div className="num flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-zinc-500">
            <span>Bought {formatDate(emi.purchasedAt)}</span>
            {cardName && <span>{cardName}</span>}
            <span>{emi.annualRate.toFixed(2)}% bank rate</span>
            {emi.gstRate > 0 && <span>{emi.gstRate}% GST</span>}
          </div>
          <p className="-mb-1 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Purchase breakdown</p>
          <EmiBreakdownCard
            breakdown={emiBreakdown(emi)}
            items={emi.items}
            kind={emi.kind}
            rate={emi.annualRate}
            months={emi.tenureMonths}
            firstAt={emi.firstInstallmentAt}
            billingDay={emi.billingDay}
          />
        </>
      )}

      {error && <Notice>{error}</Notice>}

      {mode === "view" && (
        <button type="button" onClick={() => void remove()} className="mx-auto flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-rose-300/80 hover:bg-rose-500/10 hover:text-rose-200">
          <Trash2 size={13} /> Entered by mistake? Delete this EMI
        </button>
      )}
    </Sheet>
  );
}
