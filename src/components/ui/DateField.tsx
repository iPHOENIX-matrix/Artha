import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { toDateInput } from "./format";

/**
 * Date or month picker with an inline calendar, replacing the browser's native input.
 * Values use the same strings as <input type="date"> ("YYYY-MM-DD") and <input type="month">
 * ("YYYY-MM"), so existing parsing (parseDateInput) keeps working unchanged.
 */

type Mode = "date" | "month";
type Preset = { label: string; value: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const pad = (n: number) => String(n).padStart(2, "0");
const monthKey = (y: number, m: number) => `${y}-${pad(m + 1)}`;
const dayKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

const parse = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return y && m ? new Date(y, m - 1, d || 1) : null;
};

const relative = (value: string) => {
  const date = parse(value);
  if (!date) return "";
  const today = new Date();
  const days = Math.round((date.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (Math.abs(days) < 60) return days > 0 ? `in ${days} days` : `${-days} days ago`;
  const months = Math.round(days / 30.44);
  return months > 0 ? `in ${months} months` : `${-months} months ago`;
};

export default function DateField({
  label,
  value,
  onChange,
  mode = "date",
  min,
  max,
  placeholder,
  hint,
  optional = false,
  presets = [],
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  mode?: Mode;
  /** Earliest allowed value, same format as `value`. */
  min?: string;
  max?: string;
  placeholder?: string;
  hint?: string;
  /** Shows a clear button. */
  optional?: boolean;
  /** Quick picks shown under the calendar. */
  presets?: Preset[];
}) {
  const selected = value ? parse(value) : null;
  const anchor = selected ?? (min ? parse(min) : null) ?? new Date();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ y: anchor.getFullYear(), m: anchor.getMonth() });
  const [panel, setPanel] = useState<"days" | "months">(mode === "month" ? "months" : "days");
  const [direction, setDirection] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  // Re-centre on the selected value each time the calendar opens.
  useEffect(() => {
    if (!open) return;
    const a = (value ? parse(value) : null) ?? (min ? parse(min) : null) ?? new Date();
    setView({ y: a.getFullYear(), m: a.getMonth() });
    setPanel(mode === "month" ? "months" : "days");
    // Bring the opened calendar into view inside the sheet.
    setTimeout(() => rootRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 220);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const today = new Date();
  const todayDay = dayKey(today.getFullYear(), today.getMonth(), today.getDate());
  const todayMonth = monthKey(today.getFullYear(), today.getMonth());

  const outOfRange = (key: string) => {
    const cmpMin = min ? min.slice(0, key.length) : undefined;
    const cmpMax = max ? max.slice(0, key.length) : undefined;
    return Boolean((cmpMin && key < cmpMin) || (cmpMax && key > cmpMax));
  };

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const offset = (first.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(view.y, view.m, 1 - offset + i);
      return { date, key: dayKey(date.getFullYear(), date.getMonth(), date.getDate()), inMonth: date.getMonth() === view.m };
    });
  }, [view]);

  const shift = (delta: number) => {
    setDirection(delta);
    setView((v) => (panel === "months" ? { y: v.y + delta, m: v.m } : { y: v.y + Math.floor((v.m + delta) / 12), m: (((v.m + delta) % 12) + 12) % 12 }));
  };

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  const display = selected
    ? mode === "month"
      ? selected.toLocaleDateString("en-IN", { month: "long", year: "numeric" })
      : selected.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
    : placeholder ?? (mode === "month" ? "Choose a month" : "Choose a date");

  const prevMonth = new Date(view.y, view.m - 1, 1);
  const nextMonth = new Date(view.y, view.m + 1, 1);
  const canPrev = panel === "months" ? !min || String(view.y - 1) >= min.slice(0, 4) : !min || monthKey(prevMonth.getFullYear(), prevMonth.getMonth()) >= min.slice(0, 7);
  const canNext = panel === "months" ? !max || String(view.y + 1) <= max.slice(0, 4) : !max || monthKey(nextMonth.getFullYear(), nextMonth.getMonth()) <= max.slice(0, 7);

  const todayValue = mode === "month" ? todayMonth : todayDay;
  const quick: Preset[] = [...(!outOfRange(todayValue) ? [{ label: mode === "month" ? "This month" : "Today", value: todayValue }] : []), ...presets.filter((p) => !outOfRange(p.value))];

  return (
    <div ref={rootRef} className="block">
      {label && <span className="mb-1.5 block px-1 text-[13px] font-medium text-zinc-400">{label}</span>}
      <div
        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors ${
          open ? "border-violet-400/50 bg-violet-500/[0.07] ring-4 ring-violet-500/10" : "border-white/[0.08] bg-white/[0.04] hover:border-white/[0.14]"
        }`}
      >
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors ${selected ? "bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-lg shadow-violet-500/30" : "bg-white/[0.06] text-zinc-400"}`}>
            <CalendarDays size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-[15px] ${selected ? "font-medium text-white" : "text-zinc-500"}`}>{display}</span>
            {selected && mode === "date" && <span className="block text-[11px] text-zinc-500">{relative(value)}</span>}
          </span>
          <ChevronDown size={16} className={`shrink-0 text-zinc-500 transition-transform duration-300 ${open ? "rotate-180 text-violet-300" : ""}`} />
        </button>
        {optional && value && (
          <button type="button" aria-label="Clear date" onClick={() => onChange("")} className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[0.06] text-zinc-400 transition hover:bg-white/[0.12] hover:text-white">
            <X size={13} />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-3xl border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-3 shadow-card">
              {/* Header */}
              <div className="mb-2 flex items-center justify-between">
                <button type="button" aria-label="Previous" disabled={!canPrev} onClick={() => shift(-1)} className="grid h-9 w-9 place-items-center rounded-xl text-zinc-300 transition hover:bg-white/[0.08] disabled:opacity-25">
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => mode === "date" && setPanel((p) => (p === "days" ? "months" : "days"))}
                  className={`rounded-xl px-3 py-1.5 text-[15px] font-semibold tracking-tight transition ${mode === "date" ? "hover:bg-white/[0.08]" : "cursor-default"}`}
                >
                  {panel === "months" ? view.y : `${new Date(view.y, view.m).toLocaleDateString("en-IN", { month: "long" })} ${view.y}`}
                </button>
                <button type="button" aria-label="Next" disabled={!canNext} onClick={() => shift(1)} className="grid h-9 w-9 place-items-center rounded-xl text-zinc-300 transition hover:bg-white/[0.08] disabled:opacity-25">
                  <ChevronRight size={18} />
                </button>
              </div>

              <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                <motion.div
                  key={`${panel}-${view.y}-${panel === "days" ? view.m : ""}`}
                  custom={direction}
                  initial={{ opacity: 0, x: direction * 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: direction * -24 }}
                  transition={{ duration: 0.18 }}
                >
                  {panel === "days" ? (
                    <>
                      <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-zinc-500">
                        {WEEKDAYS.map((d, i) => (
                          <span key={i} className="py-1">
                            {d}
                          </span>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {cells.map(({ date, key, inMonth }) => {
                          const isSelected = key === value;
                          const isToday = key === todayDay;
                          const disabled = outOfRange(key);
                          return (
                            <motion.button
                              type="button"
                              key={key}
                              disabled={disabled}
                              whileTap={disabled ? undefined : { scale: 0.85 }}
                              onClick={() => pick(key)}
                              className={`num relative grid aspect-square place-items-center rounded-xl text-sm transition-colors ${
                                isSelected
                                  ? "bg-gradient-to-br from-violet-500 to-indigo-500 font-semibold text-white shadow-lg shadow-violet-500/30"
                                  : disabled
                                    ? "text-zinc-700"
                                    : inMonth
                                      ? "text-zinc-200 hover:bg-white/[0.08]"
                                      : "text-zinc-600 hover:bg-white/[0.05]"
                              } ${isToday && !isSelected ? "ring-1 ring-inset ring-violet-400/50 text-violet-200" : ""}`}
                            >
                              {date.getDate()}
                              {isToday && !isSelected && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-violet-400" />}
                            </motion.button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {MONTHS.map((name, m) => {
                        const key = monthKey(view.y, m);
                        const isSelected = mode === "month" ? key === value : view.m === m && selected?.getFullYear() === view.y;
                        const disabled = outOfRange(key);
                        return (
                          <motion.button
                            type="button"
                            key={name}
                            disabled={disabled}
                            whileTap={disabled ? undefined : { scale: 0.92 }}
                            onClick={() => {
                              if (mode === "month") return pick(key);
                              setView({ y: view.y, m });
                              setPanel("days");
                            }}
                            className={`rounded-xl py-3 text-sm font-medium transition-colors ${
                              isSelected
                                ? "bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-lg shadow-violet-500/30"
                                : disabled
                                  ? "text-zinc-700"
                                  : key === todayMonth
                                    ? "text-violet-200 ring-1 ring-inset ring-violet-400/40 hover:bg-white/[0.08]"
                                    : "text-zinc-300 hover:bg-white/[0.08]"
                            }`}
                          >
                            {name}
                          </motion.button>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              {quick.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
                  {quick.map((preset) => (
                    <button
                      type="button"
                      key={preset.label}
                      onClick={() => pick(preset.value)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        value === preset.value ? "border-violet-400/50 bg-violet-500/20 text-white" : "border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {hint && <span className="mt-1.5 block px-1 text-xs leading-relaxed text-zinc-500">{hint}</span>}
    </div>
  );
}

/** Helpers for presets: a date string N months from today (clamped to month end). */
export const monthsFromToday = (months: number) => {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(now.getDate(), last));
  return toDateInput(target.getTime());
};
export const daysFromToday = (days: number) => {
  const now = new Date();
  return toDateInput(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).getTime());
};
