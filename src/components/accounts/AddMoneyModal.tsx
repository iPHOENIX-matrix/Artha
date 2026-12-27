import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDownLeft } from "lucide-react";
import { addTransaction } from "../../services/transactionService";
import { useFinanceStore } from "../../store/useFinanceStore";
import Sheet from "../ui/Sheet";
import { AmountInput, Button, Input, Notice } from "../ui/primitives";

const sources = ["Salary", "Freelance", "Business", "Gift", "Refund", "Interest", "Cashback"];

export default function AddMoneyModal({
  accountId,
  accountName,
  onClose,
  defaultType,
}: {
  accountId: string;
  accountName?: string;
  onClose: () => void;
  defaultType: "INCOME";
}) {
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // An error is about what was entered: clear it as soon as the input changes.
  useEffect(() => setError(""), [amount]);
  const refresh = useFinanceStore((s) => s.refresh);

  const handleSubmit = async () => {
    setError("");
    if (!amount || !(Number(amount) > 0)) {
      setError("Enter an amount greater than zero.");
      return;
    }
    setSaving(true);
    try {
      await addTransaction({ type: defaultType, amount: Number(amount), category: source || "General", bankAccountId: accountId });
      refresh();
      onClose();
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Could not add money.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      onClose={onClose}
      title="Add money"
      subtitle={accountName ? `Into ${accountName}` : "Record money coming in"}
      icon={<ArrowDownLeft size={20} />}
      tone="emerald"
      footer={
        <Button variant="success" block size="lg" loading={saving} onClick={() => void handleSubmit()}>
          Add money
        </Button>
      }
    >
      <AmountInput value={amount} onChange={setAmount} tone="emerald" />
      <div className="flex flex-wrap gap-2">
        {sources.map((label) => {
          const active = source === label;
          return (
            <motion.button
              key={label}
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setSource(active ? "" : label)}
              className={`rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
                active ? "border-emerald-400/50 bg-emerald-500/20 text-white" : "border-white/[0.07] bg-white/[0.04] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {label}
            </motion.button>
          );
        })}
      </div>
      <Input placeholder="Or type a source" value={source} onChange={(e) => setSource(e.target.value)} />
      {error && <Notice tone="rose">{error}</Notice>}
    </Sheet>
  );
}
