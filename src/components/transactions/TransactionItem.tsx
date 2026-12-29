import { useState } from "react";
import { db, type CardEmi } from "../../db/db";
import EmiDetailSheet from "../emi/EmiDetailSheet";
import { motion } from "framer-motion";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  CreditCard as CardIcon,
  BadgeCheck,
  Landmark,
  HandCoins,
  Banknote,
  Trash2,
  Info,
  CalendarRange,
} from "lucide-react";
import type { BankAccount, CreditCard, Transaction, TransactionType } from "../../db/db";
import { deleteTransaction, managedBy } from "../../services/transactionService";
import { useFinanceStore } from "../../store/useFinanceStore";
import Sheet from "../ui/Sheet";
import { Button, KeyValue, Notice, rise } from "../ui/primitives";
import { formatDate, formatINR, formatTime } from "../ui/format";

const typeMeta: Record<TransactionType, { icon: typeof ArrowUpRight; tint: string; sign: "+" | "−" | ""; label: string }> = {
  INCOME: { icon: ArrowDownLeft, tint: "from-emerald-400/25 to-emerald-500/5 text-emerald-300", sign: "+", label: "Money in" },
  EXPENSE: { icon: ArrowUpRight, tint: "from-rose-400/25 to-rose-500/5 text-rose-300", sign: "−", label: "Bank spend" },
  TRANSFER: { icon: ArrowLeftRight, tint: "from-sky-400/25 to-sky-500/5 text-sky-300", sign: "", label: "Transfer" },
  CREDIT_SPEND: { icon: CardIcon, tint: "from-orange-400/25 to-orange-500/5 text-orange-300", sign: "−", label: "Card spend" },
  CREDIT_REPAY: { icon: BadgeCheck, tint: "from-teal-400/25 to-teal-500/5 text-teal-300", sign: "−", label: "Card repayment" },
  FD_BOOKED: { icon: Landmark, tint: "from-violet-400/25 to-violet-500/5 text-violet-300", sign: "", label: "FD booked" },
  LOAN_DISBURSEMENT: { icon: Banknote, tint: "from-emerald-400/25 to-teal-500/5 text-emerald-300", sign: "+", label: "Loan received" },
  LOAN_PAYMENT: { icon: HandCoins, tint: "from-amber-400/25 to-amber-500/5 text-amber-300", sign: "−", label: "Loan payment" },
};

export default function TransactionItem({
  t,
  accounts,
  cards,
  showDate = false,
}: {
  t: Transaction;
  accounts: BankAccount[];
  cards: CreditCard[];
  showDate?: boolean;
}) {
  const refresh = useFinanceStore((s) => s.refresh);
  const [open, setOpen] = useState(false);
  const [deleteWarning, setDeleteWarning] = useState("");
  const [deleting, setDeleting] = useState(false);

  const bankName = (id?: string) => accounts.find((a) => a.id === id)?.name || "Bank";
  const cardName = cards.find((c) => c.id === t.creditCardId)?.name || "Card";
  const meta = typeMeta[t.type];
  const Icon = meta.icon;

  let title: string;
  let subtitle: string | undefined;
  switch (t.type) {
    case "CREDIT_REPAY":
      title = `${cardName} repayment`;
      subtitle = `from ${bankName(t.bankAccountId)}`;
      break;
    case "EXPENSE":
      title = t.category || "Spend";
      subtitle = bankName(t.bankAccountId);
      break;
    case "TRANSFER":
      title = `${bankName(t.bankAccountId)} → ${bankName(t.toBankAccountId)}`;
      subtitle = "Self transfer";
      break;
    case "CREDIT_SPEND":
      title = t.category || "Card spend";
      subtitle = cardName;
      break;
    case "FD_BOOKED":
      title = "Fixed deposit booked";
      subtitle = bankName(t.bankAccountId);
      break;
    case "LOAN_DISBURSEMENT":
      title = t.category || "Loan received";
      subtitle = bankName(t.bankAccountId);
      break;
    case "LOAN_PAYMENT":
      title = t.category || "Loan payment";
      subtitle = bankName(t.bankAccountId);
      break;
    default:
      title = t.category || "Deposit";
      subtitle = bankName(t.bankAccountId);
  }
  if (t.type === "CREDIT_REPAY" && t.category && t.category !== "Repayment") subtitle = `${t.category} · ${subtitle}`;

  const owner = managedBy(t);
  const [emi, setEmi] = useState<CardEmi | null>(null);
  const [emiMissing, setEmiMissing] = useState(false);
  const openEmi = async () => {
    const plan = t.emiId ? await db.cardEmis.get(t.emiId) : undefined;
    if (!plan) return setEmiMissing(true);
    setOpen(false);
    setEmi(plan);
  };
  const emiPartLabel = t.emiPart === "PRINCIPAL" ? "Converted to EMI" : t.emiPart === "INTEREST" ? "Monthly EMI interest" : t.emiPart === "FEE" ? "EMI charge" : undefined;
  const locked = owner !== null;
  const amountTone = meta.sign === "+" ? "text-emerald-300" : meta.sign === "−" ? "text-white" : "text-zinc-300";

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteWarning("");
    try {
      await deleteTransaction(t.id);
      setOpen(false);
      refresh();
    } catch (error) {
      setDeleteWarning(error instanceof Error ? error.message : "Could not delete this transaction.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <motion.button
        variants={rise}
        layout
        whileTap={{ scale: 0.98 }}
        onClick={() => setOpen(true)}
        className="group flex w-full items-center gap-3.5 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-white/[0.04]"
      >
        <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-white/[0.06] bg-gradient-to-b ${meta.tint}`}>
          <Icon size={18} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium text-zinc-100">{title}</p>
          <p className="mt-0.5 truncate text-xs text-zinc-500">
            {subtitle} · {showDate && new Date(t.createdAt).toDateString() !== new Date().toDateString() ? formatDate(t.createdAt, { day: "numeric", month: "short" }) : formatTime(t.createdAt)}
          </p>
        </div>
        <p className={`num shrink-0 text-[15px] font-semibold ${amountTone}`}>
          {meta.sign}
          {formatINR(t.amount)}
        </p>
      </motion.button>

      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
          setDeleteWarning("");
        }}
        title={meta.label}
        subtitle={formatDate(t.createdAt, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + " · " + formatTime(t.createdAt)}
        icon={<Icon size={20} />}
        tone={meta.sign === "+" ? "emerald" : meta.sign === "−" ? "rose" : "sky"}
        size="sm"
        footer={
          locked ? (
            owner === "emi" ? (
              <Button block variant="secondary" icon={<CalendarRange size={16} />} onClick={() => void openEmi()}>
                View EMI details
              </Button>
            ) : <p className="text-center text-sm text-zinc-500">{owner === "fd" ? "FD records are managed from the Fixed deposits screen." : "Loan records are managed from the Loans screen."}</p>
          ) : (
            <Button variant="danger" block loading={deleting} icon={<Trash2 size={16} />} onClick={() => void handleDelete()}>
              Delete transaction
            </Button>
          )
        }
      >
        <div className="relative py-2 text-center">
          {t.emiId && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.88 }}
              onClick={() => void openEmi()}
              aria-label="EMI details"
              title="EMI details"
              className="absolute right-0 top-1 grid h-9 w-9 place-items-center rounded-full border border-amber-400/30 bg-amber-500/15 text-amber-200 shadow-[0_0_18px_-6px_rgba(251,191,36,0.8)] transition-colors hover:bg-amber-500/25"
            >
              <Info size={17} strokeWidth={2.4} />
            </motion.button>
          )}
          <p className={`num text-4xl font-semibold tracking-tight ${amountTone}`}>
            {meta.sign}
            {formatINR(t.amount)}
          </p>
          <p className="mt-1 text-sm text-zinc-400">{title}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4">
          <KeyValue
            rows={[
              { label: "Type", value: meta.label },
              ...(t.category ? [{ label: "Note", value: t.category }] : []),
              ...(t.bankAccountId ? [{ label: t.type === "TRANSFER" ? "From" : "Bank", value: bankName(t.bankAccountId) }] : []),
              ...(t.toBankAccountId ? [{ label: "To", value: bankName(t.toBankAccountId) }] : []),
              ...(t.creditCardId ? [{ label: "Card", value: cardName }] : []),
              ...(emiPartLabel ? [{ label: "EMI part", value: emiPartLabel }] : []),
            ]}
          />
        </div>
        {!locked && <p className="px-1 text-xs text-zinc-500">Deleting removes this record and recalculates balances. This can't be undone.</p>}
        {emiMissing && <Notice tone="amber">This EMI's plan was removed, so its details aren't available.</Notice>}
        {deleteWarning && (
          <Notice title="Can't delete this">{deleteWarning}</Notice>
        )}
      </Sheet>
      {emi && (
        <EmiDetailSheet
          emi={emi}
          cardName={cards.find((card) => card.id === emi.creditCardId)?.name}
          onClose={() => setEmi(null)}
          onChanged={refresh}
        />
      )}
    </>
  );
}
