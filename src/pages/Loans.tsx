import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, ChevronDown, HandCoins, Plus, Settings2, FastForward, CheckCircle2, Receipt } from "lucide-react";
import type { BankAccount, Loan, LoanFeeType, LoanInterestMethod, LoanPayment } from "../db/db";
import { getAccounts } from "../services/accountService";
import { calculateLoanQuote, createLoan, getEstimatedLoanEMI, getLoanPayments, getLoans, precloseLoan, recordLoanPayment, updateLoanPaymentSettings } from "../services/loanService";
import { addLoanMonths, calculateLoanOutstanding, calculateMonthlyInterest, getLoanMaturityDate, getLoanSchedule, inferLoanTermsFromEMI } from "../utils/loanCalculations";
import { useFinanceStore } from "../store/useFinanceStore";
import { confirmIdentity, diffChanges } from "../security/confirmIdentity";
import Sheet from "../components/ui/Sheet";
import DateField from "../components/ui/DateField";
import Monogram from "../components/ui/Monogram";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import { AmountInput, AutoPayBadge, Badge, Button, Card, EmptyState, Field, Input, KeyValue, Notice, PageHeader, Ring, Segmented, Select, Stagger, Stat, ToggleRow, ease } from "../components/ui/primitives";
import { formatCompactINR, formatDate, formatINR } from "../components/ui/format";

type LoanTab = "ACTIVE" | "CLOSED";
const money = (amount: number) => formatINR(amount);
const dateInputValue = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export default function Loans() {
  const refresh = useFinanceStore((state) => state.refresh);
  const refreshKey = useFinanceStore((state) => state.refreshKey);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [payments, setPayments] = useState<Record<string, LoanPayment[]>>({});
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [tab, setTab] = useState<LoanTab>("ACTIVE");
  const [expandedLoan, setExpandedLoan] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [actionLoan, setActionLoan] = useState<Loan | null>(null);
  const [settingsLoan, setSettingsLoan] = useState<Loan | null>(null);
  const [action, setAction] = useState<"EMI" | "ADVANCE" | "PRECLOSE" | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentAccount, setPaymentAccount] = useState("");
  const [applyToPrincipal, setApplyToPrincipal] = useState(true);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  /** Moment the payoff quote was taken; the same instant is used to show it and to settle it. */
  const [quoteAt, setQuoteAt] = useState(0);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  const load = async () => {
    const [allLoans, activeAccounts] = await Promise.all([getLoans(), getAccounts()]);
    const paymentPairs = await Promise.all(allLoans.map(async (loan) => [loan.id, await getLoanPayments(loan.id)] as const));
    setLoans(allLoans);
    setPayments(Object.fromEntries(paymentPairs));
    setAccounts(activeAccounts);
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const visibleLoans = loans.filter((loan) => loan.status === tab);
  const activeLoans = loans.filter((loan) => loan.status === "ACTIVE");
  const totals = useMemo(() => activeLoans.reduce((sum, loan) => sum + calculateLoanOutstanding(loan, payments[loan.id] ?? []), 0), [activeLoans, payments]);
  const monthlyEmi = activeLoans.reduce((sum, loan) => sum + getEstimatedLoanEMI(loan), 0);

  const openPayment = (loan: Loan, kind: "EMI" | "ADVANCE" | "PRECLOSE") => {
    setActionLoan(loan);
    setAction(kind);
    setPaymentAccount(loan.bankAccountId);
    const at = Date.now();
    setQuoteAt(at);
    const owedNow = calculateLoanOutstanding(loan, payments[loan.id] ?? []);
    const amount = kind === "EMI" ? Math.min(getEstimatedLoanEMI(loan), owedNow + calculateMonthlyInterest(loan, owedNow)) : kind === "PRECLOSE" ? calculateLoanQuote(loan, payments[loan.id] ?? [], at).total : 0;
    setPaymentAmount(amount ? amount.toFixed(2) : "");
    setApplyToPrincipal(true);
    setMessage("");
  };

  const closeAction = () => {
    setActionLoan(null);
    setAction(null);
    setPaymentAmount("");
    setMessage("");
  };

  const submitPayment = async () => {
    if (!actionLoan || !action || !paymentAccount) return;
    setSaving(true);
    setMessage("");
    try {
      if (action === "PRECLOSE") {
        await precloseLoan(actionLoan.id, paymentAccount, quoteAt);
      } else {
        await recordLoanPayment({ loanId: actionLoan.id, kind: action, amount: Number(paymentAmount), bankAccountId: paymentAccount, applyToPrincipal: action === "ADVANCE" && applyToPrincipal });
      }
      closeAction();
      refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not record this payment.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stagger className="space-y-5">
      <PageHeader
        back
        eyebrow="Debt tracker"
        title="Loans"
        action={
          <Button size="sm" icon={<Plus size={15} />} onClick={() => setShowCreate(true)}>
            Add loan
          </Button>
        }
      />

      <Card glow="emerald" className="!p-6">
        <p className="text-sm text-zinc-400">Principal outstanding</p>
        <p className="mt-2 text-[36px] font-semibold leading-none tracking-[-0.03em] text-gradient">
          <AnimatedNumber value={totals} format={fmt} />
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <Stat label="Monthly EMIs" value={formatCompactINR(monthlyEmi)} />
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-black/20 p-3">
            <Stat label="Active loans" value={activeLoans.length} />
          </div>
        </div>
      </Card>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "ACTIVE", label: `Active · ${activeLoans.length}` },
          { value: "CLOSED", label: `Closed · ${loans.length - activeLoans.length}` },
        ]}
      />

      {visibleLoans.map((loan) => {
        const loanPayments = payments[loan.id] ?? [];
        const principal = calculateLoanOutstanding(loan, loanPayments);
        const openingPrincipal = loan.openingOutstandingPrincipal ?? loan.principalAmount;
        const repaidPct = openingPrincipal ? ((openingPrincipal - principal) / openingPrincipal) * 100 : 100;
        const { emi, advanceCredit, remainingEmis, nextDue } = getLoanSchedule(loan, loanPayments);
        const autoDebitFailed = loan.autoDebit && Boolean(loan.autoDebitError) && loan.lastAutoDebitAttemptDueAt === nextDue;
        const daysUntilDue = Math.ceil((nextDue - Date.now()) / (24 * 60 * 60 * 1000));
        const dueStatus = daysUntilDue < 0 ? "Overdue" : daysUntilDue <= 7 ? "Due soon" : "Upcoming";
        const scheduledInterest = Math.max(0, emi * loan.tenureMonths - openingPrincipal);
        const quote = calculateLoanQuote(loan, loanPayments);
        const preclosureAvailable = loan.preclosureAllowed || Date.now() >= getLoanMaturityDate(loan) || remainingEmis <= 0;
        const expanded = expandedLoan === loan.id;

        return (
          <Card key={loan.id} className="space-y-5">
            <div className="flex items-center gap-4">
              <Ring value={repaidPct} size={64} stroke={6} tone="emerald">
                <span className="num text-xs font-semibold">{Math.round(repaidPct)}%</span>
              </Ring>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Monogram name={loan.lender} size="sm" />
                  <div className="min-w-0">
                    <h2 className="truncate text-[17px] font-semibold tracking-tight">{loan.lender}</h2>
                    <p className="truncate text-xs text-zinc-500">{loan.purpose || "Loan"}</p>
                  </div>
                </div>
              </div>
              {loan.status === "ACTIVE" ? (
                <Badge tone={dueStatus === "Overdue" ? "rose" : dueStatus === "Due soon" ? "amber" : "zinc"} pulse={dueStatus !== "Upcoming"}>
                  {dueStatus}
                </Badge>
              ) : (
                <Badge tone="emerald">Closed</Badge>
              )}
            </div>

            <div>
              <p className="text-xs text-zinc-500">Principal left</p>
              <p className="num mt-0.5 text-[28px] font-semibold tracking-tight">{money(principal)}</p>
              <p className="num text-xs text-zinc-500">of {money(openingPrincipal)} · {remainingEmis} {remainingEmis === 1 ? "EMI" : "EMIs"} to go</p>
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-2xl border border-white/[0.06] bg-black/20 p-3.5">
              <Stat label="EMI" value={formatCompactINR(emi)} />
              <Stat label="Rate" value={`${loan.annualInterestRate.toFixed(2)}%`} sub={loan.interestMethod === "FLAT_RATE" ? "Flat" : "Reducing"} />
              <Stat label="Interest" value={formatCompactINR(scheduledInterest)} sub="scheduled" />
            </div>

            {loan.status === "ACTIVE" && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3 text-sm">
                <span className="flex items-center gap-2 text-zinc-300">
                  <CalendarClock size={15} className="text-violet-300" />
                  Next EMI <span className="font-medium text-white">{formatDate(nextDue)}</span>
                </span>
                <AutoPayBadge on={loan.autoDebit} onLabel="Auto EMI" offLabel="Manual" />
              </div>
            )}

            {loan.status === "ACTIVE" && autoDebitFailed && (
              <Notice>
                Auto-debit for {formatDate(nextDue, { day: "numeric", month: "short" })} couldn't be recorded. {loan.autoDebitError} It retries each time you open Artha, or tap Pay EMI to record it now.
              </Notice>
            )}

            {loan.status === "ACTIVE" && remainingEmis <= 0 && principal > 0 && (
              <Notice tone="amber">All installments are done, but {money(principal)} of principal is still open (advance credit covered the last EMIs). Tap Close loan to settle it with no fee.</Notice>
            )}

            {advanceCredit > 0 && <Notice tone="sky">Advance credit of {money(advanceCredit)} is covering future installments.</Notice>}

            {loan.status === "ACTIVE" && (
              <div className="grid grid-cols-2 gap-2">
                <Button size="md" icon={<CheckCircle2 size={16} />} onClick={() => openPayment(loan, "EMI")}>
                  Pay EMI
                </Button>
                <Button size="md" variant="secondary" icon={<Settings2 size={16} />} onClick={() => setSettingsLoan(loan)}>
                  Settings
                </Button>
                {loan.advancePaymentAllowed && (
                  <Button size="md" variant="secondary" icon={<FastForward size={16} />} onClick={() => openPayment(loan, "ADVANCE")}>
                    Prepay
                  </Button>
                )}
                {preclosureAvailable && (
                  <Button size="md" variant="success" onClick={() => openPayment(loan, "PRECLOSE")} className={loan.advancePaymentAllowed ? "" : "col-span-1"}>
                    Close loan
                  </Button>
                )}
              </div>
            )}

            <button onClick={() => setExpandedLoan(expanded ? null : loan.id)} className="flex w-full items-center justify-between border-t border-white/[0.06] pt-4 text-left text-sm text-zinc-400 transition-colors hover:text-white">
              <span>{loan.status === "ACTIVE" ? "Payoff estimate & history" : "Payment history"}</span>
              <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.3 }}>
                <ChevronDown size={16} />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }} className="overflow-hidden">
                  <div className="space-y-4">
                    {loan.status === "ACTIVE" && (
                      <div className="rounded-2xl border border-amber-400/15 bg-amber-500/[0.06] p-4">
                        <p className="mb-3 text-sm font-medium text-amber-200">Estimated early settlement</p>
                        <KeyValue
                          rows={[
                            { label: "Principal", value: money(quote.outstandingPrincipal) },
                            { label: "Accrued interest", value: money(quote.accruedInterest) },
                            { label: "Preclosure fee", value: money(quote.fee) },
                            ...(quote.advanceCredit > 0 ? [{ label: "Advance credit", value: `−${money(quote.advanceCredit)}`, tone: "emerald" as const }] : []),
                            { label: "Estimated payoff", value: money(quote.total), strong: true },
                          ]}
                        />
                        <p className="mt-3 text-[11px] text-zinc-500">Confirm the lender’s settlement statement; this estimate follows the terms entered here.</p>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-xs text-zinc-500">
                      <span>Loan proceeds</span>
                      <span className={loan.disbursementRecorded ? "text-emerald-300" : ""}>{loan.disbursementRecorded ? "Added to bank ledger" : "Paid direct / not added"}</span>
                    </div>
                    <div className="space-y-2">
                      {loanPayments
                        .slice()
                        .sort((a, b) => b.paidAt - a.paidAt)
                        .map((payment) => (
                          <div key={payment.id} className="flex items-start justify-between gap-3 rounded-2xl bg-white/[0.03] p-3.5 text-xs">
                            <div className="flex gap-3">
                              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-300">
                                <Receipt size={14} />
                              </span>
                              <div>
                                <p className="text-sm font-medium text-zinc-100">{payment.kind === "PRECLOSURE" ? "Preclosure" : payment.kind === "ADVANCE" ? "Advance payment" : "EMI"}</p>
                                <p className="mt-0.5 text-zinc-500">
                                  {formatDate(payment.paidAt)}
                                  {payment.note ? ` · ${payment.note}` : ""}
                                </p>
                                <p className="num mt-1 text-zinc-500">
                                  Principal {money(payment.principalApplied)} · interest {money(payment.interestPaid)}
                                  {payment.feePaid ? ` · fee ${money(payment.feePaid)}` : ""}
                                  {payment.advanceCredit ? ` · credit ${money(payment.advanceCredit)}` : ""}
                                </p>
                              </div>
                            </div>
                            <span className="num shrink-0 text-sm font-semibold">{money(payment.amount)}</span>
                          </div>
                        ))}
                      {loanPayments.length === 0 && <p className="py-3 text-center text-xs text-zinc-500">No payments recorded yet.</p>}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        );
      })}

      {visibleLoans.length === 0 && (
        <EmptyState
          icon={<HandCoins size={26} />}
          title={`No ${tab.toLowerCase()} loans`}
          description={tab === "ACTIVE" ? "Add a loan to track EMIs, prepayments and payoff estimates." : "Loans you close will appear here."}
          action={
            tab === "ACTIVE" ? (
              <Button icon={<Plus size={16} />} onClick={() => setShowCreate(true)}>
                Add loan
              </Button>
            ) : undefined
          }
        />
      )}

      {message && !actionLoan && <Notice tone="rose">{message}</Notice>}

      {showCreate && (
        <CreateLoanModal
          accounts={accounts}
          onClose={() => setShowCreate(false)}
          onCreate={async (input) => {
            setSaving(true);
            try {
              await createLoan(input);
              setShowCreate(false);
              refresh();
            } finally {
              setSaving(false);
            }
          }}
          saving={saving}
        />
      )}
      {settingsLoan && (
        <LoanPaymentSettingsModal
          loan={settingsLoan}
          payments={payments[settingsLoan.id] ?? []}
          accounts={accounts}
          onClose={() => setSettingsLoan(null)}
          onSave={async (updates) => {
            setSaving(true);
            try {
              await updateLoanPaymentSettings(settingsLoan.id, updates);
              setSettingsLoan(null);
              await load();
              refresh();
            } catch (error) {
              setMessage(error instanceof Error ? error.message : "Could not update loan settings.");
            } finally {
              setSaving(false);
            }
          }}
          saving={saving}
        />
      )}
      {actionLoan && action && (
        <Sheet
          onClose={closeAction}
          title={action === "EMI" ? "Record EMI" : action === "ADVANCE" ? "Advance payment" : "Close loan"}
          subtitle={actionLoan.lender}
          icon={action === "PRECLOSE" ? <CheckCircle2 size={20} /> : action === "ADVANCE" ? <FastForward size={20} /> : <HandCoins size={20} />}
          tone={action === "PRECLOSE" ? "emerald" : "violet"}
          footer={
            <Button
              block
              size="lg"
              variant={action === "PRECLOSE" ? "success" : "primary"}
              loading={saving}
              disabled={!paymentAccount || (action !== "PRECLOSE" && Number(paymentAmount) <= 0)}
              onClick={() => void submitPayment()}
            >
              {action === "PRECLOSE" ? "Confirm close" : "Save payment"}
            </Button>
          }
        >
          {action === "PRECLOSE" ? (
            <>
              <div className="py-3 text-center">
                <p className="text-sm text-zinc-400">Estimated payoff</p>
                <p className="num mt-1 text-4xl font-semibold tracking-tight">{money(calculateLoanQuote(actionLoan, payments[actionLoan.id] ?? [], quoteAt).total)}</p>
              </div>
              <p className="text-sm text-zinc-400">Quoted at {new Date(quoteAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} and held for 30 minutes. This records the settlement, closes the loan, and logs the payout against the selected bank account.</p>
            </>
          ) : (
            <AmountInput value={paymentAmount} onChange={setPaymentAmount} />
          )}
          <Field label={action === "PRECLOSE" ? "Pay from" : "Paid from"}>
            <Select value={paymentAccount} onChange={(event) => setPaymentAccount(event.target.value)}>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          </Field>
          {action === "ADVANCE" && (
            <ToggleRow
              title="Apply directly to principal"
              description="When off, it's held as advance credit against future installments; principal stays the same."
              checked={applyToPrincipal}
              onChange={setApplyToPrincipal}
            />
          )}
          {action !== "PRECLOSE" && <p className="px-1 text-xs text-zinc-500">Estimated EMI: {money(getEstimatedLoanEMI(actionLoan))}. Actual lender allocation may differ.</p>}
          {message && <Notice tone="rose">{message}</Notice>}
        </Sheet>
      )}
    </Stagger>
  );
}

function CreateLoanModal({ accounts, onClose, onCreate, saving }: { accounts: BankAccount[]; onClose: () => void; onCreate: (input: Parameters<typeof createLoan>[0]) => Promise<void>; saving: boolean }) {
  const [lender, setLender] = useState("");
  const [purpose, setPurpose] = useState("");
  const [principal, setPrincipal] = useState("");
  const [openingPrincipal, setOpeningPrincipal] = useState("");
  const [emiInput, setEmiInput] = useState("");
  const [rate, setRate] = useState("");
  const [method, setMethod] = useState<LoanInterestMethod>("REDUCING_BALANCE");
  const [tenure, setTenure] = useState("");
  const [startDate, setStartDate] = useState(() => dateInputValue(new Date()));
  const [firstDueDate, setFirstDueDate] = useState(() => dateInputValue(new Date(addLoanMonths(Date.now(), 1))));
  const [accountId, setAccountId] = useState("");
  const [disbursementRecorded, setDisbursementRecorded] = useState(false);
  const [preclosureAllowed, setPreclosureAllowed] = useState(false);
  const [feeType, setFeeType] = useState<LoanFeeType>("NONE");
  const [feeValue, setFeeValue] = useState("");
  const [advanceAllowed, setAdvanceAllowed] = useState(true);
  const [autoDebit, setAutoDebit] = useState(false);
  const [error, setError] = useState("");

  const derivationPrincipal = Number(openingPrincipal || principal);
  const derivedTerms = emiInput.trim() && Number(tenure) > 0 ? inferLoanTermsFromEMI(derivationPrincipal, Number(emiInput), Number(tenure), method, Number(principal) || derivationPrincipal) : undefined;
  const effectiveRate = derivedTerms?.annualInterestRate ?? Number(rate);

  const submit = async () => {
    const principalAmount = Number(principal);
    const openingOutstandingPrincipal = openingPrincipal.trim() ? Number(openingPrincipal) : principalAmount;
    const annualInterestRate = effectiveRate;
    const tenureMonths = Number(tenure);
    const startAt = new Date(`${startDate}T12:00:00`).getTime();
    const firstDueAt = new Date(`${firstDueDate}T12:00:00`).getTime();
    if (
      !lender.trim() ||
      !accountId ||
      !principalAmount ||
      principalAmount <= 0 ||
      !Number.isFinite(openingOutstandingPrincipal) ||
      openingOutstandingPrincipal < 0 ||
      !Number.isFinite(annualInterestRate) ||
      annualInterestRate < 0 ||
      !Number.isInteger(tenureMonths) ||
      tenureMonths < 1 ||
      !Number.isFinite(startAt) ||
      !Number.isFinite(firstDueAt)
    ) {
      setError("Enter the lender, account, principal, rate, remaining tenure and valid dates.");
      return;
    }
    if (emiInput.trim() && !derivedTerms) {
      setError("This EMI does not fit the selected principal, tenure and interest model. Check those values or clear the lender EMI to enter the rate manually.");
      return;
    }
    if (preclosureAllowed && feeType !== "NONE" && (feeValue.trim() === "" || !Number.isFinite(Number(feeValue)) || Number(feeValue) < 0)) {
      setError("Enter a valid preclosure fee.");
      return;
    }
    if (preclosureAllowed && (feeType === "PERCENT" || feeType === "PERCENT_PRINCIPAL") && Number(feeValue) > 100) {
      setError("A percentage fee can't be more than 100%.");
      return;
    }
    setError("");
    try {
    await onCreate({
      lender: lender.trim(),
      purpose: purpose.trim() || undefined,
      principalAmount,
      openingOutstandingPrincipal,
      emiAmount: emiInput.trim() ? Number(emiInput) : undefined,
      annualInterestRate,
      interestMethod: method,
      tenureMonths,
      startDate: startAt,
      firstDueDate: firstDueAt,
      bankAccountId: accountId,
      autoDebit,
      disbursementRecorded,
      preclosureAllowed,
      preclosureFeeType: preclosureAllowed ? feeType : "NONE",
      preclosureFeeValue: preclosureAllowed ? Number(feeValue || 0) : 0,
      advancePaymentAllowed: advanceAllowed,
    });
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not save this loan.");
    }
  };

  return (
    <Sheet
      onClose={onClose}
      title="Add a loan"
      subtitle="EMI and payoff values are estimates based on the model you choose"
      icon={<HandCoins size={20} />}
      tone="emerald"
      size="lg"
      footer={
        <Button block size="lg" loading={saving} onClick={() => void submit()}>
          Save loan
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Lender">
          <Input value={lender} onChange={(event) => setLender(event.target.value)} placeholder="SBI, HDFC…" />
        </Field>
        <Field label="Purpose">
          <Input value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="Home, car…" />
        </Field>
        <Field label="Original principal">
          <Input prefix="₹" value={principal} onChange={(event) => setPrincipal(event.target.value)} type="number" min="1" placeholder="0" />
        </Field>
        <Field label="Current principal">
          <Input prefix="₹" value={openingPrincipal} onChange={(event) => setOpeningPrincipal(event.target.value)} type="number" min="0" placeholder="Same" />
        </Field>
      </div>
      <p className="-mt-1 px-1 text-xs text-zinc-500">Leave current principal blank for a newly started loan.</p>

      <Field label="Interest model">
        <Segmented
          value={method}
          onChange={setMethod}
          options={[
            { value: "REDUCING_BALANCE", label: "Reducing balance" },
            { value: "FLAT_RATE", label: "Flat rate" },
          ]}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Remaining months">
          <Input value={tenure} onChange={(event) => setTenure(event.target.value)} type="number" min="1" step="1" placeholder="60" />
        </Field>
        <Field label={emiInput.trim() ? "Rate (from EMI)" : "Annual rate %"}>
          <Input
            value={derivedTerms ? derivedTerms.annualInterestRate.toFixed(2) : rate}
            onChange={(event) => setRate(event.target.value)}
            readOnly={Boolean(emiInput.trim())}
            type="number"
            min="0"
            step="0.01"
            placeholder={emiInput.trim() ? "—" : "9.5"}
          />
        </Field>
      </div>
      <Field label="EMI from lender (optional)" hint="Enter the lender's EMI and Artha works out the implied rate.">
        <Input prefix="₹" value={emiInput} onChange={(event) => setEmiInput(event.target.value)} type="number" min="0.01" step="0.01" placeholder="0" />
      </Field>
      <AnimatePresence>
        {derivedTerms && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <Notice tone="sky">
              Implied rate <strong>{derivedTerms.annualInterestRate.toFixed(2)}%</strong> · total interest ≈ <strong>{money(derivedTerms.totalInterest)}</strong>. Lender fees, insurance or day-count rules aren't included.
            </Notice>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-3">
        <DateField label="Loan start" value={startDate} onChange={setStartDate} max={dateInputValue(new Date())} />
        <DateField label="Next EMI due" value={firstDueDate} onChange={setFirstDueDate} />
      </div>

      <Field label="Linked bank account">
        <Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">Choose bank account</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </Select>
      </Field>

      <ToggleRow title="Auto-record EMI" description="Records each EMI on its due date, and catches up any missed while Artha was closed. It can't move money at your bank." checked={autoDebit} onChange={setAutoDebit} />
      <ToggleRow title="Add proceeds to bank balance" description="Leave off when the lender pays a dealer or seller directly." checked={disbursementRecorded} onChange={setDisbursementRecorded} />
      <ToggleRow title="Advance payments allowed" checked={advanceAllowed} onChange={setAdvanceAllowed} />
      <ToggleRow title="Preclosure allowed" checked={preclosureAllowed} onChange={setPreclosureAllowed} />
      <AnimatePresence>
        {preclosureAllowed && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="-mx-1 grid grid-cols-[3fr_2fr] gap-3 overflow-hidden px-1 pb-1">
            <Select value={feeType} onChange={(event) => setFeeType(event.target.value as LoanFeeType)}>
              <option value="NONE">No fee</option>
              <option value="PERCENT">% of outstanding</option>
              <option value="PERCENT_PRINCIPAL">% of principal</option>
              <option value="FIXED">Fixed fee</option>
            </Select>
            {feeType !== "NONE" && <Input value={feeValue} onChange={(event) => setFeeValue(event.target.value)} type="number" min="0" step="0.01" placeholder={feeType === "FIXED" ? "Fee ₹" : "Fee %"} />}
          </motion.div>
        )}
      </AnimatePresence>
      {error && <Notice tone="rose">{error}</Notice>}
    </Sheet>
  );
}

function LoanPaymentSettingsModal({
  loan,
  payments,
  accounts,
  onClose,
  onSave,
  saving,
}: {
  loan: Loan;
  payments: LoanPayment[];
  accounts: BankAccount[];
  onClose: () => void;
  onSave: (updates: Pick<Loan, "emiAmount" | "annualInterestRate" | "autoDebit" | "bankAccountId" | "disbursementRecorded">) => Promise<void>;
  saving: boolean;
}) {
  const { emi, remainingEmis } = getLoanSchedule(loan, payments);
  const remainingMonths = Math.max(1, remainingEmis);
  const balancePrincipal = calculateLoanOutstanding(loan, payments);
  const [emiInput, setEmiInput] = useState(emi.toFixed(2));
  const [rateInput, setRateInput] = useState(loan.annualInterestRate.toString());
  const [autoDebit, setAutoDebit] = useState(loan.autoDebit);
  const [accountId, setAccountId] = useState(loan.bankAccountId);
  const [disbursementRecorded, setDisbursementRecorded] = useState(loan.disbursementRecorded);
  const [error, setError] = useState("");
  const derived = inferLoanTermsFromEMI(balancePrincipal, Number(emiInput), remainingMonths, loan.interestMethod, loan.principalAmount);

  const submit = async () => {
    if (!accountId || !Number.isFinite(Number(emiInput)) || Number(emiInput) <= 0) {
      setError("Choose a bank account and enter the lender EMI.");
      return;
    }
    if (emiInput.trim() && !derived) {
      setError("This EMI does not fit the current principal, remaining tenure and interest model.");
      return;
    }
    const nextRate = derived?.annualInterestRate ?? Number(rateInput);
    const accountName = (id: string) => accounts.find((account) => account.id === id)?.name ?? "—";
    const changes = diffChanges([
      { label: "EMI", from: money(emi), to: money(Number(emiInput)) },
      { label: "Interest rate", from: `${loan.annualInterestRate.toFixed(2)}%`, to: `${nextRate.toFixed(2)}%` },
      { label: "Pay from", from: accountName(loan.bankAccountId), to: accountName(accountId) },
      { label: "Auto-debit", from: loan.autoDebit ? "On" : "Off", to: autoDebit ? "On" : "Off" },
      { label: "Loan amount credited", from: loan.disbursementRecorded ? "Yes" : "No", to: disbursementRecorded ? "Yes" : "No" },
    ]);
    if (!changes.length) return onClose();
    if (!(await confirmIdentity({ title: `Update ${loan.lender} loan`, changes }))) return;
    await onSave({ emiAmount: Number(emiInput), annualInterestRate: nextRate, autoDebit, bankAccountId: accountId, disbursementRecorded });
  };

  return (
    <Sheet
      onClose={onClose}
      title="EMI settings"
      subtitle={`${loan.lender} · ${money(balancePrincipal)} left · ${remainingMonths} installments · ${loan.interestMethod === "FLAT_RATE" ? "flat" : "reducing"}`}
      icon={<Settings2 size={20} />}
      footer={
        <Button block size="lg" loading={saving} onClick={() => void submit()}>
          Save settings
        </Button>
      }
    >
      <Field label="EMI from lender">
        <Input prefix="₹" value={emiInput} onChange={(event) => setEmiInput(event.target.value)} type="number" min="0.01" step="0.01" />
      </Field>
      {derived ? (
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-violet-400/20 bg-violet-500/[0.08] p-4">
          <Stat label="Implied rate" value={`${derived.annualInterestRate.toFixed(2)}%`} tone="violet" />
          <Stat label="Interest left" value={money(derived.totalInterest)} tone="violet" />
        </div>
      ) : (
        <Field label="Annual rate %">
          <Input value={rateInput} onChange={(event) => setRateInput(event.target.value)} type="number" min="0" step="0.01" />
        </Field>
      )}
      <Field label="EMI payment account">
        <Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </Select>
      </Field>
      <ToggleRow title="Add proceeds to bank balance" description="Turn off if the lender paid a seller directly. Changes the recorded disbursement." checked={disbursementRecorded} onChange={setDisbursementRecorded} />
      <ToggleRow title="Auto-record EMI on due date" description="Records each EMI on its due date, catching up any missed while Artha was closed. EMIs already overdue when you switch this on are left for you to record." checked={autoDebit} onChange={setAutoDebit} />
      {error && <Notice tone="rose">{error}</Notice>}
    </Sheet>
  );
}
