import { useCallback, useEffect, useState } from "react";
import { Landmark, Plus } from "lucide-react";
import type { BankAccount } from "../db/db";
import { getAccounts } from "../services/accountService";
import { getTransactions } from "../services/transactionService";
import { calculateBalance } from "../utils/calculations";
import AccountCard from "../components/accounts/AccountCard";
import AddAccountModal from "../components/accounts/AddAccountModal";
import { useFinanceStore } from "../store/useFinanceStore";
import AnimatedNumber from "../components/ui/AnimatedNumber";
import { Button, Card, EmptyState, Notice, PageHeader, Stagger } from "../components/ui/primitives";
import { formatINR } from "../components/ui/format";
import { paletteFor } from "../components/ui/Monogram";

export default function Accounts() {
  const [accounts, setAccounts] = useState<(BankAccount & { balance: number })[]>([]);
  const [totalBalance, setTotalBalance] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const refreshKey = useFinanceStore((s) => s.refreshKey);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  useEffect(() => {
    const load = async () => {
      const [accs, txns] = await Promise.all([getAccounts(), getTransactions()]);
      const withBalances = accs.map((acc) => ({ ...acc, balance: calculateBalance(txns, acc.id) }));
      setAccounts(withBalances);
      setTotalBalance(withBalances.reduce((sum, acc) => sum + acc.balance, 0));
    };
    void load();
  }, [refreshKey]);

  const negativeAccounts = accounts.filter((acc) => acc.balance < 0);
  const positiveTotal = accounts.reduce((sum, acc) => sum + Math.max(0, acc.balance), 0);

  return (
    <Stagger className="space-y-5">
      <PageHeader
        eyebrow="Your banks"
        title="Accounts"
        action={
          <Button size="sm" icon={<Plus size={15} />} onClick={() => setShowModal(true)}>
            Add
          </Button>
        }
      />

      {accounts.length > 0 && (
        <Card glow="violet" className="!p-6">
          <p className="text-sm text-zinc-400">Total balance</p>
          <p className="mt-2 text-[38px] font-semibold leading-none tracking-[-0.03em] text-gradient">
            <AnimatedNumber value={totalBalance} format={fmt} />
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            Across {accounts.length} account{accounts.length === 1 ? "" : "s"}
          </p>
          {positiveTotal > 0 && (
            <div className="mt-5 flex h-2 w-full gap-1 overflow-hidden rounded-full">
              {accounts
                .filter((acc) => acc.balance > 0)
                .map((acc) => (
                  <div
                    key={acc.id}
                    title={acc.name}
                    className={`h-full rounded-full bg-gradient-to-r ${paletteFor(acc.name)} transition-all duration-700`}
                    style={{ width: `${(acc.balance / positiveTotal) * 100}%` }}
                  />
                ))}
            </div>
          )}
        </Card>
      )}

      {negativeAccounts.length > 0 && (
        <Notice tone="rose" title="Bank balance below zero">
          {negativeAccounts.map((account) => `${account.name}: ${formatINR(account.balance)}`).join(" · ")}. Check the history or remove the records that caused it.
        </Notice>
      )}

      {accounts.map((acc) => (
        <AccountCard key={acc.id} id={acc.id} name={acc.name} balance={acc.balance} share={positiveTotal ? (Math.max(0, acc.balance) / positiveTotal) * 100 : 0} />
      ))}

      {accounts.length === 0 && (
        <EmptyState
          icon={<Landmark size={26} />}
          title="No accounts yet"
          description="Add your first bank account to start tracking balances."
          action={
            <Button icon={<Plus size={16} />} onClick={() => setShowModal(true)}>
              Add account
            </Button>
          }
        />
      )}

      {showModal && <AddAccountModal onClose={() => setShowModal(false)} />}
    </Stagger>
  );
}
