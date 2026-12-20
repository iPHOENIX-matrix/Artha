import { create } from "zustand";
import { isLockConfigured } from "./lock";

type Status = "setup" | "locked" | "unlocked";

interface LockState {
  status: Status;
  unlock: () => void;
  lock: () => void;
}

export const useLockStore = create<LockState>((set) => ({
  status: isLockConfigured() ? "locked" : "setup",
  unlock: () => set({ status: "unlocked" }),
  lock: () => set({ status: isLockConfigured() ? "locked" : "setup" }),
}));
