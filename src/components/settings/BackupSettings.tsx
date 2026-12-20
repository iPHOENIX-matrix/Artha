import { useRef, useState } from "react";
import { DatabaseBackup, Download, FileSpreadsheet, Upload } from "lucide-react";
import { downloadBackup, downloadTransactionsCsv, getLastBackupAt, parseBackup, restoreBackup, type Backup } from "../../services/backupService";
import { useFinanceStore } from "../../store/useFinanceStore";
import Sheet from "../ui/Sheet";
import { Button, Card, Notice } from "../ui/primitives";
import { formatDate } from "../ui/format";

const DAY = 864e5;

export default function BackupSettings() {
  const refresh = useFinanceStore((s) => s.refresh);
  const fileRef = useRef<HTMLInputElement>(null);
  const [lastBackupAt, setLastBackupAt] = useState(getLastBackupAt);
  const [busy, setBusy] = useState<"backup" | "csv" | "restore" | null>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [message, setMessage] = useState<{ tone: "rose" | "emerald"; text: string } | null>(null);

  const stale = !lastBackupAt || Date.now() - lastBackupAt > 30 * DAY;

  const run = async (kind: "backup" | "csv", task: () => Promise<unknown>) => {
    setBusy(kind);
    setMessage(null);
    try {
      await task();
      if (kind === "backup") setLastBackupAt(getLastBackupAt());
    } catch (error) {
      setMessage({ tone: "rose", text: error instanceof Error ? error.message : "Export failed." });
    } finally {
      setBusy(null);
    }
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    try {
      setPending(await parseBackup(file));
    } catch (error) {
      setMessage({ tone: "rose", text: error instanceof Error ? error.message : "Could not read that file." });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const confirmRestore = async () => {
    if (!pending) return;
    setBusy("restore");
    try {
      await restoreBackup(pending);
      setPending(null);
      setMessage({ tone: "emerald", text: `Restored the backup from ${formatDate(pending.exportedAt)}.` });
      refresh();
    } catch (error) {
      setMessage({ tone: "rose", text: error instanceof Error ? `Restore failed, nothing was changed. ${error.message}` : "Restore failed, nothing was changed." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
          <DatabaseBackup size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold tracking-tight">Backup</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">
            Your data lives only in this browser. Save a backup file to keep it safe or move it to another device.
          </p>
        </div>
      </div>

      <div className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs ${stale ? "border-amber-400/20 bg-amber-500/[0.08] text-amber-200" : "border-white/[0.06] bg-black/20 text-zinc-400"}`}>
        <span>Last backup</span>
        <span className="font-medium">{lastBackupAt ? formatDate(lastBackupAt) : "Never"}</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" icon={<Download size={15} />} loading={busy === "backup"} onClick={() => void run("backup", downloadBackup)}>
          Back up
        </Button>
        <Button variant="secondary" icon={<Upload size={15} />} onClick={() => fileRef.current?.click()}>
          Restore
        </Button>
      </div>
      <Button block variant="ghost" icon={<FileSpreadsheet size={15} />} loading={busy === "csv"} onClick={() => void run("csv", downloadTransactionsCsv)}>
        Export transactions as CSV
      </Button>
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => void pickFile(event.target.files?.[0])} />

      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      {pending && (
        <Sheet
          onClose={() => setPending(null)}
          title="Replace all data?"
          subtitle={`Everything in Artha on this device will be replaced with the backup from ${formatDate(pending.exportedAt)}. Your PIN stays the same.`}
          icon={<Upload size={20} />}
          tone="amber"
          size="sm"
          footer={
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" onClick={() => setPending(null)}>
                Cancel
              </Button>
              <Button variant="warning" loading={busy === "restore"} onClick={() => void confirmRestore()}>
                Replace
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { label: "Accounts", value: pending.tables.accounts.length },
              { label: "Cards", value: pending.tables.creditCards.length },
              { label: "Transactions", value: pending.tables.transactions.length },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-white/[0.06] bg-black/20 py-3">
                <p className="num text-lg font-semibold">{item.value}</p>
                <p className="text-[11px] text-zinc-500">{item.label}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-zinc-500">Tip: back up your current data first if you might want it later.</p>
        </Sheet>
      )}
    </Card>
  );
}
