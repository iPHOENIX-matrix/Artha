import { useEffect, useState } from "react";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import PinPad from "./PinPad";
import { biometricsSupported, disableBiometrics, enableBiometrics, isWeakPin, readLock, setAutoLock, setPin, verifyPin, type AutoLock } from "./lock";
import { useLockStore } from "./useLockStore";
import { confirmIdentity } from "./confirmIdentity";
import Sheet from "../components/ui/Sheet";
import { Button, Card, Notice, Segmented, ToggleRow } from "../components/ui/primitives";

type Step = "current" | "new" | "confirm";

function ChangePinSheet({ onClose }: { onClose: () => void }) {
  const config = readLock();
  const [step, setStep] = useState<Step>("current");
  const [length, setLength] = useState<4 | 6>(config?.pinLength ?? 4);
  const [newPin, setNewPin] = useState("");
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  const titles: Record<Step, string> = { current: "Enter current PIN", new: "Choose a new PIN", confirm: "Confirm new PIN" };

  return (
    <Sheet onClose={onClose} title="Change PIN" subtitle={done ? "Your new PIN is active." : titles[step]} icon={<KeyRound size={20} />} size="sm">
      {done ? (
        <Notice tone="emerald" title="PIN updated">
          Use it next time Artha locks.
        </Notice>
      ) : (
        <div className="pb-2">
          {step === "new" && (
            <Segmented
              size="sm"
              className="mb-6"
              value={String(length) as "4" | "6"}
              onChange={(value) => setLength(Number(value) as 4 | 6)}
              options={[
                { value: "4", label: "4 digits" },
                { value: "6", label: "6 digits" },
              ]}
            />
          )}
          <p className={`mb-6 h-5 text-center text-sm ${message ? "text-rose-300" : "text-zinc-500"}`}>{message || " "}</p>
          <PinPad
            key={`${step}-${length}`}
            length={step === "current" ? config?.pinLength ?? 4 : length}
            onComplete={async (pin) => {
              if (step === "current") {
                const result = await verifyPin(pin);
                if (!result.ok) {
                  setMessage(result.lockedUntil > Date.now() ? "Too many attempts. Try again later." : "That's not your current PIN");
                  return false;
                }
                setMessage("");
                setTimeout(() => setStep("new"), 200);
                return true;
              }
              if (step === "new") {
                if (isWeakPin(pin)) {
                  setMessage("Too easy to guess. Try another.");
                  return false;
                }
                setMessage("");
                setNewPin(pin);
                setTimeout(() => setStep("confirm"), 200);
                return true;
              }
              if (pin !== newPin) {
                setMessage("PINs didn't match. Choose again.");
                setTimeout(() => setStep("new"), 600);
                return false;
              }
              await setPin(pin);
              setTimeout(() => setDone(true), 250);
              return true;
            }}
          />
        </div>
      )}
    </Sheet>
  );
}

export default function SecuritySettings() {
  const lock = useLockStore((s) => s.lock);
  const [config, setConfig] = useState(readLock());
  const [canBio, setCanBio] = useState(false);
  const [bioError, setBioError] = useState("");
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    void biometricsSupported().then(setCanBio);
  }, []);

  const reload = () => setConfig(readLock());

  const toggleBiometrics = async (on: boolean) => {
    setBioError("");
    if (!on) {
      if (!(await confirmIdentity({ title: "Turn off biometric unlock", danger: true }))) return;
      disableBiometrics();
      reload();
      return;
    }
    try {
      await enableBiometrics();
    } catch (error) {
      setBioError(error instanceof Error && error.name !== "NotAllowedError" ? error.message : "Biometric setup was cancelled.");
    }
    reload();
  };

  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-emerald-400/20 bg-emerald-500/10 text-emerald-300">
          <ShieldCheck size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold tracking-tight">Security</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-500">Only you can open Artha on this device.</p>
        </div>
      </div>

      {canBio ? (
        <ToggleRow title="Face ID / fingerprint" description="Unlock with your device biometrics. Your PIN always works as a backup." checked={Boolean(config?.biometricId)} onChange={(on) => void toggleBiometrics(on)} />
      ) : (
        <p className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 text-xs leading-relaxed text-zinc-500">Biometric unlock isn't available in this browser. Open Artha on a phone or laptop with Face ID, Touch ID or a fingerprint reader to enable it.</p>
      )}
      {bioError && <Notice tone="amber">{bioError}</Notice>}

      <div>
        <p className="mb-2 px-1 text-[13px] font-medium text-zinc-400">Auto-lock after leaving the app</p>
        <Segmented
          size="sm"
          value={String(config?.autoLockMs ?? 60_000) as "0" | "60000" | "300000" | "900000"}
          onChange={(value) => {
            const next = Number(value) as AutoLock;
            const current = config?.autoLockMs ?? 60_000;
            const label = (ms: number) => (ms === 0 ? "Instantly" : `After ${ms / 60_000} min`);
            const apply = () => {
              setAutoLock(next);
              reload();
            };
            // Locking sooner is always allowed; staying unlocked longer needs confirmation.
            if (next <= current) return apply();
            void confirmIdentity({ title: "Change auto-lock", changes: [{ label: "Auto-lock", from: label(current), to: label(next) }] }).then((ok) => ok && apply());
          }}
          options={[
            { value: "0", label: "Instantly" },
            { value: "60000", label: "1 min" },
            { value: "300000", label: "5 min" },
            { value: "900000", label: "15 min" },
          ]}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" icon={<KeyRound size={15} />} onClick={() => setChanging(true)}>
          Change PIN
        </Button>
        <Button variant="secondary" icon={<Lock size={15} />} onClick={lock}>
          Lock now
        </Button>
      </div>

      {changing && (
        <ChangePinSheet
          onClose={() => {
            setChanging(false);
            reload();
          }}
        />
      )}
    </Card>
  );
}
