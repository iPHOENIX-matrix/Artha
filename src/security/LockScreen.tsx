import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Fingerprint, ShieldCheck, Lock, TriangleAlert } from "lucide-react";
import PinPad from "./PinPad";
import { biometricsSupported, eraseAllData, enableBiometrics, isWeakPin, lockoutRemaining, readLock, setPin, unlockWithBiometrics, verifyPin } from "./lock";
import { useLockStore } from "./useLockStore";
import Backdrop from "../components/layout/Backdrop";
import Sheet from "../components/ui/Sheet";
import { Button, Input, Notice, Segmented } from "../components/ui/primitives";

const Logo = () => (
  <div className="relative mx-auto mb-6 h-20 w-20">
    <div className="absolute inset-0 animate-[spin_8s_linear_infinite] rounded-[1.75rem] bg-[conic-gradient(from_0deg,#8b5cf6,#38bdf8,#34d399,#a78bfa,#8b5cf6)] opacity-80 blur-md" />
    <div className="absolute inset-0 grid place-items-center rounded-[1.75rem] border border-white/15 bg-gradient-to-br from-violet-600 via-indigo-600 to-sky-600 shadow-glow">
      <span className="font-display text-4xl italic text-white">₹</span>
    </div>
  </div>
);

const formatCountdown = (ms: number) => {
  const seconds = Math.ceil(ms / 1000);
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s` : `${seconds}s`;
};

/* ───────── Unlock ───────── */

function Unlock() {
  const unlock = useLockStore((s) => s.unlock);
  const config = readLock();
  const [message, setMessage] = useState("");
  const [lockout, setLockout] = useState(lockoutRemaining());
  const [showReset, setShowReset] = useState(false);
  const hasBiometric = Boolean(config?.biometricId);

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
    if (await unlockWithBiometrics()) unlock();
  }, [unlock]);

  // Offer biometrics straight away; browsers that need a tap will just ignore this.
  useEffect(() => {
    if (hasBiometric && lockoutRemaining() <= 0) void tryBiometric();
  }, [hasBiometric, tryBiometric]);

  const onComplete = async (pin: string) => {
    const result = await verifyPin(pin);
    if (result.ok) {
      setTimeout(unlock, 180);
      return true;
    }
    if (result.lockedUntil > Date.now()) {
      setLockout(result.lockedUntil - Date.now());
      setMessage("Too many attempts.");
    } else {
      setMessage(result.attemptsLeft <= 2 ? `Wrong PIN · ${result.attemptsLeft} ${result.attemptsLeft === 1 ? "try" : "tries"} before a timeout` : "Wrong PIN");
    }
    return false;
  };

  const now = new Date();

  return (
    <>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="text-center">
        <p className="num text-5xl font-extralight tracking-tight text-white/90">{now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</p>
        <p className="mb-10 mt-1 text-sm text-zinc-500">{now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
        <Logo />
        <h1 className="text-xl font-semibold tracking-tight">Artha is locked</h1>
        <div className="mb-8 mt-1 h-5 text-sm">
          <AnimatePresence mode="wait">
            <motion.p key={lockout > 0 ? "lock" : message || "hint"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={lockout > 0 || message ? "text-rose-300" : "text-zinc-500"}>
              {lockout > 0 ? `Too many attempts · try again in ${formatCountdown(lockout)}` : message || "Enter your PIN"}
            </motion.p>
          </AnimatePresence>
        </div>
      </motion.div>

      <PinPad
        length={config?.pinLength ?? 4}
        onComplete={onComplete}
        disabled={lockout > 0}
        onBiometric={hasBiometric ? () => void tryBiometric() : undefined}
        footer={
          <button onClick={() => setShowReset(true)} className="text-xs font-medium text-zinc-500 transition hover:text-zinc-300">
            Forgot PIN?
          </button>
        }
      />

      {showReset && <ResetSheet onClose={() => setShowReset(false)} />}
    </>
  );
}

function ResetSheet({ onClose }: { onClose: () => void }) {
  const [confirmText, setConfirmText] = useState("");
  const [erasing, setErasing] = useState(false);
  return (
    <Sheet
      onClose={onClose}
      title="Forgot your PIN?"
      subtitle="Artha keeps everything on this device only, so there's no way to recover the PIN."
      icon={<TriangleAlert size={20} />}
      tone="rose"
      size="sm"
      footer={
        <Button
          variant="danger"
          block
          size="lg"
          loading={erasing}
          disabled={confirmText.trim().toUpperCase() !== "ERASE"}
          onClick={async () => {
            setErasing(true);
            await eraseAllData();
            window.location.reload();
          }}
        >
          Erase everything and start over
        </Button>
      }
    >
      <Notice tone="rose" title="This deletes all your Artha data">
        Accounts, cards, transactions, loans, FDs, goals and subscriptions on this device will be permanently removed. This cannot be undone.
      </Notice>
      <Input value={confirmText} onChange={(event) => setConfirmText(event.target.value)} placeholder="Type ERASE to confirm" autoCapitalize="characters" />
    </Sheet>
  );
}

/* ───────── First-time setup ───────── */

function Setup() {
  const unlock = useLockStore((s) => s.unlock);
  const [step, setStep] = useState<"intro" | "create" | "confirm" | "biometric">("intro");
  const [length, setLength] = useState<4 | 6>(4);
  const [firstPin, setFirstPin] = useState("");
  const [message, setMessage] = useState("");
  const [canBio, setCanBio] = useState(false);
  const [bioError, setBioError] = useState("");
  const [bioBusy, setBioBusy] = useState(false);

  useEffect(() => {
    void biometricsSupported().then(setCanBio);
  }, []);

  const finish = () => unlock();

  return (
    <motion.div key={step} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} className="w-full">
      {step === "intro" && (
        <div className="text-center">
          <Logo />
          <p className="eyebrow">Welcome to Artha</p>
          <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-tight">
            Keep your money <span className="font-display text-[32px] font-normal italic text-gradient-accent">private</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-zinc-400">Set a PIN so only you can open Artha. You can add Face ID or fingerprint next.</p>
          <div className="mx-auto mt-8 max-w-xs space-y-3 text-left">
            {[
              { icon: Lock, text: "PIN is stored only as a secure hash, never as plain digits" },
              { icon: ShieldCheck, text: "Locks automatically when you leave the app" },
              { icon: Fingerprint, text: "Unlock in a glance with your device biometrics" },
            ].map(({ icon: Icon, text }, index) => (
              <motion.div key={text} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + index * 0.1 }} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3">
                <Icon size={18} className="shrink-0 text-violet-300" />
                <span className="text-xs leading-relaxed text-zinc-300">{text}</span>
              </motion.div>
            ))}
          </div>
          <div className="mx-auto mt-8 max-w-xs space-y-3">
            <Segmented
              value={String(length) as "4" | "6"}
              onChange={(value) => setLength(Number(value) as 4 | 6)}
              options={[
                { value: "4", label: "4-digit PIN" },
                { value: "6", label: "6-digit PIN" },
              ]}
            />
            <Button block size="lg" onClick={() => setStep("create")}>
              Set up PIN
            </Button>
          </div>
        </div>
      )}

      {(step === "create" || step === "confirm") && (
        <div>
          <div className="mb-10 text-center">
            <Logo />
            <h1 className="text-xl font-semibold tracking-tight">{step === "create" ? "Create your PIN" : "Confirm your PIN"}</h1>
            <p className={`mt-1 h-5 text-sm ${message ? "text-rose-300" : "text-zinc-500"}`}>{message || (step === "create" ? `Choose ${length} digits you'll remember` : "Enter it once more")}</p>
          </div>
          <PinPad
            key={step}
            length={length}
            onComplete={async (pin) => {
              if (step === "create") {
                if (isWeakPin(pin)) {
                  setMessage("Too easy to guess. Try another.");
                  return false;
                }
                setMessage("");
                setFirstPin(pin);
                setTimeout(() => setStep("confirm"), 200);
                return true;
              }
              if (pin !== firstPin) {
                setMessage("PINs didn't match. Start again.");
                setTimeout(() => {
                  setStep("create");
                  setFirstPin("");
                }, 600);
                return false;
              }
              await setPin(pin);
              setMessage("");
              setTimeout(() => (canBio ? setStep("biometric") : finish()), 250);
              return true;
            }}
          />
        </div>
      )}

      {step === "biometric" && (
        <div className="text-center">
          <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }} className="relative mx-auto mb-8 grid h-28 w-28 place-items-center">
            <span className="absolute inset-0 animate-pulse-ring rounded-full bg-violet-500/30" />
            <span className="absolute inset-0 rounded-full border border-violet-400/30 bg-violet-500/10" />
            <Fingerprint size={52} className="relative text-violet-200" />
          </motion.div>
          <h1 className="text-[26px] font-semibold tracking-tight">Unlock with a glance</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-zinc-400">Use Face ID, Touch ID or your fingerprint instead of typing your PIN. Your PIN still works as a backup.</p>
          {bioError && (
            <div className="mx-auto mt-4 max-w-xs">
              <Notice tone="amber">{bioError}</Notice>
            </div>
          )}
          <div className="mx-auto mt-8 max-w-xs space-y-2">
            <Button
              block
              size="lg"
              loading={bioBusy}
              icon={<Fingerprint size={18} />}
              onClick={async () => {
                setBioBusy(true);
                setBioError("");
                try {
                  await enableBiometrics();
                  finish();
                } catch (error) {
                  setBioError(error instanceof Error && error.name !== "NotAllowedError" ? error.message : "Biometrics weren't set up. You can try again in Settings.");
                } finally {
                  setBioBusy(false);
                }
              }}
            >
              Enable biometrics
            </Button>
            <Button block variant="ghost" onClick={finish}>
              Not now
            </Button>
          </div>
        </div>
      )}
    </motion.div>
  );
}

/** Full-screen gate shown until the owner unlocks the app. */
export default function LockScreen() {
  const status = useLockStore((s) => s.status);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04, filter: "blur(12px)" }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[100] overflow-y-auto"
    >
      <Backdrop />
      <div className="flex min-h-full items-center justify-center px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))]">
        <div className="flex w-full max-w-sm flex-col items-center">{status === "setup" ? <Setup /> : <Unlock />}</div>
      </div>
    </motion.div>
  );
}
