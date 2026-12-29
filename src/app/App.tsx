import { useEffect, useRef, useState, type ComponentType } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Lock } from "lucide-react";
import Dashboard from "../pages/Dashboard";
import Accounts from "../pages/Accounts";
import BottomNav from "../components/layout/BottomNav";
import Backdrop from "../components/layout/Backdrop";
import CreditCards from "../pages/CreditCards";
import Transactions from "../pages/Transactions";
import FDs from "../pages/FDs";
import FinancePlanner from "../pages/FinancePlanner";
import PlannerDetails from "../pages/PlannerDetails";
import PlannerTracker from "../pages/PlannerTracker";
import PlannerAnalytics from "../pages/PlannerAnalytics";
import Subscriptions from "../pages/Subscriptions";
import Settings from "../pages/Settings";
import Loans from "../pages/Loans";
import { useFinanceStore, type Page } from "../store/useFinanceStore";
import { processDueLoanAutoDebits } from "../services/loanService";
import { processEmiCharges } from "../services/emiService";
import { runSubscriptionEngine } from "../utils/subscriptionEngine";
import LockScreen from "../security/LockScreen";
import { useLockStore } from "../security/useLockStore";
import { readLock } from "../security/lock";
import { ConfirmIdentityHost } from "../security/confirmIdentity";

const pages: Record<Page, ComponentType> = {
  dashboard: Dashboard,
  accounts: Accounts,
  credit: CreditCards,
  transactions: Transactions,
  fds: FDs,
  planner: FinancePlanner,
  plannerDetails: PlannerDetails,
  plannerTracker: PlannerTracker,
  plannerAnalytics: PlannerAnalytics,
  subs: Subscriptions,
  settings: Settings,
  loans: Loans,
};

/** The unlocked app. Mounted only after the owner unlocks, so no data loads before that. */
function Shell() {
  const page = useFinanceStore((s) => s.page);
  const CurrentPage = pages[page];

  useEffect(() => {
    // Record due subscription renewals and loan EMIs (catching up anything missed while the app was closed).
    const runAutomations = async () => {
      await runSubscriptionEngine();
      await processDueLoanAutoDebits();
      await processEmiCharges();
      useFinanceStore.getState().refresh();
    };
    void runAutomations();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void runAutomations();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [page]);

  return (
    <>
      <div className="relative mx-auto min-h-dvh w-full max-w-lg px-4 text-white">
        <main className="min-h-dvh pb-[calc(8rem+env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+1rem)]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -10, filter: "blur(6px)" }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            >
              <CurrentPage />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <BottomNav />
      <ConfirmIdentityHost />
    </>
  );
}

function App() {
  const status = useLockStore((s) => s.status);
  const lock = useLockStore((s) => s.lock);
  const [obscured, setObscured] = useState(false);
  const hiddenAt = useRef<number | null>(null);

  // Auto-lock after the app has been in the background for the chosen time,
  // and hide balances from the app-switcher snapshot while it is hidden.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        setObscured(true);
        if (readLock()?.autoLockMs === 0) lock();
        return;
      }
      const config = readLock();
      const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0;
      if (config && away >= config.autoLockMs) lock();
      hiddenAt.current = null;
      setObscured(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [lock]);

  return (
    <MotionConfig reducedMotion="user">
      <Backdrop />
      {status === "unlocked" && <Shell />}

      <AnimatePresence>{status !== "unlocked" && <LockScreen key="lock" />}</AnimatePresence>

      <AnimatePresence>
        {obscured && status === "unlocked" && (
          <motion.div
            key="privacy"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[120] grid place-items-center bg-ink-950/80 backdrop-blur-3xl"
          >
            <Lock size={28} className="text-zinc-500" />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

export default App;
