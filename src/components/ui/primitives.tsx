import { forwardRef, useId, type ComponentProps, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { ArrowLeft, AlertTriangle, Info, CheckCircle2, Trash2, Pencil, RefreshCw, type LucideIcon } from "lucide-react";
import { useFinanceStore, type Page } from "../../store/useFinanceStore";

/* ───────── Motion presets ───────── */

export const ease = [0.22, 1, 0.36, 1] as const;

export const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

export const rise = {
  hidden: { opacity: 0, y: 18, filter: "blur(6px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.55, ease } },
};

/** Container that staggers its <Item> children into view. */
export function Stagger({ children, className, ...rest }: HTMLMotionProps<"div">) {
  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className={className} {...rest}>
      {children}
    </motion.div>
  );
}

export function Item({ children, className, ...rest }: HTMLMotionProps<"div">) {
  return (
    <motion.div variants={rise} className={className} {...rest}>
      {children}
    </motion.div>
  );
}

/* ───────── Surfaces ───────── */

export function Card({
  children,
  className = "",
  interactive = false,
  glow,
  ...rest
}: HTMLMotionProps<"div"> & { interactive?: boolean; glow?: "violet" | "emerald" | "rose" | "amber" | "sky" }) {
  const glowClass = glow
    ? {
        violet: "before:bg-violet-500/20",
        emerald: "before:bg-emerald-500/20",
        rose: "before:bg-rose-500/20",
        amber: "before:bg-amber-500/20",
        sky: "before:bg-sky-500/20",
      }[glow]
    : "";
  return (
    <motion.div
      variants={rise}
      whileHover={interactive ? { y: -3, transition: { type: "spring", stiffness: 400, damping: 25 } } : undefined}
      whileTap={interactive ? { scale: 0.985 } : undefined}
      className={`glass hairline-top overflow-hidden p-5 ${
        glow ? `before:pointer-events-none before:absolute before:-right-16 before:-top-16 before:h-40 before:w-40 before:rounded-full before:blur-3xl ${glowClass}` : ""
      } ${interactive ? "cursor-pointer transition-colors hover:border-white/[0.12] hover:bg-white/[0.05]" : ""} ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/* ───────── Buttons ───────── */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success" | "warning";

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-b from-violet-500 to-indigo-600 text-white shadow-[0_10px_30px_-10px_rgba(124,92,255,0.8),inset_0_1px_0_rgba(255,255,255,0.25)] hover:brightness-110",
  secondary: "border border-white/[0.08] bg-white/[0.06] text-zinc-100 hover:bg-white/[0.1]",
  ghost: "text-zinc-300 hover:bg-white/[0.06] hover:text-white",
  danger:
    "bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-[0_10px_30px_-12px_rgba(244,63,94,0.8),inset_0_1px_0_rgba(255,255,255,0.2)] hover:brightness-110",
  success:
    "bg-gradient-to-b from-emerald-400 to-emerald-600 text-white shadow-[0_10px_30px_-12px_rgba(16,185,129,0.8),inset_0_1px_0_rgba(255,255,255,0.25)] hover:brightness-110",
  warning:
    "bg-gradient-to-b from-amber-400 to-amber-600 text-black shadow-[0_10px_30px_-12px_rgba(245,158,11,0.8),inset_0_1px_0_rgba(255,255,255,0.3)] hover:brightness-110",
};

export const Button = forwardRef<
  HTMLButtonElement,
  HTMLMotionProps<"button"> & { variant?: ButtonVariant; size?: "sm" | "md" | "lg"; icon?: ReactNode; loading?: boolean; block?: boolean }
>(function Button({ variant = "primary", size = "md", icon, loading, block, className = "", children, disabled, ...rest }, ref) {
  const sizes = { sm: "h-9 px-3.5 text-[13px] rounded-xl gap-1.5", md: "h-12 px-5 text-[15px] rounded-2xl gap-2", lg: "h-14 px-6 text-base rounded-2xl gap-2.5" };
  return (
    <motion.button
      ref={ref}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      disabled={disabled || loading}
      className={`relative inline-flex select-none items-center justify-center font-medium tracking-tight transition-[filter,background-color,opacity] duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${sizes[size]} ${buttonStyles[variant]} ${block ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        icon
      )}
      {children as ReactNode}
    </motion.button>
  );
});

export function IconButton({ className = "", children, label, ...rest }: HTMLMotionProps<"button"> & { label: string }) {
  return (
    <motion.button
      whileTap={{ scale: 0.88 }}
      whileHover={{ scale: 1.05 }}
      aria-label={label}
      title={label}
      className={`grid h-10 w-10 place-items-center rounded-2xl border border-white/[0.07] bg-white/[0.04] text-zinc-300 backdrop-blur-xl transition-colors hover:bg-white/[0.08] hover:text-white ${className}`}
      {...rest}
    >
      {children as ReactNode}
    </motion.button>
  );
}

/** Small red trash button for list rows. */
export function DeleteButton({ label, className = "", size = "md", ...rest }: HTMLMotionProps<"button"> & { label: string; size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-8 w-8 rounded-xl" : "h-9 w-9 rounded-xl";
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.86 }}
      whileHover={{ scale: 1.06 }}
      aria-label={label}
      title={label}
      className={`group/del relative grid ${box} shrink-0 place-items-center border border-rose-400/25 bg-gradient-to-b from-rose-500/20 to-rose-600/10 text-rose-300 shadow-[0_0_0_0_rgba(244,63,94,0)] transition-[background,box-shadow,color] duration-200 hover:from-rose-500/35 hover:to-rose-600/20 hover:text-rose-100 hover:shadow-[0_6px_20px_-4px_rgba(244,63,94,0.55)] ${className}`}
      {...rest}
    >
      <Trash2 size={size === "sm" ? 14 : 15} strokeWidth={2.2} className="transition-transform duration-200 group-hover/del:-rotate-12" />
    </motion.button>
  );
}

/** Small pencil button that opens an edit sheet. */
export function EditButton({ label, className = "", ...rest }: HTMLMotionProps<"button"> & { label: string }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.86 }}
      whileHover={{ scale: 1.06 }}
      aria-label={label}
      title={label}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-violet-200 transition-colors hover:bg-violet-500/20 hover:text-white ${className}`}
      {...rest}
    >
      <Pencil size={14} strokeWidth={2.2} />
    </motion.button>
  );
}

/* ───────── Page header ───────── */

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  action,
  back,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  back?: Page | true;
}) {
  const setPage = useFinanceStore((s) => s.setPage);
  const goBack = useFinanceStore((s) => s.goBack);
  return (
    <motion.header variants={rise} className="flex items-end justify-between gap-4 pt-2">
      <div className="min-w-0">
        {back && (
          <IconButton
            label="Back"
            onClick={() => (back === true ? goBack() : setPage(back))}
            className="mb-4 h-9 w-9 rounded-xl"
          >
            <ArrowLeft size={16} />
          </IconButton>
        )}
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h1 className="truncate text-[28px] font-semibold leading-tight tracking-[-0.02em] text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </motion.header>
  );
}

/* ───────── Form controls ───────── */

export function Field({ label, hint, children, className = "" }: { label?: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1.5 block px-1 text-[13px] font-medium text-zinc-400">{label}</span>}
      {children}
      {hint && <span className="mt-1.5 block px-1 text-xs leading-relaxed text-zinc-500">{hint}</span>}
    </label>
  );
}

/**
 * True on phones and tablets. There, focusing a field on open pops the on-screen keyboard
 * before the sheet has even arrived, so fields wait for a tap instead.
 */
export const isTouchDevice = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

export const Input = forwardRef<HTMLInputElement, ComponentProps<"input"> & { prefix?: ReactNode }>(function Input(
  { className = "", prefix, autoFocus, ...rest },
  ref,
) {
  const focusOnOpen = autoFocus && !isTouchDevice();
  if (prefix) {
    return (
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-zinc-500">{prefix}</span>
        <input ref={ref} autoFocus={focusOnOpen} className={`field pl-9 ${className}`} {...rest} />
      </div>
    );
  }
  return <input ref={ref} autoFocus={focusOnOpen} className={`field ${className}`} {...rest} />;
});

/** Large centered amount entry used at the top of money sheets. */
export function AmountInput({ value, onChange, autoFocus = true, tone = "violet" }: { value: string; onChange: (value: string) => void; autoFocus?: boolean; tone?: "violet" | "emerald" | "rose" | "amber" | "sky" }) {
  const caret = { violet: "caret-violet-400", emerald: "caret-emerald-400", rose: "caret-rose-400", amber: "caret-amber-400", sky: "caret-sky-400" }[tone];
  return (
    <div className="flex items-baseline justify-center gap-1 py-3">
      <span className="text-3xl font-light text-zinc-500">₹</span>
      <input
        autoFocus={autoFocus && !isTouchDevice()}
        inputMode="decimal"
        type="number"
        min="0"
        step="0.01"
        placeholder="0"
        value={value}
        // Amounts are never negative: drop any minus sign typed or pasted in.
        onChange={(event) => onChange(event.target.value.replace(/-/g, ""))}
        onKeyDown={(event) => { if (event.key === "-" || event.key === "e" || event.key === "E") event.preventDefault(); }}
        style={{ width: `${Math.max(1, value.length || 1) + 0.6}ch` }}
        className={`num max-w-full bg-transparent text-center text-5xl font-semibold tracking-tight text-white outline-none placeholder:text-zinc-700 ${caret}`}
      />
    </div>
  );
}

export { Select } from "./Select";

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors duration-300 ${
        checked ? "bg-gradient-to-r from-violet-500 to-indigo-500 shadow-[0_0_20px_-4px_rgba(139,124,255,0.8)]" : "bg-white/10"
      }`}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 600, damping: 34 }}
        className={`block h-6 w-6 rounded-full bg-white shadow-md ${checked ? "ml-auto" : ""}`}
      />
    </button>
  );
}

/** A row with a title/description on the left and a toggle on the right. */
export function ToggleRow({ title, description, checked, onChange }: { title: ReactNode; description?: ReactNode; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium text-zinc-100">{title}</p>
        {description && <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">{description}</p>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={typeof title === "string" ? title : undefined} />
    </div>
  );
}

/** Pill segmented control with a sliding highlight. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className = "",
  size = "md",
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
}) {
  const id = useId();
  return (
    <div className={`relative flex rounded-2xl border border-white/[0.06] bg-white/[0.035] p-1 backdrop-blur-xl ${className}`}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`relative z-10 flex-1 rounded-xl font-medium transition-colors duration-200 ${size === "sm" ? "px-2 py-1.5 text-xs" : "px-3 py-2.5 text-sm"} ${
              active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
                className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-b from-white/[0.14] to-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_6px_20px_-8px_rgba(0,0,0,0.8)]"
              />
            )}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Large selectable tiles (e.g. choosing between bank and card). */
export function ChoiceGrid<T extends string>({
  options,
  value,
  onChange,
  columns = 2,
}: {
  options: readonly { value: T; label: ReactNode; description?: ReactNode; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  columns?: 2 | 3;
}) {
  return (
    <div className={`grid gap-2 ${columns === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <motion.button
            type="button"
            key={option.value}
            whileTap={{ scale: 0.96 }}
            onClick={() => onChange(option.value)}
            className={`relative overflow-hidden rounded-2xl border p-3 text-left transition-colors ${
              active ? "border-violet-400/50 bg-violet-500/[0.12]" : "border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06]"
            }`}
          >
            {option.icon && <div className={`mb-2 ${active ? "text-violet-300" : "text-zinc-500"}`}>{option.icon}</div>}
            <p className={`text-sm font-medium ${active ? "text-white" : "text-zinc-300"}`}>{option.label}</p>
            {option.description && <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">{option.description}</p>}
            {active && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.9)]" />}
          </motion.button>
        );
      })}
    </div>
  );
}

/* ───────── Data display ───────── */

export function Progress({ value, tone = "violet", className = "", height = "h-2" }: { value: number; tone?: "violet" | "emerald" | "rose" | "amber" | "sky" | "auto"; className?: string; height?: string }) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const resolved = tone === "auto" ? (value > 100 ? "rose" : value > 30 ? "amber" : "emerald") : tone;
  const gradient = {
    violet: "from-violet-500 via-indigo-400 to-sky-400",
    emerald: "from-emerald-500 to-teal-300",
    rose: "from-rose-600 to-orange-400",
    amber: "from-amber-500 to-yellow-300",
    sky: "from-sky-500 to-cyan-300",
  }[resolved];
  return (
    <div className={`relative w-full overflow-hidden rounded-full bg-white/[0.07] ${height} ${className}`}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 1.2, ease, delay: 0.15 }}
        className={`relative h-full rounded-full bg-gradient-to-r ${gradient}`}
      >
        <span className="absolute inset-0 animate-shimmer rounded-full bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.35),transparent)] bg-[length:200%_100%]" />
      </motion.div>
    </div>
  );
}

/** Circular progress ring. */
export function Ring({
  value,
  size = 72,
  stroke = 7,
  tone = "violet",
  trail = 0,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: "violet" | "emerald" | "rose" | "amber" | "sky";
  /** Extra percent drawn in green right after `value`, e.g. the part already paid back. */
  trail?: number;
  children?: ReactNode;
}) {
  const id = useId();
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const trailEnd = Math.max(clamped, Math.min(100, clamped + (Number.isFinite(trail) ? Math.max(0, trail) : 0)));
  const stops = {
    violet: ["#a78bfa", "#38bdf8"],
    emerald: ["#34d399", "#5eead4"],
    rose: ["#fb7185", "#fb923c"],
    amber: ["#fbbf24", "#fde68a"],
    sky: ["#38bdf8", "#67e8f9"],
  }[tone];
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={stops[0]} />
            <stop offset="100%" stopColor={stops[1]} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} fill="none" />
        {trailEnd > clamped && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#34d399"
            strokeOpacity={0.55}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: circumference * (1 - trailEnd / 100) }}
            transition={{ duration: 1.4, ease, delay: 0.2 }}
          />
        )}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={`url(#ring-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped / 100) }}
          transition={{ duration: 1.4, ease, delay: 0.2 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Badge({ children, tone = "zinc", pulse = false }: { children: ReactNode; tone?: "zinc" | "violet" | "emerald" | "rose" | "amber" | "sky"; pulse?: boolean }) {
  const styles = {
    zinc: "border-white/10 bg-white/[0.06] text-zinc-300",
    violet: "border-violet-400/25 bg-violet-500/10 text-violet-200",
    emerald: "border-emerald-400/25 bg-emerald-500/10 text-emerald-300",
    rose: "border-rose-400/25 bg-rose-500/10 text-rose-300",
    amber: "border-amber-400/25 bg-amber-500/10 text-amber-300",
    sky: "border-sky-400/25 bg-sky-500/10 text-sky-300",
  }[tone];
  const dot = { zinc: "bg-zinc-400", violet: "bg-violet-400", emerald: "bg-emerald-400", rose: "bg-rose-400", amber: "bg-amber-400", sky: "bg-sky-400" }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${styles}`}>
      {pulse && (
        <span className="relative flex h-1.5 w-1.5">
          <span className={`absolute inset-0 animate-pulse-ring rounded-full ${dot}`} />
          <span className={`relative h-1.5 w-1.5 rounded-full ${dot}`} />
        </span>
      )}
      {children}
    </span>
  );
}

/** Pill that says a payment happens on its own: a slowly turning sync icon in a gradient chip. */
export function AutoPayBadge({ on = true, onLabel = "Autopay", offLabel = "Manual" }: { on?: boolean; onLabel?: string; offLabel?: string }) {
  if (!on) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] py-0.5 pl-0.5 pr-2.5 text-[11px] font-medium text-zinc-400">
        <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-white/[0.08] text-zinc-400">
          <RefreshCw size={10} strokeWidth={2.5} />
        </span>
        {offLabel}
      </span>
    );
  }
  return (
    <span
      title="Charged automatically on each renewal"
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-300/25 bg-gradient-to-r from-emerald-400/15 to-teal-400/[0.04] py-0.5 pl-0.5 pr-2.5 text-[11px] font-semibold tracking-wide text-emerald-200 shadow-[0_0_16px_-6px_rgba(52,211,153,0.7)]"
    >
      <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-gradient-to-br from-emerald-300 to-teal-500 text-ink-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]">
        <RefreshCw size={10} strokeWidth={3} className="animate-[spin_6s_linear_infinite]" />
      </span>
      {onLabel}
    </span>
  );
}

/** Small tinted icon tile used before a secondary label, e.g. the card or bank a bill is paid from. */
export function IconChip({ icon: Icon, tone = "zinc" }: { icon: LucideIcon; tone?: "zinc" | "violet" | "sky" | "amber" }) {
  const styles = {
    zinc: "from-white/[0.12] to-white/[0.03] text-zinc-300",
    violet: "from-violet-400/30 to-indigo-500/10 text-violet-200",
    sky: "from-sky-400/30 to-cyan-500/10 text-sky-200",
    amber: "from-amber-300/30 to-orange-500/10 text-amber-200",
  }[tone];
  return (
    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border border-white/[0.08] bg-gradient-to-br ${styles}`}>
      <Icon size={11} strokeWidth={2.25} />
    </span>
  );
}

export function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: "emerald" | "rose" | "amber" | "violet" }) {
  const color = tone ? { emerald: "text-emerald-300", rose: "text-rose-300", amber: "text-amber-300", violet: "text-violet-200" }[tone] : "text-white";
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">{label}</p>
      <p className={`num mt-1 truncate text-[15px] font-semibold ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}

export function Notice({ tone = "rose", title, children }: { tone?: "rose" | "amber" | "sky" | "emerald"; title?: ReactNode; children?: ReactNode }) {
  const styles = {
    rose: "border-rose-400/20 bg-rose-500/[0.08] text-rose-200",
    amber: "border-amber-400/20 bg-amber-500/[0.08] text-amber-200",
    sky: "border-sky-400/20 bg-sky-500/[0.08] text-sky-200",
    emerald: "border-emerald-400/20 bg-emerald-500/[0.08] text-emerald-200",
  }[tone];
  const Icon = tone === "sky" ? Info : tone === "emerald" ? CheckCircle2 : AlertTriangle;
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 400, damping: 28 }}
      className={`flex gap-3 rounded-2xl border p-3.5 text-sm ${styles}`}
    >
      <Icon size={17} className="mt-0.5 shrink-0" />
      <div className="min-w-0 leading-relaxed">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? "mt-0.5 opacity-80" : ""}>{children}</div>}
      </div>
    </motion.div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <motion.div variants={rise} className="flex flex-col items-center px-6 py-14 text-center">
      <div className="relative mb-5">
        <div className="absolute inset-0 scale-150 rounded-full bg-violet-500/20 blur-2xl" />
        <div className="relative grid h-16 w-16 animate-float place-items-center rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.1] to-white/[0.02] text-violet-200">
          {icon}
        </div>
      </div>
      <p className="text-base font-medium text-white">{title}</p>
      {description && <p className="mt-1 max-w-xs text-sm leading-relaxed text-zinc-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

/** Two-column key/value list used inside summaries. */
export function KeyValue({ rows }: { rows: { label: ReactNode; value: ReactNode; strong?: boolean; tone?: "emerald" | "rose" }[] }) {
  return (
    <div className="space-y-2.5">
      {rows.map((row, index) => (
        <div key={index} className={`flex items-center justify-between gap-3 text-sm ${row.strong ? "border-t border-white/[0.06] pt-2.5" : ""}`}>
          <span className={row.strong ? "font-medium text-zinc-200" : "text-zinc-500"}>{row.label}</span>
          <span className={`num text-right ${row.strong ? "text-base font-semibold text-white" : row.tone === "emerald" ? "text-emerald-300" : row.tone === "rose" ? "text-rose-300" : "text-zinc-200"}`}>
            {row.value}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Section title inside a page. */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <motion.div variants={rise} className="flex items-center justify-between px-1 pt-2">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{children}</h2>
      {action}
    </motion.div>
  );
}
