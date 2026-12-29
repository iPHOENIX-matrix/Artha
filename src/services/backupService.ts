import { db } from "../db/db";

const TABLES = [
  "accounts",
  "creditCards",
  "creditLimitGroups",
  "transactions",
  "fds",
  "limits",
  "plans",
  "planTransactions",
  "subscriptions",
  "loans",
  "loanPayments",
  "cardEmis",
] as const;
type TableName = (typeof TABLES)[number];

export type Backup = {
  app: "Artha";
  format: 1;
  exportedAt: number;
  tables: Record<TableName, Record<string, unknown>[]>;
};

const LAST_BACKUP_KEY = "artha.lastBackupAt";
export const getLastBackupAt = () => Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0;

const stamp = () => new Date().toISOString().slice(0, 10);

const download = (content: string, filename: string, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Everything except the app-lock PIN, which stays on this device. */
export const createBackup = async (): Promise<Backup> => {
  const entries = await Promise.all(TABLES.map(async (name) => [name, await db.table(name).toArray()] as const));
  return { app: "Artha", format: 1, exportedAt: Date.now(), tables: Object.fromEntries(entries) as Backup["tables"] };
};

export const downloadBackup = async () => {
  const backup = await createBackup();
  download(JSON.stringify(backup), `artha-backup-${stamp()}.json`, "application/json");
  localStorage.setItem(LAST_BACKUP_KEY, String(backup.exportedAt));
  return backup;
};

/** Fields that must be real numbers (not text) for balances and schedules to compute. */
const NUMBER_FIELDS: Partial<Record<TableName, string[]>> = {
  creditCards: ["totalLimit"],
  creditLimitGroups: ["totalLimit"],
  transactions: ["amount", "createdAt"],
  fds: ["amount", "createdAt", "maturityDate"],
  plans: ["targetAmount", "savedAmount", "createdAt"],
  planTransactions: ["amount", "createdAt"],
  subscriptions: ["amount", "renewalDate"],
  loans: ["principalAmount", "annualInterestRate", "tenureMonths", "startDate", "trackingStartedAt", "firstDueDate", "dueDay"],
  cardEmis: ["principal", "annualRate", "tenureMonths", "emi", "purchasedAt", "firstInstallmentAt", "billingDay", "chargedCount"],
  loanPayments: ["amount", "paidAt", "principalApplied", "interestPaid", "feePaid", "advanceCredit"],
};
const TRANSACTION_TYPES = new Set(["INCOME", "EXPENSE", "TRANSFER", "CREDIT_SPEND", "CREDIT_REPAY", "FD_BOOKED", "LOAN_DISBURSEMENT", "LOAN_PAYMENT"]);

const checkRow = (table: TableName, row: unknown): string | null => {
  if (!row || typeof row !== "object") return "not a record";
  const record = row as Record<string, unknown>;
  if (typeof record.id !== "string" || !record.id) return "missing id";
  for (const field of NUMBER_FIELDS[table] ?? []) {
    if (typeof record[field] !== "number" || !Number.isFinite(record[field])) return `${field} isn't a number`;
  }
  if (table === "transactions") {
    if (!TRANSACTION_TYPES.has(record.type as string)) return "unknown type";
    if ((record.amount as number) < 0) return "negative amount";
  }
  return null;
};

/** Reads and checks a backup file without changing anything. */
export const parseBackup = async (file: File): Promise<Backup> => {
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("That file isn't a valid Artha backup.");
  }
  const backup = data as Partial<Backup>;
  if (!backup || backup.app !== "Artha" || backup.format !== 1 || typeof backup.tables !== "object" || !backup.tables) {
    throw new Error("That file isn't an Artha backup.");
  }
  for (const name of TABLES) {
    const rows = (backup.tables as Record<string, unknown>)[name] ?? [];
    if (!Array.isArray(rows)) throw new Error(`The backup's ${name} data is damaged.`);
    rows.forEach((row, index) => {
      const problem = checkRow(name, row);
      if (problem) throw new Error(`The backup's ${name} data is damaged (row ${index + 1}: ${problem}). Nothing was changed.`);
    });
    (backup.tables as Record<string, unknown>)[name] = rows;
  }
  return backup as Backup;
};

/** Replaces all data on this device with the backup, in one step: it either fully succeeds or changes nothing. */
export const restoreBackup = async (backup: Backup) => {
  await db.transaction("rw", TABLES.map((name) => db.table(name)), async () => {
    for (const name of TABLES) {
      await db.table(name).clear();
      await db.table(name).bulkAdd(backup.tables[name]);
    }
  });
};

const csvCell = (value: unknown) => {
  const text = value === undefined || value === null ? "" : String(value);
  // Quote everything; neutralise leading formula characters so spreadsheets don't execute them.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const downloadTransactionsCsv = async () => {
  const [transactions, accounts, cards, loans] = await Promise.all([db.transactions.toArray(), db.accounts.toArray(), db.creditCards.toArray(), db.loans.toArray()]);
  const name = (list: { id: string; name?: string; lender?: string }[], id?: string) => {
    const item = id ? list.find((entry) => entry.id === id) : undefined;
    return item?.name ?? item?.lender ?? "";
  };
  const rows = [...transactions]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((t) => {
      const d = new Date(t.createdAt);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      return [date, time, t.type, t.amount, t.category, name(accounts, t.bankAccountId), name(accounts, t.toBankAccountId), name(cards, t.creditCardId), name(loans, t.loanId)];
    });
  const header = ["Date", "Time", "Type", "Amount", "Category", "Bank account", "To account", "Credit card", "Loan"];
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  download(`﻿${csv}`, `artha-transactions-${stamp()}.csv`, "text/csv;charset=utf-8");
};
