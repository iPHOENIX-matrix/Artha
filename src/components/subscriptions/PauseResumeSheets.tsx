import { useState } from "react";
import { CalendarClock, Infinity as Forever, Lock, Pause, Play } from "lucide-react";
import type { Subscription } from "../../db/db";
import Sheet from "../ui/Sheet";
import Monogram from "../ui/Monogram";
import DateField, { daysFromToday, monthsFromToday } from "../ui/DateField";
import { AmountInput, Button, Notice, Segmented } from "../ui/primitives";
import { formatDate, formatINR, parseDateInput, toDateInput } from "../ui/format";
import { pauseSubscription, resumeSubscription } from "../../services/subscriptionService";
import { confirmIdentity, diffChanges } from "../../security/confirmIdentity";

const CYCLE = { MONTHLY: "/mo", QUARTERLY: "/qtr", YEARLY: "/yr" } as const;

function SubHeader({ sub }: { sub: Subscription }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3">
      <Monogram name={sub.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{sub.name}</p>
        <p className="num text-xs text-zinc-400">
          {formatINR(sub.amount)}
          {CYCLE[sub.billingCycle]}
        </p>
      </div>
    </div>
  );
}

/** Pause a subscription until the user resumes it, or until a chosen day. */
export function PauseSheet({ sub, onClose, onDone }: { sub: Subscription; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"MANUAL" | "DATE">("MANUAL");
  const [resumeOn, setResumeOn] = useState(monthsFromToday(1));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setError("");
    setSaving(true);
    try {
      await pauseSubscription(sub.id, mode === "DATE" ? parseDateInput(resumeOn) : undefined);
      onDone();
    } catch (pauseError) {
      setError(pauseError instanceof Error ? pauseError.message : "Could not pause this subscription.");
      setSaving(false);
    }
  };

  return (
    <Sheet
      onClose={onClose}
      title={`Pause ${sub.name}`}
      subtitle="Nothing is charged or counted while it's paused."
      icon={<Pause size={20} />}
      tone="amber"
      size="sm"
      footer={
        <Button block loading={saving} icon={<Pause size={16} />} onClick={() => void save()}>
          {mode === "DATE" && resumeOn ? `Pause until ${formatDate(parseDateInput(resumeOn), { day: "numeric", month: "short" })}` : "Pause subscription"}
        </Button>
      }
    >
      <SubHeader sub={sub} />
      <Segmented
        value={mode}
        onChange={(value) => {
          setMode(value);
          setError("");
        }}
        options={[
          { value: "MANUAL", label: <span className="inline-flex items-center gap-1.5"><Forever size={15} /> Until I resume</span> },
          { value: "DATE", label: <span className="inline-flex items-center gap-1.5"><CalendarClock size={15} /> Until a date</span> },
        ]}
      />
      {mode === "DATE" ? (
        <DateField
          label="Resume on"
          value={resumeOn}
          onChange={(value) => {
            setResumeOn(value);
            setError("");
          }}
          min={daysFromToday(1)}
          hint="It switches back on by itself that day, and billing restarts from then."
          presets={[
            { label: "1 month", value: monthsFromToday(1) },
            { label: "3 months", value: monthsFromToday(3) },
            { label: "6 months", value: monthsFromToday(6) },
          ]}
        />
      ) : (
        <p className="px-1 text-xs leading-relaxed text-zinc-500">It stays paused until you tap Resume. You can change the price and next renewal date then.</p>
      )}
      {error && <Notice>{error}</Notice>}
    </Sheet>
  );
}

/** Resume a paused subscription: pick when billing restarts and confirm (or update) the price. */
export function ResumeSheet({ sub, onClose, onDone }: { sub: Subscription; onClose: () => void; onDone: () => void }) {
  const today = toDateInput(Date.now());
  const [renewalDate, setRenewalDate] = useState(sub.resumeOn && sub.resumeOn > Date.now() ? toDateInput(sub.resumeOn) : today);
  const [amount, setAmount] = useState(String(sub.amount));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const priceChanged = Number(amount) !== sub.amount;
  const chargesToday = sub.autoDebit && renewalDate === today;

  const save = async () => {
    setError("");
    if (!(Number(amount) > 0)) {
      setError("Enter an amount greater than zero.");
      return;
    }
    // A new price is a change to what gets charged, so it needs the same confirmation as an edit.
    if (priceChanged) {
      const changes = diffChanges([{ label: "Price", from: formatINR(sub.amount), to: formatINR(Number(amount)) }]);
      if (!(await confirmIdentity({ title: `Resume ${sub.name}`, changes }))) return;
    }
    setSaving(true);
    try {
      await resumeSubscription(sub.id, { renewalDate: parseDateInput(renewalDate), amount: Number(amount) });
      onDone();
    } catch (resumeError) {
      setError(resumeError instanceof Error ? resumeError.message : "Could not resume this subscription.");
      setSaving(false);
    }
  };

  return (
    <Sheet
      onClose={onClose}
      title={`Resume ${sub.name}`}
      subtitle={sub.pausedAt ? `Paused since ${formatDate(sub.pausedAt, { day: "numeric", month: "short" })}` : undefined}
      icon={<Play size={20} />}
      tone="emerald"
      size="sm"
      footer={
        <Button block loading={saving} icon={priceChanged ? <Lock size={15} /> : <Play size={16} />} onClick={() => void save()}>
          {priceChanged ? "Resume at new price" : "Resume subscription"}
        </Button>
      }
    >
      <div>
        <p className="px-1 text-xs font-medium text-zinc-400">Price</p>
        <AmountInput value={amount} onChange={setAmount} autoFocus={false} tone="emerald" />
        {priceChanged && Number(amount) > 0 && (
          <p className="num -mt-1 text-center text-xs text-zinc-500">
            was <span className="line-through">{formatINR(sub.amount)}</span>
          </p>
        )}
      </div>
      <DateField
        label="Next renewal"
        value={renewalDate}
        onChange={setRenewalDate}
        min={today}
        presets={[
          { label: "Tomorrow", value: daysFromToday(1) },
          { label: "In a week", value: daysFromToday(7) },
          { label: "In a month", value: monthsFromToday(1) },
        ]}
      />
      {chargesToday && <Notice tone="amber">Autopay is on, so this renewal is recorded today.</Notice>}
      {error && <Notice>{error}</Notice>}
    </Sheet>
  );
}
