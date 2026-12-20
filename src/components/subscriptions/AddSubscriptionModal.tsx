import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CreditCard as CardIcon, Landmark, Lock, Pencil } from "lucide-react";
import { addSubscription, editSubscription } from "../../services/subscriptionService";
import { confirmIdentity, diffChanges } from "../../security/confirmIdentity";
import DateField, { daysFromToday, monthsFromToday } from "../ui/DateField";
import { useFinanceStore } from "../../store/useFinanceStore";
import { getAccounts, getCreditCards } from "../../services/accountService";
import type { BankAccount, CreditCard, Subscription } from "../../db/db";
import Sheet from "../ui/Sheet";
import Monogram from "../ui/Monogram";
import { formatDate, formatINR, parseDateInput, toDateInput } from "../ui/format";
import { AmountInput, Button, ChoiceGrid, Input, Notice, Segmented, Select, ToggleRow } from "../ui/primitives";

const popular = ["Netflix", "Spotify", "YouTube Premium", "Prime Video", "Hotstar", "iCloud", "Gym", "ChatGPT"];

const CYCLE_LABEL: Record<Subscription["billingCycle"], string> = { MONTHLY: "Monthly", QUARTERLY: "Quarterly", YEARLY: "Yearly" };

/** Add a subscription, or edit one when `existing` is passed (edits need PIN/biometric confirmation). */
export default function AddSubscriptionModal({ onClose, existing }: { onClose: () => void; existing?: Subscription }) {
  const isEdit = Boolean(existing);
  const [name, setName] = useState(existing?.name ?? "");
  const [amount, setAmount] = useState(existing ? String(existing.amount) : "");
  const [cycle, setCycle] = useState<Subscription["billingCycle"]>(existing?.billingCycle ?? "MONTHLY");
  const [renewalDate, setRenewalDate] = useState(existing ? toDateInput(existing.renewalDate) : "");
  const [autoDebit, setAutoDebit] = useState(existing?.autoDebit ?? true);
  const [paymentSource, setPaymentSource] = useState<"BANK" | "CREDIT">(existing?.paymentSource === "BANK" ? "BANK" : "CREDIT");
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [selectedAccount, setSelectedAccount] = useState(existing?.bankAccountId ?? "");
  const [selectedCard, setSelectedCard] = useState(existing?.creditCardId ?? "");
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const refresh = useFinanceStore((s) => s.refresh);

  useEffect(() => {
    const load = async () => {
      setAccounts(await getAccounts());
      setCards(await getCreditCards());
    };
    void load();
  }, []);

  const sourceLabel = (auto: boolean, source: string | undefined, bankId?: string, cardId?: string) =>
    !auto ? "Manual" : source === "BANK" ? accounts.find((a) => a.id === bankId)?.name ?? "Bank" : cards.find((c) => c.id === cardId)?.name ?? "Card";
  const changes = existing
    ? diffChanges([
        { label: "Name", from: existing.name, to: name.trim() },
        { label: "Amount", from: formatINR(existing.amount), to: formatINR(Number(amount) || 0) },
        { label: "Billing", from: CYCLE_LABEL[existing.billingCycle], to: CYCLE_LABEL[cycle] },
        { label: "Next renewal", from: formatDate(existing.renewalDate), to: renewalDate ? formatDate(parseDateInput(renewalDate)) : "—" },
        {
          label: "Paid with",
          from: sourceLabel(existing.autoDebit, existing.paymentSource, existing.bankAccountId, existing.creditCardId),
          to: sourceLabel(autoDebit, paymentSource, selectedAccount, selectedCard),
        },
      ])
    : [];
  const dirty = isEdit ? changes.length > 0 : Boolean(name || amount || renewalDate);
  const requestClose = () => (dirty ? setShowCancelConfirm(true) : onClose());

  const handleSave = async () => {
    setError("");
    if (!name.trim() || !amount || !renewalDate) {
      setError("Fill in the name, amount and next renewal date.");
      return;
    }
    if (!(Number(amount) > 0)) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (autoDebit && ((paymentSource === "BANK" && !selectedAccount) || (paymentSource === "CREDIT" && !selectedCard))) {
      setError(`Choose the ${paymentSource === "BANK" ? "bank account" : "card"} to auto-debit.`);
      return;
    }
    const data = {
      name: name.trim(),
      amount: Number(amount),
      billingCycle: cycle,
      renewalDate: parseDateInput(renewalDate),
      autoDebit,
      paymentSource: autoDebit ? paymentSource : undefined,
      bankAccountId: autoDebit && paymentSource === "BANK" ? selectedAccount : undefined,
      creditCardId: autoDebit && paymentSource === "CREDIT" ? selectedCard : undefined,
    };
    if (existing) {
      if (!changes.length) return onClose();
      if (!(await confirmIdentity({ title: `Update ${existing.name}`, changes }))) return;
    }
    setSaving(true);
    try {
      if (existing) await editSubscription(existing.id, data);
      else await addSubscription(data);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this subscription.");
      setSaving(false);
      return;
    }
    setSaving(false);
    refresh();
    onClose();
  };

  return (
    <>
      <Sheet
        onClose={requestClose}
        title={isEdit ? `Edit ${existing?.name}` : "New subscription"}
        subtitle={isEdit ? "You'll confirm with your PIN or biometrics" : undefined}
        icon={isEdit ? <Pencil size={18} /> : <Bell size={20} />}
        tone="rose"
        footer={
          <Button block size="lg" loading={saving} disabled={isEdit && !changes.length} icon={isEdit && changes.length ? <Lock size={15} /> : undefined} onClick={() => void handleSave()}>
            {isEdit ? (changes.length ? `Save ${changes.length} change${changes.length === 1 ? "" : "s"}` : "No changes yet") : "Save subscription"}
          </Button>
        }
      >
        <div className="flex items-center gap-3">
          <Monogram name={name || "New"} size="lg" />
          <Input autoFocus={!isEdit} placeholder="Subscription name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {!isEdit && <div className="flex flex-wrap gap-1.5">
          {popular.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => setName(label)}
              className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${name === label ? "border-rose-400/50 bg-rose-500/20 text-white" : "border-white/[0.07] bg-white/[0.03] text-zinc-400 hover:text-zinc-200"}`}
            >
              {label}
            </button>
          ))}
        </div>}

        <AmountInput value={amount} onChange={setAmount} autoFocus={false} tone="rose" />

        <Segmented
          value={cycle}
          onChange={setCycle}
          options={[
            { value: "MONTHLY", label: "Monthly" },
            { value: "QUARTERLY", label: "Quarterly" },
            { value: "YEARLY", label: "Yearly" },
          ]}
        />

        <DateField
          label="Next renewal"
          value={renewalDate}
          onChange={setRenewalDate}
          presets={[
            { label: "Tomorrow", value: daysFromToday(1) },
            { label: "In a week", value: daysFromToday(7) },
            { label: "In a month", value: monthsFromToday(1) },
          ]}
        />

        <ToggleRow title="Auto-debit" description="Artha records the payment automatically on each renewal." checked={autoDebit} onChange={setAutoDebit} />

        <AnimatePresence initial={false}>
          {autoDebit && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-3 overflow-hidden">
              <ChoiceGrid
                value={paymentSource}
                onChange={setPaymentSource}
                options={[
                  { value: "CREDIT", label: "Credit card", icon: <CardIcon size={18} /> },
                  { value: "BANK", label: "Bank account", icon: <Landmark size={18} /> },
                ]}
              />
              {paymentSource === "BANK" ? (
                <Select value={selectedAccount} onChange={(e) => setSelectedAccount(e.target.value)}>
                  <option value="">Choose bank</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <Select value={selectedCard} onChange={(e) => setSelectedCard(e.target.value)}>
                  <option value="">Choose card</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {error && <Notice tone="rose">{error}</Notice>}
      </Sheet>

      {showCancelConfirm && (
        <Sheet
          onClose={() => setShowCancelConfirm(false)}
          title="Discard changes?"
          subtitle={isEdit ? "Your edits won't be saved." : "What you've entered will be lost."}
          tone="amber"
          size="sm"
          footer={
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => setShowCancelConfirm(false)}>
                Keep editing
              </Button>
              <Button variant="danger" onClick={onClose}>
                Discard
              </Button>
            </div>
          }
        />
      )}
    </>
  );
}
