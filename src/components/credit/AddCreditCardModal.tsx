import { useState } from "react";
import { CreditCard as CardIcon } from "lucide-react";
import { addCreditCard } from "../../services/accountService";
import { useFinanceStore } from "../../store/useFinanceStore";
import Sheet from "../ui/Sheet";
import CardFace from "./CardFace";
import { Button, Field, Input } from "../ui/primitives";
import { formatCompactINR } from "../ui/format";

export default function AddCreditCardModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [limit, setLimit] = useState("");
  const [saving, setSaving] = useState(false);
  const refresh = useFinanceStore((s) => s.refresh);

  const valid = name.trim() && Number(limit) > 0;

  const handleAdd = async () => {
    if (!valid) return;
    setSaving(true);
    await addCreditCard({ name: name.trim(), totalLimit: Number(limit) });
    setSaving(false);
    refresh();
    onClose();
  };

  return (
    <Sheet
      onClose={onClose}
      title="Add a credit card"
      icon={<CardIcon size={20} />}
      footer={
        <Button block size="lg" disabled={!valid} loading={saving} onClick={() => void handleAdd()}>
          Add card
        </Button>
      }
    >
      <div className="mx-auto w-full max-w-[300px] py-2">
        <CardFace
          name={name || "Your card"}
          seed={name || "preview"}
          footer={
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/60">Limit</p>
              <p className="num mt-0.5 text-xl font-semibold">{Number(limit) > 0 ? formatCompactINR(Number(limit)) : "₹—"}</p>
            </div>
          }
        />
      </div>
      <Field label="Card name">
        <Input autoFocus placeholder="e.g. HDFC Regalia" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Credit limit">
        <Input prefix="₹" type="number" inputMode="decimal" placeholder="200000" value={limit} onChange={(e) => setLimit(e.target.value)} />
      </Field>
    </Sheet>
  );
}
