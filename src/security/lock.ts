/**
 * App lock: a PIN (stored only as a salted PBKDF2 hash) plus optional
 * device biometrics through WebAuthn (Face ID, Touch ID, fingerprint, Windows Hello).
 *
 * This gates the app's screens on this device. It does not encrypt the
 * IndexedDB data itself.
 */

const STORAGE_KEY = "artha.lock.v1";
const ITERATIONS = 210_000;
const FREE_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 15 * 60_000;

export type AutoLock = 0 | 60_000 | 300_000 | 900_000;

export interface LockConfig {
  salt: string;
  hash: string;
  iterations: number;
  pinLength: 4 | 6;
  biometricId?: string;
  autoLockMs: AutoLock;
  failedAttempts: number;
  lockedUntil: number;
}

/* ───────── encoding helpers ───────── */

const toB64 = (bytes: ArrayBuffer | Uint8Array) => {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  view.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64 = (value: string) => {
  const base = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base + "===".slice((base.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length));

/** Constant-time comparison so timing does not leak how much of the hash matched. */
const safeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
};

const derive = async (pin: string, salt: Uint8Array, iterations: number) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256);
  return toB64(bits);
};

/* ───────── config storage ───────── */

export const readLock = (): LockConfig | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LockConfig;
    return parsed.hash && parsed.salt ? parsed : null;
  } catch {
    return null;
  }
};

const writeLock = (config: LockConfig) => localStorage.setItem(STORAGE_KEY, JSON.stringify(config));

export const isLockConfigured = () => readLock() !== null;

/* ───────── PIN ───────── */

export const isWeakPin = (pin: string) => {
  if (/^(\d)\1+$/.test(pin)) return true;
  const ascending = "0123456789012345";
  const descending = "9876543210987654";
  return ascending.includes(pin) || descending.includes(pin) || ["1212", "6969", "1122", "121212", "112233", "123123"].includes(pin);
};

export const setPin = async (pin: string) => {
  if (!/^\d{4}$|^\d{6}$/.test(pin)) throw new Error("PIN must be 4 or 6 digits.");
  const existing = readLock();
  const salt = randomBytes(16);
  writeLock({
    salt: toB64(salt),
    hash: await derive(pin, salt, ITERATIONS),
    iterations: ITERATIONS,
    pinLength: pin.length as 4 | 6,
    biometricId: existing?.biometricId,
    autoLockMs: existing?.autoLockMs ?? 60_000,
    failedAttempts: 0,
    lockedUntil: 0,
  });
};

export type VerifyResult = { ok: true } | { ok: false; attemptsLeft: number; lockedUntil: number };

export const verifyPin = async (pin: string): Promise<VerifyResult> => {
  const config = readLock();
  if (!config) return { ok: true };
  if (Date.now() < config.lockedUntil) return { ok: false, attemptsLeft: 0, lockedUntil: config.lockedUntil };

  const candidate = await derive(pin, fromB64(config.salt), config.iterations);
  if (safeEqual(candidate, config.hash)) {
    writeLock({ ...config, failedAttempts: 0, lockedUntil: 0 });
    return { ok: true };
  }

  const failedAttempts = config.failedAttempts + 1;
  const over = failedAttempts - FREE_ATTEMPTS;
  const lockedUntil = over >= 0 ? Date.now() + Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** over) : 0;
  writeLock({ ...config, failedAttempts, lockedUntil });
  return { ok: false, attemptsLeft: Math.max(0, FREE_ATTEMPTS - failedAttempts), lockedUntil };
};

export const lockoutRemaining = () => Math.max(0, (readLock()?.lockedUntil ?? 0) - Date.now());

/* ───────── settings ───────── */

export const setAutoLock = (autoLockMs: AutoLock) => {
  const config = readLock();
  if (config) writeLock({ ...config, autoLockMs });
};

/* ───────── biometrics (WebAuthn platform authenticator) ───────── */

export const biometricsSupported = async () => {
  try {
    return Boolean(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()));
  } catch {
    return false;
  }
};

export const enableBiometrics = async () => {
  const config = readLock();
  if (!config) throw new Error("Set a PIN first.");
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: "Artha" },
      user: { id: randomBytes(16), name: "artha-owner", displayName: "Artha" },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
      timeout: 60_000,
      attestation: "none",
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("Biometric setup was cancelled.");
  writeLock({ ...config, biometricId: toB64(credential.rawId) });
};

export const disableBiometrics = () => {
  const config = readLock();
  if (config) writeLock({ ...config, biometricId: undefined });
};

/** Prompts for the device biometric; resolves true only if the user was verified. */
export const unlockWithBiometrics = async () => {
  const config = readLock();
  if (!config?.biometricId) return false;
  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: "public-key", id: fromB64(config.biometricId) }],
        userVerification: "required",
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!assertion) return false;
    const authData = new Uint8Array((assertion.response as AuthenticatorAssertionResponse).authenticatorData);
    const userVerified = (authData[32] & 0x04) !== 0;
    if (userVerified) writeLock({ ...config, failedAttempts: 0, lockedUntil: 0 });
    return userVerified;
  } catch {
    return false;
  }
};

/* ───────── reset ───────── */

/** Deletes every Artha record on this device, including the lock. */
export const eraseAllData = async () => {
  const { db } = await import("../db/db");
  db.close();
  await db.delete();
  Object.keys(localStorage)
    .filter((key) => key.startsWith("artha."))
    .forEach((key) => localStorage.removeItem(key));
};
