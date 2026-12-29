import { useEffect, useState } from "react";
import { Plus, Target, Layers, CreditCard as CardIcon, Pencil, CalendarRange, ChevronRight } from "lucide-react";
import { getCreditCards, getMonthlyCreditSpendLimit, setMonthlyCreditSpendLimit, getCreditLimitGroups } from "../services/accountService";
import CreditCardItem from "../components/credit/CreditCardItem";
import AddCreditCardModal from "../components/credit/AddCreditCardModal";
import { useFinanceStore } from "../store/useFinanceStore";
import { getTransactions } from "../services/transactionService";
import { calculateMonthPlanUsage, startOfMonth } from "../utils/creditCalculations";
import type { CardEmi, CreditCard, CreditLimitGroup, Transaction } from "../db/db";
import { getCardEmis, statementFlows } from "../services/emiService";
import { emiStatus } from "../utils/billingCycle";
import EmiDetailSheet from "../components/emi/EmiDetailSheet";
import { emiSummary } from "../components/emi/emiText";
import { motion } from "framer-motion";
import CardInfoSheet from "../components/credit/CardInfoSheet";
import { cardCycle } from "../utils/billingCycle";
import Sheet from "../components/ui/Sheet";
import { AmountInput, Button, Card, EmptyState, IconButton, PageHeader, Progress, Ring, SectionTitle, Stagger } from "../components/ui/primitives";
import { formatCompactINR, formatINR } from "../components/ui/format";

export default function CreditCards() {
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [allCards, setAllCards] = useState<CreditCard[]>([]);
  const [groups, setGroups] = useState<CreditLimitGroup[]>([]);
  const [groupUsage, setGroupUsage] = useState<Record<string, number>>({});
  const [cardUsage, setCardUsage] = useState<Record<string, number>>({});
  const [showModal, setShowModal] = useState(false);
  const [monthlyLimit, setMonthlyLimit] = useState(0);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [limitInput, setLimitInput] = useState("");
  const [planUsage, setPlanUsage] = useState({ spent: 0, repaid: 0, open: 0 });
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [infoCard, setInfoCard] = useState<CreditCard | null>(null);
  const [emis, setEmis] = useState<CardEmi[]>([]);
  const [openEmi, setOpenEmi] = useState<CardEmi | null>(null);

  const refreshKey = useFinanceStore((s) => s.refreshKey);
  const refresh = useFinanceStore((s) => s.refresh);

  useEffect(() => {
    const load = async () => {
      const [data, limit, limitGroups, transactions, cardEmis] = await Promise.all([getCreditCards(true), getMonthlyCreditSpendLimit(), getCreditLimitGroups(), getTransactions(), getCardEmis()]);
      setAllCards(data);
      setCards(data.filter((card) => card.status !== "CLOSED"));
      setMonthlyLimit(limit);
      setGroups(limitGroups);
      const usage: Record<string, number> = {};
      const perCardUsage: Record<string, number> = {};
      for (const card of data) {
        const cardUsed = Math.max(
          0,
          transactions.reduce((total, transaction) => {
            if (transaction.creditCardId !== card.id) return total;
            if (transaction.type === "CREDIT_SPEND") return total + transaction.amount;
            if (transaction.type === "CREDIT_REPAY") return total - transaction.amount;
            return total;
          }, 0),
        );
        perCardUsage[card.id] = cardUsed;
        if (card.limitGroupId) usage[card.limitGroupId] = (usage[card.limitGroupId] ?? 0) + cardUsed;
      }
      setPlanUsage(calculateMonthPlanUsage(statementFlows(transactions, cardEmis), startOfMonth()));
      setTransactions(transactions);
      setEmis(cardEmis);
      setGroupUsage(usage);
      setCardUsage(perCardUsage);
    };
    void load();
  }, [refreshKey]);

  const handleSaveLimit = async () => {
    const amount = Number(limitInput);
    if (!amount || amount <= 0) return;
    await setMonthlyCreditSpendLimit(amount);
    setShowLimitModal(false);
    setLimitInput("");
    refresh();
  };

  const totalUsed = allCards.reduce((sum, card) => sum + (cardUsage[card.id] ?? 0), 0);
  // The plan is a monthly budget: compare it with what was put on cards since the 1st (not all-time dues).
  // Repayments of that spending bring the ring back down; the repaid part shows as a green tail.
  const planUse = monthlyLimit ? (planUsage.open / monthlyLimit) * 100 : 0;
  const planRepaid = monthlyLimit ? (planUsage.repaid / monthlyLimit) * 100 : 0;
  const overPlan = monthlyLimit > 0 && planUsage.spent > monthlyLimit;

  // An EMI stays listed until everything on it is paid, even after its last installment is billed.
  const emiRows = emis
    .map((emi) => {
      const card = allCards.find((item) => item.id === emi.creditCardId);
      return { emi, card, status: emiStatus(emi, transactions, emis, card?.statementDay, card?.dueDay) };
    })
    .filter((row) => row.status.leftToPay > 0.005);

  return (
    <Stagger className="space-y-5">
      <PageHeader
        eyebrow="Credit"
        title="Cards"
        action={
          <Button size="sm" icon={<Plus size={15} />} onClick={() => setShowModal(true)}>
            Add
          </Button>
        }
      />

      <Card glow={overPlan ? "rose" : "amber"} className="flex items-center gap-5">
        <Ring value={planUse} trail={planRepaid} size={84} stroke={8} tone={overPlan ? "rose" : "amber"}>
          <div className="text-center">
            <p className="num text-base font-semibold">{Math.round(planUse)}%</p>
            <p className="text-[9px] uppercase tracking-wider text-zinc-500">{planUsage.repaid > 0 ? "unpaid" : "used"}</p>
          </div>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 whitespace-nowrap text-sm text-zinc-400">
            <Target size={14} /> Monthly plan
          </p>
          <p className="num mt-1 text-2xl font-semibold tracking-tight">{monthlyLimit ? formatINR(monthlyLimit) : "Not set"}</p>
          <p className="num mt-0.5 text-xs text-zinc-500">
            {formatINR(planUsage.spent, 0)} spent this month
            {planUsage.repaid > 0 && <span className="text-emerald-300/90"> · {formatINR(planUsage.repaid, 0)} repaid</span>} · {formatCompactINR(totalUsed)} outstanding
          </p>
        </div>
        <IconButton label={monthlyLimit ? "Edit monthly plan" : "Set monthly plan"} className="self-start" onClick={() => { setLimitInput(monthlyLimit ? String(monthlyLimit) : ""); setShowLimitModal(true); }}>
          <Pencil size={15} />
        </IconButton>
      </Card>

      {groups.some((group) => allCards.some((card) => card.limitGroupId === group.id)) && <SectionTitle>Shared pools</SectionTitle>}
      {groups.map((group) => {
        const used = groupUsage[group.id] ?? 0;
        const available = group.totalLimit - used;
        const assigned = allCards.filter((card) => card.limitGroupId === group.id);
        if (assigned.length === 0) return null;
        return (
          <Card key={group.id} glow="sky" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
                  <Layers size={18} />
                </span>
                <div>
                  <p className="font-medium">{group.name}</p>
                  <p className="text-xs text-zinc-500">{assigned.map((card) => `${card.name}${card.status === "CLOSED" ? " (closed)" : ""}`).join(" · ")}</p>
                </div>
              </div>
            </div>
            <Progress value={(used / group.totalLimit) * 100} tone={available < 0 ? "rose" : "sky"} />
            <div className="flex justify-between text-xs">
              <span className="num text-zinc-400">
                {formatINR(used)} of {formatCompactINR(group.totalLimit)}
              </span>
              <span className={`num font-medium ${available < 0 ? "text-rose-300" : "text-sky-300"}`}>{formatINR(available)} free</span>
            </div>
          </Card>
        );
      })}

      {cards.length > 0 && <SectionTitle>Your cards</SectionTitle>}
      <div className="space-y-7">
        {cards.map((card) => {
          const pool = card.limitGroupId ? groups.find((group) => group.id === card.limitGroupId) : undefined;
          return (
            <CreditCardItem
              key={card.id}
              id={card.id}
              name={card.name}
              totalLimit={card.totalLimit}
              used={cardUsage[card.id] ?? 0}
              sharedLimit={pool?.totalLimit}
              sharedUsed={pool ? groupUsage[pool.id] ?? 0 : undefined}
              poolName={pool?.name}
              cycle={cardCycle(transactions, card.id, card.statementDay, card.dueDay, Date.now(), emis)}
              onInfo={() => setInfoCard(card)}
            />
          );
        })}
      </div>

      {emiRows.length > 0 && (
        <SectionTitle>
          <span className="inline-flex items-center gap-1.5">Active EMIs</span>
        </SectionTitle>
      )}
      {emiRows.map(({ emi, card, status }) => {
          const cardName = card?.name;
          return (
            <motion.button
              key={emi.id}
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => setOpenEmi(emi)}
              className="glass flex w-full items-center gap-3.5 rounded-2xl p-4 text-left"
            >
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-amber-400/20 bg-amber-500/10 text-amber-200">
                <CalendarRange size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[15px] font-medium">{emi.title}</p>
                  <p className="num shrink-0 text-sm font-semibold">
                    {formatINR(status.leftToPay, 0)}
                    <span className="text-xs font-normal text-zinc-500"> left</span>
                  </p>
                </div>
                <Progress className="mt-2" height="h-1.5" tone="amber" value={(status.paidCount / status.of) * 100} />
                <p className="num mt-1.5 truncate text-[11px] text-zinc-500">
                  {emiSummary(status)}
                  {cardName ? ` · ${cardName}` : ""}
                </p>
              </div>
              <ChevronRight size={16} className="shrink-0 text-zinc-600" />
            </motion.button>
          );
        })}

      {cards.length === 0 && (
        <EmptyState
          icon={<CardIcon size={26} />}
          title="No cards yet"
          description="Add a credit card to track spending, dues and utilization."
          action={
            <Button icon={<Plus size={16} />} onClick={() => setShowModal(true)}>
              Add card
            </Button>
          }
        />
      )}

      {cards.length > 0 && <p className="px-1 text-center text-xs text-zinc-600">Record card spends, EMI purchases and repayments from Home.</p>}

      {showModal && <AddCreditCardModal onClose={() => setShowModal(false)} />}
      {openEmi && (
        <EmiDetailSheet
          key={openEmi.id}
          emi={openEmi}
          cardName={allCards.find((card) => card.id === openEmi.creditCardId)?.name}
          onClose={() => setOpenEmi(null)}
          onChanged={refresh}
        />
      )}
      {infoCard &&
        (() => {
          const pool = infoCard.limitGroupId ? groups.find((group) => group.id === infoCard.limitGroupId) : undefined;
          return (
            <CardInfoSheet
              key={infoCard.id}
              card={infoCard}
              poolName={pool?.name}
              poolLimit={pool?.totalLimit}
              poolUsed={pool ? groupUsage[pool.id] ?? 0 : undefined}
              onClose={() => setInfoCard(null)}
            />
          );
        })()}

      <Sheet
        open={showLimitModal}
        onClose={() => setShowLimitModal(false)}
        title="Monthly spend plan"
        subtitle="How much you plan to put on cards in one billing cycle"
        icon={<Target size={20} />}
        tone="amber"
        footer={
          <Button block size="lg" onClick={() => void handleSaveLimit()} disabled={!(Number(limitInput) > 0)}>
            Save plan
          </Button>
        }
      >
        <AmountInput value={limitInput} onChange={setLimitInput} tone="amber" />
        <div className="grid grid-cols-4 gap-2">
          {[10000, 25000, 50000, 100000].map((preset) => (
            <button
              key={preset}
              onClick={() => setLimitInput(String(preset))}
              className={`num rounded-xl border py-2 text-xs font-medium transition-colors ${Number(limitInput) === preset ? "border-amber-400/50 bg-amber-500/15 text-amber-200" : "border-white/[0.07] bg-white/[0.04] text-zinc-400"}`}
            >
              {formatCompactINR(preset)}
            </button>
          ))}
        </div>
      </Sheet>
    </Stagger>
  );
}
