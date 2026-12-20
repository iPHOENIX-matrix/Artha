import { AnimatePresence, motion } from "framer-motion";
import { Home, Landmark, CreditCard, ArrowLeftRight, Target } from "lucide-react";
import { useFinanceStore, type Page } from "../../store/useFinanceStore";

const sideItems = {
  left: [
    { key: "accounts", label: "Banks", icon: Landmark },
    { key: "credit", label: "Cards", icon: CreditCard },
  ],
  right: [
    { key: "transactions", label: "Activity", icon: ArrowLeftRight },
    { key: "planner", label: "Goals", icon: Target },
  ],
} as const;

/** Which tab lights up for pages that are not tabs themselves. */
const parentTab: Partial<Record<Page, Page>> = {
  fds: "dashboard",
  subs: "dashboard",
  loans: "dashboard",
  settings: "dashboard",
  plannerDetails: "planner",
  plannerTracker: "planner",
  plannerAnalytics: "planner",
};

function NavButton({ item, active, onClick }: { item: (typeof sideItems.left)[number] | (typeof sideItems.right)[number]; active: boolean; onClick: () => void }) {
  const Icon = item.icon;
  return (
    <motion.button
      onClick={onClick}
      whileTap={{ scale: 0.88 }}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
      className="relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[1.35rem] outline-none focus-visible:ring-2 focus-visible:ring-white/50"
    >
      {active && (
        <motion.span
          layoutId="nav-pill"
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="absolute inset-x-1 inset-y-0 rounded-[1.25rem] bg-white/[0.07] ring-1 ring-white/10"
        />
      )}
      <motion.span animate={{ y: active ? -1 : 0, scale: active ? 1.08 : 1 }} transition={{ type: "spring", stiffness: 500, damping: 26 }} className="relative">
        <Icon size={20} strokeWidth={active ? 2.2 : 1.8} className={`transition-colors duration-300 ${active ? "text-white" : "text-zinc-500"}`} />
      </motion.span>
      <span className={`relative text-[10px] font-medium tracking-wide transition-colors duration-300 ${active ? "text-white" : "text-zinc-500"}`}>{item.label}</span>
      {active && <motion.span layoutId="nav-dot" className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-violet-300 shadow-[0_0_8px_rgba(196,181,253,0.9)]" />}
    </motion.button>
  );
}

export default function BottomNav() {
  const page = useFinanceStore((s) => s.page);
  const setPage = useFinanceStore((s) => s.setPage);
  const isModalOpen = useFinanceStore((s) => s.isModalOpen);
  const activeTab = parentTab[page] ?? page;
  const homeActive = activeTab === "dashboard";

  return (
    <AnimatePresence>
      {!isModalOpen && (
        <motion.nav
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 34 }}
          className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40 flex justify-center px-4"
        >
          <div className="pointer-events-auto relative flex w-full max-w-md items-center gap-1 rounded-[1.75rem] border border-white/[0.08] bg-ink-900/75 p-1.5 shadow-lift backdrop-blur-2xl">
            <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

            {sideItems.left.map((item) => (
              <NavButton key={item.key} item={item} active={activeTab === item.key} onClick={() => setPage(item.key)} />
            ))}

            {/* Center Home orb, raised above the bar */}
            <div className="relative flex w-[4.5rem] shrink-0 justify-center">
              <motion.button
                onClick={() => setPage("dashboard")}
                whileTap={{ scale: 0.9 }}
                whileHover={{ scale: 1.05 }}
                aria-label="Home"
                aria-current={homeActive ? "page" : undefined}
                className="relative -mt-9 grid h-[3.75rem] w-[3.75rem] place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {homeActive && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-violet-500/40" />}
                <span
                  className={`absolute inset-0 rounded-full transition-all duration-500 ${
                    homeActive
                      ? "bg-[conic-gradient(from_140deg,#8b5cf6,#6366f1,#38bdf8,#a78bfa,#8b5cf6)] shadow-[0_12px_30px_-6px_rgba(124,92,255,0.9)]"
                      : "bg-gradient-to-b from-ink-600 to-ink-800 shadow-[0_10px_24px_-8px_rgba(0,0,0,0.9)]"
                  }`}
                />
                <span className="absolute inset-[3px] rounded-full bg-gradient-to-b from-white/25 to-transparent opacity-60" />
                <span className="absolute inset-0 rounded-full ring-4 ring-ink-950" />
                <Home size={23} strokeWidth={2.2} className={`relative ${homeActive ? "text-white" : "text-zinc-300"}`} />
              </motion.button>
            </div>

            {sideItems.right.map((item) => (
              <NavButton key={item.key} item={item} active={activeTab === item.key} onClick={() => setPage(item.key)} />
            ))}
          </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
