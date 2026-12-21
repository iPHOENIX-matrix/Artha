import { useEffect, useState, type FocusEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import { X } from "lucide-react";
import { useFinanceStore } from "../../store/useFinanceStore";

/**
 * Bottom sheet on phones, floating dialog on larger screens.
 * Mount it conditionally (`{open && <Sheet …/>}`) or pass `open`.
 */
export default function Sheet({
  open = true,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  tone = "violet",
  size = "md",
  dismissible = true,
}: {
  open?: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  tone?: "violet" | "emerald" | "rose" | "amber" | "sky";
  size?: "sm" | "md" | "lg";
  dismissible?: boolean;
}) {
  const pushModal = useFinanceStore((s) => s.pushModal);
  const popModal = useFinanceStore((s) => s.popModal);

  useEffect(() => {
    if (!open) return;
    pushModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dismissible) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      popModal();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Follow the visible area. When the iPhone keyboard opens, the layout viewport stays full height
  // while the visible part shrinks and scrolls, so a plain `fixed inset-0` sheet ends up half hidden.
  const [view, setView] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!open || !viewport) return;
    const update = () => setView({ top: viewport.offsetTop, height: viewport.height });
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      setView(null);
    };
  }, [open]);
  const keyboardOpen = !!view && window.innerHeight - view.height > 120;

  // Keep the field being typed in visible inside the sheet once the keyboard has settled.
  const onFocusIn = (event: FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!isTypingTarget(target)) return;
    window.setTimeout(() => target.scrollIntoView({ block: "nearest", behavior: "smooth" }), 320);
  };

  const glow = {
    violet: "from-violet-500/25",
    emerald: "from-emerald-500/25",
    rose: "from-rose-500/25",
    amber: "from-amber-500/25",
    sky: "from-sky-500/25",
  }[tone];

  const width = { sm: "sm:max-w-sm", md: "sm:max-w-md", lg: "sm:max-w-lg" }[size];

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (dismissible && (info.offset.y > 120 || info.velocity.y > 600)) onClose();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6"
          style={view ? { top: view.top, height: view.height, bottom: "auto" } : undefined}
        >
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={() => dismissible && onClose()}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            onFocus={onFocusIn}
            style={keyboardOpen && view ? { maxHeight: view.height - 8 } : undefined}
            className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[2rem] border border-white/[0.08] bg-ink-850/95 shadow-lift backdrop-blur-2xl sm:rounded-[2rem] ${width}`}
            initial={{ y: "100%", opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.9 }}
            drag={dismissible ? "y" : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={handleDragEnd}
          >
            <div className={`pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b ${glow} to-transparent opacity-70`} />
            <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />

            <div className="relative flex justify-center pt-3 sm:hidden">
              <div className="h-1.5 w-11 rounded-full bg-white/15" />
            </div>

            {(title || icon) && (
              <div className="relative flex items-start gap-3 px-6 pb-2 pt-4 sm:pt-6">
                {icon && (
                  <motion.div
                    initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 400, damping: 18, delay: 0.08 }}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.06] text-white"
                  >
                    {icon}
                  </motion.div>
                )}
                <div className="min-w-0 flex-1">
                  {title && <h2 className="text-lg font-semibold tracking-tight text-white">{title}</h2>}
                  {subtitle && <p className="mt-0.5 text-sm leading-relaxed text-zinc-400">{subtitle}</p>}
                </div>
                {dismissible && (
                  <button
                    onClick={onClose}
                    aria-label="Close"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[0.06] text-zinc-400 transition hover:bg-white/10 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            )}

            {children ? (
              <div
                className="relative flex-1 space-y-3.5 overflow-y-auto px-6 pb-6 pt-3"
                onPointerDownCapture={(event) => event.stopPropagation()}
              >
                {children}
              </div>
            ) : (
              <div className="h-3" />
            )}

            {footer && (
              <div className={`relative border-t border-white/[0.06] bg-ink-900/60 px-6 pt-4 sm:pb-5 ${keyboardOpen ? "pb-3" : "pb-[calc(1rem+env(safe-area-inset-bottom))]"}`}>
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

const isTypingTarget = (element: HTMLElement) =>
  element.tagName === "TEXTAREA" || (element.tagName === "INPUT" && !["checkbox", "radio", "button", "submit"].includes((element as HTMLInputElement).type));
