import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Landmark, Sparkles } from "lucide-react";
import { getAccounts } from "../../services/accountService";
import { createFD } from "../../services/fdService";
import { useFinanceStore } from "../../store/useFinanceStore";
import { calculateFDMaturityValue, type CompoundingFrequency } from "../../utils/fdCalculations";
import { getTransactions } from "../../services/transactionService";
import { calculateBalance } from "../../utils/calculations";
import type { BankAccount, Transaction } from "../../db/db";
import Sheet from "../ui/Sheet";
import { AmountInput, Button, Field, Input, Notice, Select, ToggleRow } from "../ui/primitives";
import { formatINR, parseDateInput } from "../ui/format";
import DateField, { daysFromToday } from "../ui/DateField";
import { addLoanMonths } from "../../utils/loanCalculations";

const toDateInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const tenures = [
  { label: "6M", months: 6 },
  { label: "1Y", months: 12 },
  { label: "2Y", months: 24 },
  { label: "3Y", months: 36 },
  { label: "5Y", months: 60 },
];

export default function FDModal({ onClose }: { onClose: () => void }) {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [maturityDate, setMaturityDate] = useState("");
  const [deductFromBank, setDeductFromBank] = useState(true);
  const [interestRate, setInterestRate] = useState("");
  const [compoundingFrequency, setCompoundingFrequency] = useState<CompoundingFrequency>("QUARTERLY");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // An error is about what was entered: clear it as soon as the input changes.
  useEffect(() => setError(""), [accountId, amount, maturityDate, interestRate, deductFromBank]);

  const refresh = useFinanceStore((s) => s.refresh);

  useEffect(() => {
    getAccounts().then(setAccounts);
    getTransactions().then(setTransactions);
  }, []);

  const balances = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, calculateBalance(transactions, a.id)])), [accounts, transactions]);

  const preview =
    amount && interestRate && maturityDate && Number(amount) > 0 && Number(interestRate) >= 0
      ? calculateFDMaturityValue(Number(amount), Number(interestRate), Date.now(), parseDateInput(maturityDate), compoundingFrequency)
      : null;

  const handleCreate = async () => {
    setError("");
    if (!accountId || !amount || !maturityDate || !interestRate) {
      setError("Complete the account, amount, rate and maturity date.");
      return;
    }
    const principal = Number(amount);
    const rate = Number(interestRate);
    const maturity = parseDateInput(maturityDate);
    if (!Number.isFinite(principal) || principal <= 0 || !Number.isFinite(rate) || rate < 0 || maturity <= Date.now()) {
      setError("Enter a valid amount, rate and future maturity date.");
      return;
    }
    if (deductFromBank) {
      const balance = calculateBalance(await getTransactions(), accountId);
      if (principal > balance) {
        const bankName = accounts.find((account) => account.id === accountId)?.name ?? "Selected account";
        setError(`${bankName} has ${formatINR(balance)}. This FD would make its balance negative.`);
        return;
      }
    }
    setSaving(true);
    try {
      await createFD({ bankAccountId: accountId, amount: principal, maturityDate: maturity, deductFromBank, annualInterestRate: rate, compoundingFrequency });
      refresh();
      onClose();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not create this FD.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      onClose={onClose}
      title="Book a fixed deposit"
      icon={<Landmark size={20} />}
      footer={
        <Button block size="lg" loading={saving} onClick={() => void handleCreate()}>
          Create FD
        </Button>
      }
    >
      <AmountInput value={amount} onChange={setAmount} />

      <Field label="Bank">
        <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Choose account</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · {formatINR(balances[a.id] ?? 0)}
            </option>
          ))}
        </Select>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Annual rate %">
          <Input type="number" min="0" step="0.01" placeholder="7.10" value={interestRate} onChange={(e) => setInterestRate(e.target.value)} />
        </Field>
        <Field label="Compounding">
          <Select value={compoundingFrequency} onChange={(e) => setCompoundingFrequency(e.target.value as CompoundingFrequency)}>
            <option value="QUARTERLY">Quarterly</option>
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
            <option value="SIMPLE">Simple</option>
          </Select>
        </Field>
      </div>

      <div>
        <span className="mb-1.5 block px-1 text-[13px] font-medium text-zinc-400">Matures on</span>
        <div className="mb-2 grid grid-cols-5 gap-2">
          {tenures.map((tenure) => {
            const value = toDateInput(new Date(addLoanMonths(Date.now(), tenure.months)));
            const active = maturityDate === value;
            return (
              <button
                type="button"
                key={tenure.label}
                onClick={() => setMaturityDate(value)}
                className={`rounded-xl border py-2 text-xs font-medium transition-colors ${active ? "border-violet-400/50 bg-violet-500/20 text-white" : "border-white/[0.07] bg-white/[0.04] text-zinc-400"}`}
              >
                {tenure.label}
              </button>
            );
          })}
        </div>
        <DateField value={maturityDate} onChange={setMaturityDate} min={daysFromToday(1)} placeholder="Or pick an exact date" />
      </div>

      <AnimatePresence>
        {preview !== null && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            className="relative overflow-hidden rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/[0.12] to-teal-500/[0.04] p-4"
          >
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
              <Sparkles size={13} /> Estimated at maturity
            </p>
            <p className="num mt-1 text-2xl font-semibold text-white">{formatINR(preview)}</p>
            <p className="num mt-0.5 text-xs text-emerald-200/80">+{formatINR(preview - Number(amount))} interest</p>
            <p className="mt-2 text-[11px] text-zinc-500">Your bank's tax, day-count and early-closure rules may differ.</p>
          </motion.div>
        )}
      </AnimatePresence>

      <ToggleRow title="Deduct from selected bank" description="Records the FD amount as leaving the bank balance." checked={deductFromBank} onChange={setDeductFromBank} />

      {error && <Notice tone="rose">{error}</Notice>}
    </Sheet>
  );
}
