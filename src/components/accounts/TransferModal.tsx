import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, Repeat } from "lucide-react";
import { getAccounts } from "../../services/accountService";
import { getTransactions, transferMoney } from "../../services/transactionService";
import { useFinanceStore } from "../../store/useFinanceStore";
import { calculateBalance } from "../../utils/calculations";
import type { BankAccount, Transaction } from "../../db/db";
import Sheet from "../ui/Sheet";
import { AmountInput, Button, Field, Notice, Select } from "../ui/primitives";
import { formatINR } from "../ui/format";

export default function TransferModal({ onClose }: { onClose: () => void }) {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // An error is about what was entered: clear it as soon as the input changes.
  useEffect(() => setError(""), [from, to, amount]);

  const refresh = useFinanceStore((s) => s.refresh);

  useEffect(() => {
    getAccounts().then(setAccounts);
    getTransactions().then(setTransactions);
  }, []);

  const balances = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, calculateBalance(transactions, a.id)])), [accounts, transactions]);

  const handleTransfer = async () => {
    setError("");
    const value = Number(amount);
    if (!from || !to || !Number.isFinite(value) || value <= 0 || from === to) {
      setError("Choose two different accounts and enter an amount greater than zero.");
      return;
    }
    const balance = calculateBalance(await getTransactions(), from);
    if (value > balance) {
      const accountName = accounts.find((account) => account.id === from)?.name ?? "Source account";
      setError(`${accountName} has ${formatINR(balance)}. This transfer would make its balance negative.`);
      return;
    }
    setSaving(true);
    try {
      await transferMoney(from, to, value);
      refresh();
      onClose();
    } catch (transferError) {
      setError(transferError instanceof Error ? transferError.message : "Could not transfer money.");
    } finally {
      setSaving(false);
    }
  };

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  return (
    <Sheet
      onClose={onClose}
      title="Move money"
      subtitle="Between your own accounts"
      icon={<Repeat size={20} />}
      tone="sky"
      footer={
        <Button block size="lg" loading={saving} onClick={() => void handleTransfer()}>
          Transfer
        </Button>
      }
    >
      <AmountInput value={amount} onChange={setAmount} tone="sky" />

      <div className="relative space-y-2">
        <Field label="From">
          <Select value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">Choose account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {formatINR(balances[a.id] ?? 0)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-center">
          <motion.button
            type="button"
            onClick={swap}
            whileTap={{ rotate: 180, scale: 0.9 }}
            aria-label="Swap accounts"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-ink-700 text-sky-300 shadow-lg"
          >
            <ArrowDown size={16} />
          </motion.button>
        </div>
        <Field label="To">
          <Select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Choose account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id} disabled={a.id === from}>
                {a.name} · {formatINR(balances[a.id] ?? 0)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {error && <Notice tone="rose">{error}</Notice>}
    </Sheet>
  );
}
