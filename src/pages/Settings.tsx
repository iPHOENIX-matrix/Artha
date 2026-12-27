import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { CalendarRange, Landmark, Layers, CreditCard as CardIcon, Archive, RotateCcw, Trash2, Plus, Pencil, Lock } from "lucide-react";
import type { BankAccount, CreditCard, CreditLimitGroup, Transaction } from "../db/db";
import {
  closeAccount,
  closeCreditCard,
  createCreditLimitGroup,
  deleteCreditLimitGroup,
  getAccounts,
  getCreditCards,
  getCreditLimitGroups,
  reopenAccount,
  reopenCreditCard,
  updateAccount,
  updateCreditCard,
  updateCreditLimitGroup,
} from "../services/accountService";
import { useFinanceStore } from "../store/useFinanceStore";
import { getTransactions } from "../services/transactionService";
import { calculateBalance } from "../utils/calculations";
import { calculateCreditUsed } from "../utils/creditCalculations";
import Sheet from "../components/ui/Sheet";
import SecuritySettings from "../security/SecuritySettings";
import BackupSettings from "../components/settings/BackupSettings";
import Monogram from "../components/ui/Monogram";
import { Button, Card, DeleteButton, EditButton, Field, Input, Notice, PageHeader, Segmented, Select, Stagger, rise } from "../components/ui/primitives";
import { confirmIdentity, diffChanges } from "../security/confirmIdentity";
import { formatINR } from "../components/ui/format";
import { dueDateFor, nextStatementDate, ordinal } from "../utils/billingCycle";

type Tab = "ACTIVE" | "CLOSED";
type Confirm = { title: string; body: string; confirmLabel: string; tone: "rose" | "amber"; secure?: boolean; run: () => Promise<void> };
type Editing = { kind: "account"; account: BankAccount } | { kind: "card"; card: CreditCard } | { kind: "pool"; group: CreditLimitGroup };

function Section({ icon, title, description, children, action }: { icon: ReactNode; title: string; description?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.05] text-violet-200">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}


const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);

/** Edit an account, card or shared pool. Nothing is saved until the owner confirms with PIN or biometrics. */
function EditSheet({ editing, groups, onClose, onSaved }: { editing: Editing; groups: CreditLimitGroup[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const initial =
    editing.kind === "account"
      ? { name: editing.account.name, limit: "", pool: "", statementDay: "", dueDay: "" }
      : editing.kind === "card"
        ? { name: editing.card.name, limit: String(editing.card.totalLimit), pool: editing.card.limitGroupId ?? "", statementDay: String(editing.card.statementDay ?? ""), dueDay: String(editing.card.dueDay ?? "") }
        : { name: editing.group.name, limit: String(editing.group.totalLimit), pool: "", statementDay: "", dueDay: "" };
  const [name, setName] = useState(initial.name);
  const [limit, setLimit] = useState(initial.limit);
  const [pool, setPool] = useState(initial.pool);
  const [statementDay, setStatementDay] = useState(initial.statementDay);
  const [dueDay, setDueDay] = useState(initial.dueDay);
  const dayLabel = (value: string) => (value ? `${ordinal(Number(value))} of the month` : "Not set");
  // Days between the bill being generated and the payment deadline (the due day is in the next month when it's earlier).
  const gracePeriod = (() => {
    if (!statementDay || !dueDay) return 0;
    const statement = nextStatementDate(Number(statementDay));
    return Math.round((dueDateFor(statement, Number(statementDay), Number(dueDay)).getTime() - statement.getTime()) / 86_400_000);
  })();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const poolName = (id: string) => groups.find((g) => g.id === id)?.name ?? "Individual";
  const money = (value: string) => formatINR(Number(value) || 0, 0);
  const changes = diffChanges([
    { label: "Name", from: initial.name, to: name.trim() },
    ...(editing.kind !== "account" ? [{ label: editing.kind === "pool" ? "Shared limit" : "Card limit", from: money(initial.limit), to: money(limit) }] : []),
    ...(editing.kind === "card"
      ? [
          { label: "Limit type", from: poolName(initial.pool), to: poolName(pool) },
          { label: "Statement day", from: dayLabel(initial.statementDay), to: dayLabel(statementDay) },
          { label: "Due day", from: dayLabel(initial.dueDay), to: dayLabel(dueDay) },
        ]
      : []),
  ]);
  const what = editing.kind === "account" ? "account" : editing.kind === "card" ? "card" : "shared pool";

  const save = async () => {
    setError("");
    if (!name.trim()) return setError(`Give the ${what} a name.`);
    if (editing.kind !== "account" && !(Number(limit) > 0)) return setError("Enter a limit above zero.");
    if (editing.kind === "card" && statementDay && statementDay === dueDay) return setError("The due day can't be the same as the statement day.");
    if (!changes.length) return onClose();
    if (!(await confirmIdentity({ title: `Save changes to ${initial.name}`, changes }))) return;
    setSaving(true);
    try {
      if (editing.kind === "account") await updateAccount(editing.account.id, { name: name.trim() });
      else if (editing.kind === "card") await updateCreditCard(editing.card.id, {
          name: name.trim(),
          totalLimit: Number(limit),
          limitGroupId: pool || undefined,
          statementDay: statementDay ? Number(statementDay) : undefined,
          dueDay: dueDay ? Number(dueDay) : undefined,
        });
      else await updateCreditLimitGroup(editing.group.id, { name: name.trim(), totalLimit: Number(limit) });
      await onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      onClose={onClose}
      title={`Edit ${what}`}
      subtitle={initial.name}
      icon={<Pencil size={18} />}
      tone={editing.kind === "pool" ? "sky" : "violet"}
      footer={
        <Button block size="lg" loading={saving} disabled={!changes.length} onClick={() => void save()}>
          {changes.length ? `Save ${changes.length} change${changes.length === 1 ? "" : "s"}` : "No changes yet"}
        </Button>
      }
    >
      <Field label="Name">
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" />
      </Field>
      {editing.kind !== "account" && (
        <Field label={editing.kind === "pool" ? "Total shared limit" : "Card limit"}>
          <Input prefix="₹" type="number" inputMode="decimal" min="1" value={limit} onChange={(event) => setLimit(event.target.value.replace(/-/g, ""))} />
        </Field>
      )}
      {editing.kind === "card" && (
        <Field label="Limit type" hint="Cards in a shared pool use one combined limit.">
          <Select value={pool} onChange={(event) => setPool(event.target.value)}>
            <option value="">Individual</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {editing.kind === "card" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Statement day">
              <Select value={statementDay} onChange={(event) => setStatementDay(event.target.value)}>
                <option value="">Not set</option>
                {DAYS.map((day) => (
                  <option key={day} value={String(day)}>
                    {ordinal(day)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Last day to pay">
              <Select value={dueDay} onChange={(event) => setDueDay(event.target.value)}>
                <option value="">Not set</option>
                {DAYS.map((day) => (
                  <option key={day} value={String(day)}>
                    {ordinal(day)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <p className="-mt-1 px-1 text-xs text-zinc-500">
            {statementDay && dueDay && statementDay !== dueDay
              ? `Bill on the ${ordinal(Number(statementDay))}, pay by the ${ordinal(Number(dueDay))}${Number(dueDay) > Number(statementDay) ? "" : " of the next month"} · ${gracePeriod} days to pay.`
              : "Find both dates on your card statement. Days past a month's end use its last day."}
          </p>
        </>
      )}
      {error && <Notice>{error}</Notice>}
      <p className="flex items-center gap-1.5 px-1 text-xs text-zinc-500">
        <Lock size={12} /> You'll confirm with your PIN or biometrics before anything is saved.
      </p>
    </Sheet>
  );
}

export default function Settings() {
  const refresh = useFinanceStore((state) => state.refresh);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [groups, setGroups] = useState<CreditLimitGroup[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [tab, setTab] = useState<Tab>("ACTIVE");
  const [groupName, setGroupName] = useState("");
  const [groupLimit, setGroupLimit] = useState("");
  const [defaultPeriod, setDefaultPeriod] = useState(() => localStorage.getItem("artha.transactionPeriod") ?? "MONTH");
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [working, setWorking] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const refreshKey = useFinanceStore((s) => s.refreshKey);
  const editCardId = useFinanceStore((s) => s.editCardId);
  const clearCardEditor = useFinanceStore((s) => s.clearCardEditor);

  // Arrived from a card's info sheet: open that card's editor once cards have loaded.
  useEffect(() => {
    if (!editCardId) return;
    const card = cards.find((c) => c.id === editCardId);
    if (!card) return;
    setTab(card.status === "CLOSED" ? "CLOSED" : "ACTIVE");
    setEditing({ kind: "card", card });
    clearCardEditor();
  }, [editCardId, cards, clearCardEditor]);

  const load = async () => {
    const [allAccounts, allCards, allGroups, allTransactions] = await Promise.all([getAccounts(true), getCreditCards(true), getCreditLimitGroups(), getTransactions()]);
    setAccounts(allAccounts);
    setCards(allCards);
    setGroups(allGroups);
    setTransactions(allTransactions);
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const setPeriod = (value: string) => {
    setDefaultPeriod(value);
    localStorage.setItem("artha.transactionPeriod", value);
  };

  const createGroup = async () => {
    const limit = Number(groupLimit);
    if (!groupName.trim() || !Number.isFinite(limit) || limit <= 0) return;
    await createCreditLimitGroup(groupName.trim(), limit);
    setGroupName("");
    setGroupLimit("");
    await load();
  };

  const toggleAccount = (account: BankAccount) => {
    if (tab === "ACTIVE") {
      setConfirm({
        title: `Close ${account.name}?`,
        body: "Its history stays. It must be empty, with no loans, FDs, auto-debits or goal money still using it. You can reopen it any time.",
        confirmLabel: "Close account",
        tone: "amber",
        secure: true,
        run: async () => {
          await closeAccount(account.id);
        },
      });
    } else {
      void reopenAccount(account.id).then(async () => {
        await load();
        refresh();
      });
    }
  };

  const toggleCard = (card: CreditCard, used: number) => {
    if (tab === "ACTIVE") {
      setConfirm({
        title: `Close ${card.name}?`,
        body: used > 0 ? `${formatINR(used)} is still due on this card. Repay it before closing.` : "Its history stays. You can reopen it any time.",
        confirmLabel: "Close card",
        tone: "amber",
        secure: true,
        run: async () => {
          await closeCreditCard(card.id);
        },
      });
    } else {
      void reopenCreditCard(card.id).then(async () => {
        await load();
        refresh();
      });
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmError("");
    if (confirm.secure && !(await confirmIdentity({ title: confirm.confirmLabel, danger: confirm.tone === "rose" }))) return;
    setWorking(true);
    try {
      await confirm.run();
      setConfirm(null);
    } catch (error) {
      setConfirmError(error instanceof Error ? error.message : "That didn't work.");
    } finally {
      await load();
      refresh();
      setWorking(false);
    }
  };

  const visibleAccounts = accounts.filter((account) => (account.status === "CLOSED" ? "CLOSED" : "ACTIVE") === tab);
  const visibleCards = cards.filter((card) => (card.status === "CLOSED" ? "CLOSED" : "ACTIVE") === tab);

  return (
    <Stagger className="space-y-5">
      <PageHeader back eyebrow="Control center" title="Settings" />

      <SecuritySettings />
      <BackupSettings />

      <Section icon={<CalendarRange size={18} />} title="Activity range" description="Default period for the Activity tab. Older records stay saved so balances remain accurate.">
        <Segmented
          size="sm"
          value={defaultPeriod as "DAY" | "WEEK" | "MONTH" | "YEAR"}
          onChange={setPeriod}
          options={[
            { value: "DAY", label: "Today" },
            { value: "WEEK", label: "Week" },
            { value: "MONTH", label: "Month" },
            { value: "YEAR", label: "Year" },
          ]}
        />
      </Section>

      <motion.div variants={rise}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "ACTIVE", label: "Active" },
            { value: "CLOSED", label: "Closed" },
          ]}
        />
      </motion.div>

      <Section icon={<Landmark size={18} />} title="Bank accounts" description="Changes need your PIN or biometrics.">
        <div className="space-y-2">
          {visibleAccounts.map((account) => (
            <div key={account.id} className="flex items-center gap-3 rounded-2xl border border-white/[0.05] bg-white/[0.02] p-3">
              <Monogram name={account.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{account.name}</p>
                <p className="num text-xs text-zinc-500">{formatINR(calculateBalance(transactions, account.id))}</p>
              </div>
              {tab === "ACTIVE" && <EditButton label={`Edit ${account.name}`} onClick={() => setEditing({ kind: "account", account })} />}
              <Button variant="ghost" size="sm" icon={tab === "ACTIVE" ? <Archive size={14} /> : <RotateCcw size={14} />} onClick={() => toggleAccount(account)}>
                {tab === "ACTIVE" ? "Close" : "Reopen"}
              </Button>
            </div>
          ))}
          {visibleAccounts.length === 0 && <p className="py-2 text-center text-sm text-zinc-500">No {tab.toLowerCase()} accounts.</p>}
        </div>
      </Section>

      <Section icon={<Layers size={18} />} title="Shared limit pools" description="Cards from the same bank often share one limit. Group them so utilization is counted once.">
        <div className="space-y-3">
          {groups.map((group) => {
            const members = cards.filter((card) => card.limitGroupId === group.id);
            const used = members.reduce((sum, card) => sum + calculateCreditUsed(transactions, card.id), 0);
            return (
              <div key={group.id} className="rounded-2xl border border-sky-400/15 bg-sky-500/[0.05] p-3.5">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
                    <Layers size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">{group.name}</p>
                    <p className="num text-xs text-zinc-400">
                      {formatINR(used, 0)} used of <span className="text-sky-200">{formatINR(group.totalLimit, 0)}</span>
                    </p>
                  </div>
                  <EditButton label={`Edit ${group.name}`} onClick={() => setEditing({ kind: "pool", group })} />
                  <DeleteButton
                    label={`Remove ${group.name}`}
                    onClick={() =>
                      setConfirm({
                        title: `Remove ${group.name}?`,
                        body: "Assigned cards will return to their individual limits.",
                        confirmLabel: "Remove pool",
                        tone: "rose",
                        secure: true,
                        run: async () => {
                          await deleteCreditLimitGroup(group.id);
                        },
                      })
                    }
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {members.length ? (
                    members.map((card) => (
                      <span key={card.id} className="rounded-full border border-white/[0.07] bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300">
                        {card.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-zinc-500">No cards yet. Edit a card to add it here.</span>
                  )}
                </div>
              </div>
            );
          })}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="grid grid-cols-2 gap-2">
              <Input value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Pool name" />
              <Input value={groupLimit} onChange={(event) => setGroupLimit(event.target.value)} type="number" min="1" prefix="₹" placeholder="Limit" />
            </div>
            <Button aria-label="Create pool" className="!h-auto" icon={<Plus size={18} />} disabled={!groupName.trim() || !(Number(groupLimit) > 0)} onClick={() => void createGroup()} />
          </div>
        </div>
      </Section>

      <Section icon={<CardIcon size={18} />} title="Credit cards" description="Rename, change limits, set billing dates, or put a card into a shared pool. Changes need your PIN or biometrics.">
        <div className="space-y-3">
          {visibleCards.map((card) => {
            const used = calculateCreditUsed(transactions, card.id);
            return (
              <div key={card.id} className="rounded-2xl border border-white/[0.05] bg-white/[0.02] p-3">
                <div className="flex items-center gap-3">
                  <Monogram name={card.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">{card.name}</p>
                    <p className="num text-xs text-zinc-500">{formatINR(used)} outstanding</p>
                  </div>
                  {tab === "ACTIVE" && <EditButton label={`Edit ${card.name}`} onClick={() => setEditing({ kind: "card", card })} />}
                  <Button variant="ghost" size="sm" icon={tab === "ACTIVE" ? <Archive size={14} /> : <RotateCcw size={14} />} onClick={() => toggleCard(card, used)}>
                    {tab === "ACTIVE" ? "Close" : "Reopen"}
                  </Button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                    <p className="text-[11px] text-zinc-500">Card limit</p>
                    <p className="num text-sm font-medium">{formatINR(card.totalLimit, 0)}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                    <p className="text-[11px] text-zinc-500">Limit type</p>
                    <p className="truncate text-sm font-medium">{groups.find((g) => g.id === card.limitGroupId)?.name ?? "Individual"}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                    <p className="text-[11px] text-zinc-500">Statement day</p>
                    <p className={`text-sm font-medium ${card.statementDay ? "" : "text-zinc-500"}`}>{card.statementDay ? ordinal(card.statementDay) : "Not set"}</p>
                  </div>
                  <div className="rounded-xl border border-white/[0.05] bg-black/20 px-3 py-2">
                    <p className="text-[11px] text-zinc-500">Last day to pay</p>
                    <p className={`text-sm font-medium ${card.dueDay ? "" : "text-zinc-500"}`}>{card.dueDay ? ordinal(card.dueDay) : "Not set"}</p>
                  </div>
                </div>
              </div>
            );
          })}
          {visibleCards.length === 0 && <p className="py-2 text-center text-sm text-zinc-500">No {tab.toLowerCase()} cards.</p>}
        </div>
      </Section>

      <p className="pb-2 text-center text-xs text-zinc-600">
        Artha keeps all data on this device. The lock protects the app's screens; it doesn't encrypt stored data.
      </p>

      {editing && (
        <EditSheet
          editing={editing}
          groups={groups}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
            refresh();
          }}
        />
      )}

      {confirm && (
        <Sheet
          onClose={() => { setConfirm(null); setConfirmError(""); }}
          title={confirm.title}
          subtitle={confirm.body}
          icon={confirm.tone === "rose" ? <Trash2 size={20} /> : <Archive size={20} />}
          tone={confirm.tone}
          size="sm"
          footer={
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => { setConfirm(null); setConfirmError(""); }}>
                Cancel
              </Button>
              <Button variant={confirm.tone === "rose" ? "danger" : "warning"} loading={working} onClick={() => void runConfirm()}>
                {confirm.confirmLabel}
              </Button>
            </div>
          }
        >
          {confirmError ? <Notice>{confirmError}</Notice> : undefined}
        </Sheet>
      )}
    </Stagger>
  );
}
