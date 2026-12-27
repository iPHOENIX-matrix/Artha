import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { WalletCards, CreditCard as CardIcon, BadgeCheck, Utensils, Car, ShoppingBag, Receipt, Fuel, HeartPulse, Plane, Clapperboard } from "lucide-react";
import { addTransaction, getTransactions } from "../../services/transactionService";
import { getAccounts, getCreditCards } from "../../services/accountService";
import { useFinanceStore } from "../../store/useFinanceStore";
import { calculateBalance } from "../../utils/calculations";
import { calculateCreditUsed } from "../../utils/creditCalculations";
import type { BankAccount, CreditCard, Transaction } from "../../db/db";
import Sheet from "../ui/Sheet";
import { AmountInput, Button, Field, Input, Notice, Segmented, Select } from "../ui/primitives";
import { formatINR } from "../ui/format";

type Mode = "BANK" | "CREDIT_SPEND" | "CREDIT_REPAY";

const quickCategories = [
  { label: "Food", icon: Utensils },
  { label: "Shopping", icon: ShoppingBag },
  { label: "Bills", icon: Receipt },
  { label: "Fuel", icon: Fuel },
  { label: "Travel", icon: Plane },
  { label: "Transport", icon: Car },
  { label: "Health", icon: HeartPulse },
  { label: "Fun", icon: Clapperboard },
];

const isRepayMode = (mode: string) => mode === "CREDIT_REPAY";

export default function SpendModal({
  onClose,
  initialMode = "BANK",
  modeLocked = false,
}: {
  onClose: () => void;
  initialMode?: Mode;
  modeLocked?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [repaymentAccountId, setRepaymentAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // An error is about what was entered: clear it as soon as the input changes.
  useEffect(() => setError(""), [mode, selectedId, repaymentAccountId, amount]);

  const refresh = useFinanceStore((s) => s.refresh);

  useEffect(() => {
    getAccounts().then(setAccounts);
    getCreditCards(true).then(setCards);
    getTransactions().then(setTransactions);
  }, []);

  const balances = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, calculateBalance(transactions, a.id)])), [accounts, transactions]);
  const cardDues = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, calculateCreditUsed(transactions, c.id)])), [cards, transactions]);

  const handleSubmit = async () => {
    setError("");
    if (!selectedId || !amount) {
      setError(mode === "BANK" ? "Choose a bank account and enter an amount." : "Choose a card and enter an amount.");
      return;
    }
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0 || !Number.isFinite(numericAmount)) {
      setError("Enter an amount greater than zero.");
      return;
    }
    const debitAccountId = mode === "BANK" ? selectedId : mode === "CREDIT_REPAY" ? repaymentAccountId : "";
    if (mode === "CREDIT_REPAY" && !repaymentAccountId) {
      setError("Choose the bank account used for this repayment.");
      return;
    }
    if (debitAccountId) {
      const currentBalance = calculateBalance(await getTransactions(), debitAccountId);
      if (numericAmount > currentBalance) {
        const bankName = accounts.find((account) => account.id === debitAccountId)?.name ?? "Selected account";
        setError(`${bankName} has ${formatINR(currentBalance)}. This payment would make its balance negative.`);
        return;
      }
    }

    setSaving(true);
    try {
      if (mode === "BANK") {
        await addTransaction({ type: "EXPENSE", amount: numericAmount, category, bankAccountId: selectedId });
      }
      if (mode === "CREDIT_SPEND") {
        await addTransaction({ type: "CREDIT_SPEND", amount: numericAmount, category, creditCardId: selectedId });
      }
      if (mode === "CREDIT_REPAY") {
        await addTransaction({
          type: "CREDIT_REPAY",
          amount: numericAmount,
          category: category || "Repayment",
          creditCardId: selectedId,
          bankAccountId: repaymentAccountId,
        });
      }
      refresh();
      onClose();
    } catch (transactionError) {
      setError(transactionError instanceof Error ? transactionError.message : "Could not save this transaction.");
    } finally {
      setSaving(false);
    }
  };

  // Spends go on open cards only; a closed card that still has dues can still be repaid.
  const list = mode === "BANK" ? accounts : cards.filter((c) => c.status !== "CLOSED" || (isRepayMode(mode) && (cardDues[c.id] ?? 0) > 0));
  const isRepay = mode === "CREDIT_REPAY";
  const tone = isRepay ? "emerald" : mode === "CREDIT_SPEND" ? "amber" : "rose";

  return (
    <Sheet
      onClose={onClose}
      title={isRepay ? "Repay a card" : "Record a spend"}
      subtitle={isRepay ? "Clear dues from a bank account" : "Log money going out"}
      icon={isRepay ? <BadgeCheck size={20} /> : <WalletCards size={20} />}
      tone={tone}
      footer={
        <Button variant={isRepay ? "success" : "primary"} block size="lg" loading={saving} onClick={() => void handleSubmit()}>
          {isRepay ? "Repay now" : "Save spend"}
        </Button>
      }
    >
      {!modeLocked && (
        <Segmented
          value={mode}
          onChange={(value) => {
            setMode(value);
            setSelectedId("");
            setCategory("");
            setError("");
          }}
          options={[
            { value: "BANK", label: "From bank" },
            { value: "CREDIT_SPEND", label: "On card" },
          ]}
        />
      )}

      <AmountInput value={amount} onChange={setAmount} tone={tone} />

      <Field label={mode === "BANK" ? "Pay from" : "Card"}>
        <Select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
          <option value="">{mode === "BANK" ? "Choose bank account" : "Choose credit card"}</option>
          {list.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}{"status" in item && item.status === "CLOSED" ? " (closed)" : ""} · {mode === "BANK" ? formatINR(balances[item.id] ?? 0) : `${formatINR(cardDues[item.id] ?? 0)} due`}
            </option>
          ))}
        </Select>
      </Field>

      <AnimatePresence initial={false}>
        {isRepay && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <Field label="Paid from bank">
              <Select value={repaymentAccountId} onChange={(event) => setRepaymentAccountId(event.target.value)}>
                <option value="">Choose bank account</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {formatINR(balances[account.id] ?? 0)}
                  </option>
                ))}
              </Select>
            </Field>
            {selectedId && (cardDues[selectedId] ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => setAmount(String(Math.round((cardDues[selectedId] ?? 0) * 100) / 100))}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300"
              >
                <CardIcon size={12} /> Pay full due · {formatINR(cardDues[selectedId] ?? 0)}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {!isRepay && (
        <div>
          <p className="mb-2 px-1 text-[13px] font-medium text-zinc-400">Category</p>
          <div className="flex flex-wrap gap-2">
            {quickCategories.map(({ label, icon: Icon }) => {
              const active = category === label;
              return (
                <motion.button
                  key={label}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setCategory(active ? "" : label)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors ${
                    active ? "border-violet-400/50 bg-violet-500/20 text-white" : "border-white/[0.07] bg-white/[0.04] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Icon size={13} /> {label}
                </motion.button>
              );
            })}
          </div>
        </div>
      )}

      <Input
        placeholder={isRepay ? "Repayment note (optional)" : "Or type a category / note"}
        value={category}
        onChange={(e) => setCategory(e.target.value)}
      />

      {error && <Notice tone="rose">{error}</Notice>}
    </Sheet>
  );
}
