import { useCallback, useEffect, useState } from "react";
import { Plus, Landmark, Trash2, Banknote, CalendarCheck, TrendingUp } from "lucide-react";
import { getFDs, withdrawFD, deleteFD } from "../services/fdService";
import { getAccounts } from "../services/accountService";
import { useFinanceStore } from "../store/useFinanceStore";
import FDModal from "../components/accounts/FDModal";
import type { FD, BankAccount } from "../db/db";
import { estimateFDMaturityValue, calculateFDMaturityValue } from "../utils/fdCalculations";
import Sheet from "../components/ui/Sheet";
import Monogram from "../components/ui/Monogram";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import { Badge, Button, Card, EmptyState, Field, Input, KeyValue, PageHeader, Progress, Segmented, Stagger, Stat, Notice, DeleteButton } from "../components/ui/primitives";
import { formatCompactINR, formatDate, formatINR } from "../components/ui/format";

export default function FDs() {
  const [fds, setFds] = useState<FD[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [closingFD, setClosingFD] = useState<FD | null>(null);
  const [deletingFD, setDeletingFD] = useState<FD | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [penalty, setPenalty] = useState("");
  const [tab, setTab] = useState<"ACTIVE" | "CLOSED">("ACTIVE");

  const refreshKey = useFinanceStore((s) => s.refreshKey);
  const refresh = useFinanceStore((s) => s.refresh);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  useEffect(() => {
    getFDs().then(setFds);
    getAccounts(true).then(setAccounts);
  }, [refreshKey]);

  const getBankName = (id: string) => accounts.find((a) => a.id === id)?.name || "Unknown bank";

  const closeFD = async () => {
    if (!closingFD) return;
    const amount = Date.now() < closingFD.maturityDate ? Number(penalty || 0) : 0;
    if (!Number.isFinite(amount) || amount < 0) return;
    await withdrawFD(closingFD.id, amount);
    setClosingFD(null);
    setPenalty("");
    refresh();
  };

  const now = Date.now();
  const active = fds.filter((fd) => fd.status === "ACTIVE");
  const visible = fds.filter((fd) => (tab === "ACTIVE" ? fd.status === "ACTIVE" : fd.status !== "ACTIVE")).sort((a, b) => a.maturityDate - b.maturityDate);
  const invested = active.reduce((sum, fd) => sum + fd.amount, 0);
  const currentValue = active.reduce(
    (sum, fd) => sum + calculateFDMaturityValue(fd.amount, fd.annualInterestRate ?? 0, fd.createdAt, Math.min(now, fd.maturityDate), fd.compoundingFrequency ?? "QUARTERLY"),
    0,
  );
  const atMaturity = active.reduce((sum, fd) => sum + estimateFDMaturityValue(fd), 0);

  const closingGross = closingFD
    ? now >= closingFD.maturityDate
      ? closingFD.maturityAmount ?? closingFD.amount
      : calculateFDMaturityValue(closingFD.amount, closingFD.annualInterestRate ?? 0, closingFD.createdAt, now, closingFD.compoundingFrequency ?? "QUARTERLY")
    : 0;
  const closingPenalty = closingFD && now < closingFD.maturityDate ? Math.min(closingGross, Math.max(0, Number(penalty) || 0)) : 0;

  return (
    <Stagger className="space-y-5">
      <PageHeader
        back
        eyebrow="Investments"
        title="Fixed deposits"
        action={
          <Button size="sm" icon={<Plus size={15} />} onClick={() => setShowModal(true)}>
            New FD
          </Button>
        }
      />

      <Card glow="violet" className="!p-6">
        <p className="flex items-center gap-1.5 text-sm text-zinc-400">
          <TrendingUp size={14} /> Current value
        </p>
        <p className="mt-2 text-[36px] font-semibold leading-none tracking-[-0.03em] text-gradient">
          <AnimatedNumber value={currentValue} format={fmt} />
        </p>
        <p className="num mt-2 text-xs text-emerald-300">+{formatINR(currentValue - invested, 0)} earned so far</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <Stat label="Invested" value={formatCompactINR(invested)} />
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <Stat label="At maturity" value={formatCompactINR(atMaturity)} tone="emerald" />
          </div>
        </div>
      </Card>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "ACTIVE", label: `Active · ${active.length}` },
          { value: "CLOSED", label: `Closed · ${fds.length - active.length}` },
        ]}
      />

      {visible.map((fd) => {
        const maturityValue = estimateFDMaturityValue(fd);
        const elapsed = Math.max(0, Math.min(100, ((now - fd.createdAt) / Math.max(1, fd.maturityDate - fd.createdAt)) * 100));
        const daysLeft = Math.ceil((fd.maturityDate - now) / 864e5);
        const isActive = fd.status === "ACTIVE";
        return (
          <Card key={fd.id} className="space-y-4">
            <div className="flex items-center gap-3">
              <Monogram name={getBankName(fd.bankAccountId)} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{getBankName(fd.bankAccountId)}</p>
                <p className="text-xs text-zinc-500">
                  {fd.annualInterestRate ?? 0}% · {(fd.compoundingFrequency ?? "QUARTERLY").toLowerCase()}
                </p>
              </div>
              {isActive ? (
                daysLeft <= 0 ? (
                  <Badge tone="emerald" pulse>
                    Matured
                  </Badge>
                ) : (
                  <Badge tone={daysLeft <= 30 ? "amber" : "violet"}>{daysLeft}d left</Badge>
                )
              ) : (
                <Badge>Closed</Badge>
              )}
            </div>

            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs text-zinc-500">Principal</p>
                <p className="num mt-0.5 text-2xl font-semibold tracking-tight">{formatINR(fd.amount)}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-zinc-500">{isActive ? "At maturity" : "Closed value"}</p>
                <p className="num mt-0.5 text-lg font-semibold text-emerald-300">{formatINR(isActive ? maturityValue : fd.closedValue ?? fd.amount)}</p>
              </div>
            </div>

            {isActive && (
              <div>
                <Progress value={elapsed} tone="violet" />
                <div className="mt-2 flex justify-between text-[11px] text-zinc-500">
                  <span>{formatDate(fd.createdAt)}</span>
                  <span className="flex items-center gap-1">
                    <CalendarCheck size={11} /> {formatDate(fd.maturityDate)}
                  </span>
                </div>
              </div>
            )}
            {!isActive && fd.closurePenalty ? <p className="text-xs text-zinc-500">Penalty paid {formatINR(fd.closurePenalty)}</p> : null}

            <div className="flex gap-2">
              {isActive && (
                <Button variant="success" size="md" className="flex-1" icon={<Banknote size={16} />} onClick={() => setClosingFD(fd)}>
                  Close FD
                </Button>
              )}
              {isActive ? (
                <DeleteButton label="Delete FD" className="!h-11 !w-11 !rounded-2xl" onClick={() => setDeletingFD(fd)} />
              ) : (
                <Button variant="danger" size="md" className="flex-1" icon={<Trash2 size={16} />} onClick={() => setDeletingFD(fd)}>
                  Delete
                </Button>
              )}
            </div>
          </Card>
        );
      })}

      {visible.length === 0 && (
        <EmptyState
          icon={<Landmark size={26} />}
          title={tab === "ACTIVE" ? "No active FDs" : "No closed FDs"}
          description={tab === "ACTIVE" ? "Book a fixed deposit and watch it grow here." : "FDs you close or that mature will appear here."}
          action={
            tab === "ACTIVE" ? (
              <Button icon={<Plus size={16} />} onClick={() => setShowModal(true)}>
                New FD
              </Button>
            ) : undefined
          }
        />
      )}

      {showModal && <FDModal onClose={() => setShowModal(false)} />}

      {closingFD && (
        <Sheet
          onClose={() => {
            setClosingFD(null);
            setPenalty("");
          }}
          title="Close fixed deposit"
          subtitle="Estimated from the saved rate and compounding. Confirm the bank's actual payout."
          icon={<Banknote size={20} />}
          tone="emerald"
          footer={
            <Button variant="success" block size="lg" onClick={() => void closeFD()}>
              Confirm close
            </Button>
          }
        >
          <div className="py-2 text-center">
            <p className="text-sm text-zinc-400">Estimated payout</p>
            <p className="num mt-1 text-4xl font-semibold tracking-tight text-emerald-300">{formatINR(Math.max(0, closingGross - closingPenalty))}</p>
          </div>
          {now < closingFD.maturityDate && (
            <Field label="Early closure penalty" hint="Enter 0 if your bank charges none.">
              <Input prefix="₹" type="number" min="0" step="0.01" value={penalty} onChange={(event) => setPenalty(event.target.value)} placeholder="0" />
            </Field>
          )}
          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4">
            <KeyValue
              rows={[
                { label: "Estimated value", value: formatINR(closingGross) },
                { label: "Penalty", value: `−${formatINR(closingPenalty)}`, tone: closingPenalty ? "rose" : undefined },
                { label: "Credited to", value: getBankName(closingFD.bankAccountId) },
              ]}
            />
          </div>
        </Sheet>
      )}

      {deletingFD && (
        <Sheet
          onClose={() => { setDeletingFD(null); setDeleteError(""); }}
          title="Delete this FD?"
          subtitle="Use this for an FD added by mistake. Its deduction goes back to the bank and any payout is removed, as if it never existed."
          icon={<Trash2 size={20} />}
          tone="rose"
          size="sm"
          footer={
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => setDeletingFD(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  try {
                    await deleteFD(deletingFD.id);
                    setDeletingFD(null);
                    setDeleteError("");
                    refresh();
                  } catch (error) {
                    setDeleteError(error instanceof Error ? error.message : "Could not delete this FD.");
                  }
                }}
              >
                Delete
              </Button>
            </div>
          }
        >
          <p className="num text-center text-2xl font-semibold">{formatINR(deletingFD.amount)}</p>
          <p className="text-center text-sm text-zinc-500">{getBankName(deletingFD.bankAccountId)}</p>
          {deleteError && <Notice>{deleteError}</Notice>}
        </Sheet>
      )}
    </Stagger>
  );
}
