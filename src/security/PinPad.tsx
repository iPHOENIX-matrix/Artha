import { useCallback, useEffect, useState, type ReactNode } from "react";
import { motion, useAnimationControls } from "framer-motion";
import { Delete, Fingerprint } from "lucide-react";

const buzz = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
};

/**
 * Numeric keypad with PIN dots. Calls onComplete when `length` digits are entered.
 * onComplete returns false (or a message) to reject: the dots shake and clear.
 */
export default function PinPad({
  length,
  onComplete,
  disabled = false,
  onBiometric,
  footer,
  compact = false,
}: {
  length: number;
  onComplete: (pin: string) => Promise<boolean | string> | boolean | string;
  disabled?: boolean;
  onBiometric?: () => void;
  footer?: ReactNode;
  /** Smaller keys and spacing, for use inside a sheet. */
  compact?: boolean;
}) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const controls = useAnimationControls();

  const submit = useCallback(
    async (value: string) => {
      setBusy(true);
      const result = await onComplete(value);
      setBusy(false);
      if (result === true) {
        setSuccess(true);
        buzz(15);
        return;
      }
      buzz([40, 60, 40]);
      await controls.start({ x: [0, -14, 12, -10, 8, -4, 0], transition: { duration: 0.45 } });
      setPin("");
    },
    [controls, onComplete],
  );

  const press = useCallback(
    (digit: string) => {
      if (disabled || busy || success) return;
      buzz(8);
      setPin((current) => (current.length >= length ? current : current + digit));
    },
    [busy, disabled, length, success],
  );

  // Submit once the last digit lands. Done in an effect, not inside the setPin updater,
  // so the parent's state changes never happen during a render.
  useEffect(() => {
    if (pin.length === length && !busy && !success) void submit(pin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  const backspace = useCallback(() => {
    if (disabled || busy || success) return;
    buzz(5);
    setPin((current) => current.slice(0, -1));
  }, [busy, disabled, success]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") backspace();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, backspace]);

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div className={`flex flex-col items-center ${disabled ? "pointer-events-none opacity-40" : ""}`}>
      <motion.div animate={controls} className={`${compact ? "mb-6" : "mb-10"} flex h-5 items-center gap-4`} aria-live="polite" aria-label={`${pin.length} of ${length} digits entered`}>
        {Array.from({ length }).map((_, index) => {
          const filled = index < pin.length;
          return (
            <motion.span
              key={index}
              animate={{ scale: filled ? 1 : 0.7, backgroundColor: success ? "#34d399" : filled ? "#ffffff" : "rgba(255,255,255,0)" }}
              transition={{ type: "spring", stiffness: 600, damping: 25 }}
              className={`h-3.5 w-3.5 rounded-full border ${filled ? "border-transparent shadow-[0_0_12px_rgba(255,255,255,0.6)]" : "border-white/30"}`}
            />
          );
        })}
      </motion.div>

      <div className={`grid grid-cols-3 ${compact ? "gap-x-6 gap-y-3" : "gap-x-7 gap-y-4"}`}>
        {keys.map((digit) => (
          <Key key={digit} compact={compact} onClick={() => press(digit)}>
            {digit}
          </Key>
        ))}
        {onBiometric ? (
          <Key onClick={onBiometric} subtle compact={compact} label="Use biometrics">
            <Fingerprint size={28} className="text-violet-300" />
          </Key>
        ) : (
          <span />
        )}
        <Key compact={compact} onClick={() => press("0")}>0</Key>
        <Key onClick={backspace} subtle compact={compact} label="Delete digit">
          <Delete size={24} />
        </Key>
      </div>
      {footer && <div className="mt-8">{footer}</div>}
    </div>
  );
}

function Key({ children, onClick, subtle = false, label, compact = false }: { children: ReactNode; onClick: () => void; subtle?: boolean; label?: string; compact?: boolean }) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      onClick={onClick}
      whileTap={{ scale: 0.86, backgroundColor: "rgba(255,255,255,0.18)" }}
      transition={{ type: "spring", stiffness: 700, damping: 30 }}
      className={`grid ${compact ? "h-16 w-16 text-[24px]" : "h-[4.5rem] w-[4.5rem] text-[28px]"} select-none place-items-center rounded-full font-light text-white outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
        subtle ? "bg-transparent text-zinc-300" : "border border-white/[0.08] bg-white/[0.06] backdrop-blur-xl"
      }`}
    >
      {children}
    </motion.button>
  );
}
