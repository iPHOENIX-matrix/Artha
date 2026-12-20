import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ShieldCheck, X } from "lucide-react";
import { create } from "zustand";
import PinPad from "./PinPad";
import { lockoutRemaining, readLock, unlockWithBiometrics, verifyPin } from "./lock";

/** One line of "what is about to change", shown so you confirm exactly what you're approving. */
export type Change = { label: string; from?: string; to: string };

type Request = { title: string; changes: Change[]; danger?: boolean; resolve: (ok: boolean) => void };

const useConfirmStore = create<{ request: Request | null }>(() => ({ request: null }));

/**
 * Asks for the PIN (or device biometrics) before a sensitive change is saved.
 * Resolves true only once the owner is verified; false if they cancel.
 *
 *   if (!(await confirmIdentity({ title: "Change card limit", changes }))) return;
 */
export const confirmIdentity = (options: { title: string; changes?: Change[]; danger?: boolean }) =>
  new Promise<boolean>((resolve) => {
    // A newer request replaces an older one; the older caller is told it was cancelled.
    useConfirmStore.getState().request?.resolve(false);
    useConfirmStore.setState({ request: { title: options.title, changes: options.changes ?? [], danger: options.danger, resolve } });
  });

/** Only the fields that actually differ, ready for confirmIdentity. */
export const diffChanges = (rows: { label: string; from: string; to: string }[]): Change[] => rows.filter((row) => row.from !== row.to);

const formatCountdown = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s` : `${seconds}s`;
};

/** Mount once inside the unlocked app. */
export function ConfirmIdentityHost() {
  const request = useConfirmStore((s) => s.request);
  // If the app locks while a prompt is open, treat it as cancelled.
  useEffect(
    () => () => {
      useConfirmStore.getState().request?.resolve(false);
      useConfirmStore.setState({ request: null });
    },
    [],
  );
  return createPortal(<AnimatePresence>{request && <Prompt key="confirm" request={request} />}</AnimatePresence>, document.body);
}

function Prompt({ request }: { request: Request }) {
  const config = readLock();
  const hasBiometric = Boolean(config?.biometricId);
  const [message, setMessage] = useState("");
  const [lockout, setLockout] = useState(lockoutRemaining());
  const [verified, setVerified] = useState(false);
  const settled = useRef(false);

  const finish = useCallback(
    (ok: boolean) => {
      if (settled.current) return;
      settled.current = true;
      request.resolve(ok);
      // Let the success tick show briefly before closing.
      setTimeout(() => useConfirmStore.setState((s) => (s.request === request ? { request: null } : s)), ok ? 380 : 0);
    },
    [request],
  );

  // Keep typing from landing in the form behind, and let Escape cancel only this prompt.
  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        finish(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [finish]);

  useEffect(() => {
    if (lockout <= 0) return;
    const timer = setInterval(() => {
      const left = lockoutRemaining();
      setLockout(left);
      if (left <= 0) setMessage("");
    }, 500);
    return () => clearInterval(timer);
  }, [lockout]);

  const tryBiometric = useCallback(async () => {
    if (await unlockWithBiometrics()) {
      setVerified(true);
      finish(true);
    }
  }, [finish]);

  useEffect(() => {
    if (hasBiometric && lockoutRemaining() <= 0) void tryBiometric();
  }, [hasBiometric, tryBiometric]);

  const onComplete = async (pin: string) => {
    const result = await verifyPin(pin);
    if (result.ok) {
      setVerified(true);
      finish(true);
      return true;
    }
    if (result.lockedUntil > Date.now()) {
      setLockout(result.lockedUntil - Date.now());
      setMessage("Too many attempts.");
    } else {
      setMessage(result.attemptsLeft <= 2 ? `Wrong PIN · ${result.attemptsLeft} ${result.attemptsLeft === 1 ? "try" : "tries"} left` : "Wrong PIN");
    }
    return false;
  };

  const accent = request.danger ? "from-rose-500 to-orange-500 shadow-rose-500/40" : "from-violet-500 to-indigo-500 shadow-violet-500/40";

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center sm:items-center sm:p-6">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/70 backdrop-blur-md"
        onClick={() => finish(false)}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Confirm it's you"
        initial={{ y: "100%", opacity: 0.6 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: "100%", opacity: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        className="relative w-full max-w-md overflow-hidden rounded-t-[2rem] border border-white/[0.08] bg-ink-850/95 px-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-5 shadow-lift backdrop-blur-2xl sm:rounded-[2rem]"
      >
        <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-violet-600/25 blur-3xl" />
        <button
          onClick={() => finish(false)}
          aria-label="Cancel"
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-white/[0.06] text-zinc-400 transition hover:bg-white/[0.1] hover:text-white"
        >
          <X size={16} />
        </button>

        <div className="relative flex flex-col items-center text-center">
          <motion.span
            animate={verified ? { scale: [1, 1.15, 1] } : {}}
            className={`grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br ${verified ? "from-emerald-400 to-teal-500 shadow-emerald-500/40" : accent} text-white shadow-lg`}
          >
            <ShieldCheck size={26} />
          </motion.span>
          <h2 className="mt-3 text-lg font-semibold tracking-tight">{verified ? "Confirmed" : "Confirm it's you"}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">{request.title}</p>
        </div>

        {request.changes.length > 0 && (
          <div className="relative mt-4 max-h-40 space-y-1.5 overflow-y-auto rounded-2xl border border-white/[0.06] bg-black/25 p-3">
            {request.changes.map((change) => (
              <div key={change.label} className="flex items-center justify-between gap-3 text-xs">
                <span className="shrink-0 text-zinc-500">{change.label}</span>
                <span className="flex min-w-0 items-center gap-1.5 text-right">
                  {change.from !== undefined && (
                    <>
                      <span className="num truncate text-zinc-500 line-through decoration-zinc-600">{change.from}</span>
                      <ArrowRight size={12} className="shrink-0 text-zinc-600" />
                    </>
                  )}
                  <span className={`num truncate font-medium ${request.danger ? "text-rose-200" : "text-white"}`}>{change.to}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="relative mb-5 mt-4 h-5 text-center text-sm">
          <AnimatePresence mode="wait">
            <motion.p
              key={lockout > 0 ? "lock" : message || "hint"}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={lockout > 0 || message ? "text-rose-300" : "text-zinc-500"}
            >
              {lockout > 0 ? `Too many attempts · try again in ${formatCountdown(lockout)}` : message || (hasBiometric ? "Use biometrics or enter your PIN" : "Enter your PIN to save")}
            </motion.p>
          </AnimatePresence>
        </div>

        <PinPad compact length={config?.pinLength ?? 4} onComplete={onComplete} disabled={lockout > 0 || verified} onBiometric={hasBiometric ? () => void tryBiometric() : undefined} />
      </motion.div>
    </div>
  );
}
