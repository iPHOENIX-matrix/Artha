import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import AddMoneyModal from "./AddMoneyModal";
import AnimatedNumber from "../ui/AnimatedNumber";
import Monogram from "../ui/Monogram";
import { Button, Card, Notice, Progress } from "../ui/primitives";
import { formatINR } from "../ui/format";

export default function AccountCard({ id, name, balance, share }: { id: string; name: string; balance: number; share: number }) {
  const [showModal, setShowModal] = useState(false);
  const fmt = useCallback((value: number) => formatINR(value, 0), []);

  return (
    <>
      <Card interactive={false} className="space-y-4">
        <div className="flex items-center gap-3.5">
          <Monogram name={name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium text-zinc-100">{name}</p>
            <p className="text-xs text-zinc-500">{Math.round(share)}% of your bank money</p>
          </div>
          <Button variant="secondary" size="sm" icon={<Plus size={14} />} onClick={() => setShowModal(true)}>
            Add
          </Button>
        </div>
        <p className={`text-[28px] font-semibold tracking-tight ${balance < 0 ? "text-rose-300" : "text-white"}`}>
          <AnimatedNumber value={balance} format={fmt} />
        </p>
        <Progress value={share} tone="violet" height="h-1.5" />
        {balance < 0 && <Notice tone="rose">This account is below zero. Review its transaction history.</Notice>}
      </Card>

      {showModal && <AddMoneyModal accountId={id} accountName={name} onClose={() => setShowModal(false)} defaultType="INCOME" />}
    </>
  );
}
