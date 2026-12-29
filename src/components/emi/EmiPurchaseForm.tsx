import { useEffect, useMemo, useState, type MutableRefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, X, ChevronDown, BadgePercent, Receipt } from "lucide-react";
import type { CreditCard } from "../../db/db";
import { Field, Input, Notice, Segmented, Toggle } from "../ui/primitives";
import DateField, { daysFromToday } from "../ui/DateField";
import { formatINR, parseDateInput, toDateInput } from "../ui/format";
import { computeEmi, firstInstallmentDate, rateFromDiscount, rateFromEmi, type EmiItem } from "../../utils/emi";
import { createEmiPurchase } from "../../services/emiService";
import EmiBreakdownCard from "./EmiBreakdownCard";

type Kind = "NO_COST" | "STANDARD";
type Known = "RATE" | "DISCOUNT" | "EMI";
type AddOn = { id: string; name: string; amount: string; noCost: boolean };

const TENURES = [3, 6, 9, 12, 18, 24];
const rateKey = (cardId: string) => `artha.emiRate.${cardId}`;
const num = (value: string) => (Number.isFinite(Number(value)) ? Number(value) : 0);


/**
 * Card purchase on EMI. Asks only what's on the order page (price, add-ons, tenure, and the bank rate or the
 * discount / EMI shown) and works out the rest: amount blocked on the card, monthly EMI, interest, GST and dates.
 */
export default function EmiPurchaseForm({
  card,
  submitRef,
  onSaved,
  onError,
}: {
  card?: CreditCard;
  submitRef: MutableRefObject<(() => Promise<void>) | null>;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const today = toDateInput(Date.now());
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [addOns, setAddOns] = useState<AddOn[]>([]);
  const [kind, setKind] = useState<Kind>("NO_COST");
  const [tenure, setTenure] = useState(3);
  const [customTenure, setCustomTenure] = useState("");
  const [known, setKnown] = useState<Known>("DISCOUNT");
  const [rateInput, setRateInput] = useState("16");
  const [discountInput, setDiscountInput] = useState("");
  const [emiInput, setEmiInput] = useState("");
  const [fee, setFee] = useState("");
  const [gstOn, setGstOn] = useState(true);
  const [date, setDate] = useState(today);
  const [showCharges, setShowCharges] = useState(false);

  // Each card's bank uses its own EMI rate: remember the last one used.
  useEffect(() => {
    if (card) setRateInput(localStorage.getItem(rateKey(card.id)) ?? "16");
  }, [card]);
  // The discount only exists on No Cost EMI; the EMI amount only pins the rate when interest is charged.
  useEffect(() => {
    if (kind === "NO_COST" && known === "EMI") setKnown("DISCOUNT");
    if (kind === "STANDARD" && known === "DISCOUNT") setKnown("EMI");
  }, [kind, known]);

  const months = customTenure ? Math.round(num(customTenure)) : tenure;
  const items: EmiItem[] = useMemo(
    () => [
      { name: title.trim(), amount: num(price), noCost: kind === "NO_COST" },
      ...addOns.map((addOn) => ({ name: addOn.name.trim() || "Add-on", amount: num(addOn.amount), noCost: kind === "NO_COST" && addOn.noCost })),
    ],
    [title, price, addOns, kind],
  );
  const noCostBase = items.reduce((sum, item) => sum + (item.noCost ? item.amount : 0), 0);
  const listPrice = items.reduce((sum, item) => sum + item.amount, 0);

  const rate =
    known === "DISCOUNT" ? rateFromDiscount(num(discountInput), noCostBase, months) : known === "EMI" ? rateFromEmi(num(emiInput), listPrice, months) : num(rateInput);
  const discount = known === "DISCOUNT" && discountInput ? num(discountInput) : undefined;
  const ready = listPrice > 0 && months >= 2 && months <= 60;
  const gstRate = gstOn ? 18 : 0;
  const breakdown = ready ? computeEmi({ items, tenureMonths: months, annualRate: rate, discount, processingFee: num(fee), gstRate }) : null;

  const purchasedAt = date === today ? Date.now() : parseDateInput(date) + 12 * 3_600_000;
  const firstAt = firstInstallmentDate(purchasedAt, card?.statementDay);
  const billingDay = card?.statementDay ?? new Date(firstAt).getDate();

  submitRef.current = async () => {
    if (!card) return onError("Choose the card you paid with.");
    if (!title.trim()) return onError("Say what you bought.");
    if (!(num(price) > 0)) return onError("Enter the price.");
    if (!(months >= 2 && months <= 60)) return onError("Choose a tenure between 2 and 60 months.");
    if (known === "DISCOUNT" && !(num(discountInput) > 0)) return onError("Enter the No Cost EMI discount from your order, or switch to the rate.");
    if (known === "EMI" && !(num(emiInput) > 0)) return onError("Enter the monthly EMI from your order, or switch to the rate.");
    if (known === "EMI" && num(emiInput) * months <= listPrice) return onError("That EMI doesn't cover the price. Check the amount, or pick No Cost EMI.");
    await createEmiPurchase({
      creditCardId: card.id,
      title,
      kind,
      items,
      purchasedAt,
      tenureMonths: months,
      annualRate: rate,
      discount,
      processingFee: num(fee),
      gstRate,
    });
    if (rate > 0) localStorage.setItem(rateKey(card.id), String(rate));
    onSaved();
  };

  const updateAddOn = (id: string, patch: Partial<AddOn>) => setAddOns((list) => list.map((addOn) => (addOn.id === id ? { ...addOn, ...patch } : addOn)));

  return (
    <div className="space-y-4">
      <Field label="What did you buy?">
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. DJI Osmo Action 4" />
      </Field>

      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: "NO_COST", label: "No Cost EMI" },
          { value: "STANDARD", label: "EMI with interest" },
        ]}
      />

      <Field label="Price (before EMI discount)">
        <Input prefix="₹" type="number" inputMode="decimal" min="0" value={price} onChange={(event) => setPrice(event.target.value.replace(/-/g, ""))} placeholder="24990" />
      </Field>

      {/* Add-ons on the same EMI, like a service charge or an accessory, often without the No Cost offer. */}
      <AnimatePresence initial={false}>
        {addOns.map((addOn) => (
          <motion.div key={addOn.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3">
              <div className="flex items-center gap-2">
                <input className="field min-w-0 flex-1 !py-2.5" value={addOn.name} onChange={(event) => updateAddOn(addOn.id, { name: event.target.value })} placeholder="Add-on (e.g. Open box service)" />
                <button type="button" aria-label="Remove add-on" onClick={() => setAddOns((list) => list.filter((item) => item.id !== addOn.id))} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-zinc-500 hover:bg-white/[0.06] hover:text-white">
                  <X size={16} />
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-zinc-500">₹</span>
                  <input className="field num !py-2.5 !pl-9" type="number" inputMode="decimal" min="0" value={addOn.amount} onChange={(event) => updateAddOn(addOn.id, { amount: event.target.value.replace(/-/g, "") })} placeholder="99" />
                </div>
                {kind === "NO_COST" && (
                  <button
                    type="button"
                    onClick={() => updateAddOn(addOn.id, { noCost: !addOn.noCost })}
                    className={`shrink-0 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${addOn.noCost ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : "border-white/[0.08] bg-white/[0.04] text-zinc-400"}`}
                  >
                    {addOn.noCost ? "No cost ✓" : "Has interest"}
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => setAddOns((list) => [...list, { id: crypto.randomUUID(), name: "", amount: "", noCost: false }])}
        className="-mt-1 inline-flex items-center gap-1.5 rounded-full border border-dashed border-white/15 px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-white"
      >
        <Plus size={13} /> Add-on on the same EMI
      </button>

      <div>
        <p className="mb-2 px-1 text-[13px] font-medium text-zinc-400">Tenure</p>
        <div className="grid grid-cols-6 gap-1.5">
          {TENURES.map((value) => {
            const active = !customTenure && tenure === value;
            return (
              <motion.button
                key={value}
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  setTenure(value);
                  setCustomTenure("");
                }}
                className={`num rounded-xl border py-2.5 text-sm font-semibold transition-colors ${active ? "border-amber-400/50 bg-amber-500/15 text-amber-100" : "border-white/[0.07] bg-white/[0.04] text-zinc-400"}`}
              >
                {value}
                <span className="text-[10px] font-normal opacity-70">m</span>
              </motion.button>
            );
          })}
        </div>
        <input
          className="field num mt-2 !py-2.5 text-center"
          type="number"
          inputMode="numeric"
          min="2"
          max="60"
          value={customTenure}
          onChange={(event) => setCustomTenure(event.target.value.replace(/[^0-9]/g, ""))}
          placeholder="Other: number of months"
        />
      </div>

      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3">
        <p className="mb-2 flex items-center gap-1.5 px-1 text-[13px] font-medium text-zinc-400">
          <BadgePercent size={14} /> From your order page, enter one:
        </p>
        <Segmented
          size="sm"
          value={known}
          onChange={setKnown}
          options={
            kind === "NO_COST"
              ? [
                  { value: "DISCOUNT", label: "Discount" },
                  { value: "RATE", label: "Bank rate" },
                ]
              : [
                  { value: "EMI", label: "Monthly EMI" },
                  { value: "RATE", label: "Bank rate" },
                ]
          }
        />
        <div className="mt-2">
          {known === "RATE" && (
            <Input type="number" inputMode="decimal" min="0" max="60" value={rateInput} onChange={(event) => setRateInput(event.target.value.replace(/-/g, ""))} prefix="%" placeholder="16" />
          )}
          {known === "DISCOUNT" && <Input type="number" inputMode="decimal" min="0" value={discountInput} onChange={(event) => setDiscountInput(event.target.value.replace(/-/g, ""))} prefix="₹" placeholder="No Cost EMI discount, e.g. 731.37" />}
          {known === "EMI" && <Input type="number" inputMode="decimal" min="0" value={emiInput} onChange={(event) => setEmiInput(event.target.value.replace(/-/g, ""))} prefix="₹" placeholder="Monthly EMI shown, e.g. 8364" />}
        </div>
        <p className="mt-2 px-1 text-[11px] leading-relaxed text-zinc-500">
          {known === "RATE"
            ? "The bank's yearly EMI rate. It's remembered for this card."
            : rate > 0
              ? `Works out to ${rate.toFixed(2)}% a year from the bank.`
              : "We'll work out the bank's rate from this."}
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025]">
        <button type="button" onClick={() => setShowCharges((open) => !open)} className="flex w-full items-center justify-between px-4 py-3 text-left">
          <span className="flex items-center gap-2 text-sm text-zinc-300">
            <Receipt size={15} className="text-zinc-500" /> Bank charges
            <span className="text-xs text-zinc-500">
              {gstOn ? "GST 18%" : "No GST"}
              {num(fee) > 0 ? ` · fee ${formatINR(num(fee))}` : ""}
            </span>
          </span>
          <ChevronDown size={16} className={`text-zinc-500 transition-transform ${showCharges ? "rotate-180" : ""}`} />
        </button>
        <AnimatePresence initial={false}>
          {showCharges && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="space-y-3 px-4 pb-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-zinc-400">
                    GST on interest & fees
                    <span className="block text-[11px] text-zinc-500">Indian banks add 18% every month</span>
                  </span>
                  <Toggle checked={gstOn} onChange={setGstOn} label="GST on interest" />
                </div>
                <Field label="Processing fee (before GST)">
                  <Input prefix="₹" type="number" inputMode="decimal" min="0" value={fee} onChange={(event) => setFee(event.target.value.replace(/-/g, ""))} placeholder="0" />
                </Field>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <DateField label="Purchase date" value={date} onChange={setDate} max={today} presets={[{ label: "Today", value: today }, { label: "Yesterday", value: daysFromToday(-1) }]} />

      {breakdown && (
        <EmiBreakdownCard breakdown={breakdown} items={items} kind={kind} rate={rate} months={months} firstAt={firstAt} billingDay={billingDay} />
      )}

      {card && !card.statementDay && listPrice > 0 && (
        <Notice tone="sky">Add {card.name}'s statement day in Settings so EMIs land on the right bills. Until then each EMI is dated a month apart from the purchase.</Notice>
      )}
    </div>
  );
}
