export const formatINR = (value: number, maximumFractionDigits = 2) => {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  // Paise always show as two digits ("₹80,998.50", not "₹80,998.5"); whole rupees show none.
  const hasPaise = maximumFractionDigits >= 2 && Math.round(abs * 100) % 100 !== 0;
  const text = abs.toLocaleString("en-IN", { minimumFractionDigits: hasPaise ? 2 : 0, maximumFractionDigits });
  // "−₹1,200", never "₹-1,200"; and no "−₹0" for tiny rounding leftovers.
  return safe < 0 && text !== "0" ? `−₹${text}` : `₹${text}`;
};

/** Compact Indian notation: ₹1.2L, ₹3.4Cr */
export const formatCompactINR = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(abs >= 1e8 ? 1 : 2)}Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(abs >= 1e6 ? 1 : 2)}L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}K`;
  return `${sign}₹${abs.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
};

export const formatDate = (timestamp: number, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
  new Date(timestamp).toLocaleDateString("en-IN", options);

export const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};

/**
 * Parse a value from <input type="date"> ("YYYY-MM-DD") or <input type="month"> ("YYYY-MM")
 * as LOCAL midnight. `new Date("2025-01-15")` is UTC midnight, which lands on the previous
 * day in time zones behind UTC.
 */
export const parseDateInput = (value: string): number => {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m) return NaN;
  return new Date(y, m - 1, d || 1).getTime();
};

/** Format a timestamp for <input type="date"> in local time. */
export const toDateInput = (timestamp: number) => {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
