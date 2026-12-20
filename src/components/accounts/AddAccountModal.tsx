import { useRef, useState } from "react";
import { Landmark } from "lucide-react";
import { addAccount } from "../../services/accountService";
import { useFinanceStore } from "../../store/useFinanceStore";
import Sheet from "../ui/Sheet";
import Monogram from "../ui/Monogram";
import { Button, Field, Input } from "../ui/primitives";

export default function AddAccountModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const refresh = useFinanceStore((s) => s.refresh);

  const handleAdd = async () => {
    // Ignore repeat Enter presses / taps while the first save is still running.
    if (!name.trim() || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await addAccount(name.trim());
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    refresh();
    onClose();
  };

  return (
    <Sheet
      onClose={onClose}
      title="New bank account"
      subtitle="Track its balance from every transaction"
      icon={<Landmark size={20} />}
      footer={
        <Button block size="lg" disabled={!name.trim()} loading={saving} onClick={() => void handleAdd()}>
          Add account
        </Button>
      }
    >
      <div className="flex items-center justify-center py-4">
        <Monogram name={name || "New Bank"} size="lg" />
      </div>
      <Field label="Account name" hint="Starts at ₹0. Use Add on the account to record its opening balance.">
        <Input autoFocus placeholder="e.g. HDFC Savings" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void handleAdd()} />
      </Field>
    </Sheet>
  );
}
