import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";

type Option = { value: string; label: string; disabled: boolean };

/** Text of an <option>'s children, e.g. ["HDFC", " · ", "₹1,000"] → "HDFC · ₹1,000". */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

/** Collects the <option> elements from children, through arrays and fragments. */
function readOptions(children: ReactNode, out: Option[] = []): Option[] {
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: unknown; disabled?: boolean; hidden?: boolean; children?: ReactNode }>(child)) return;
    if (child.type === "option") {
      if (child.props.hidden) return;
      const label = textOf(child.props.children);
      out.push({ value: child.props.value === undefined ? label : String(child.props.value), label, disabled: !!child.props.disabled });
    } else {
      readOptions(child.props.children, out);
    }
  });
  return out;
}

/** An empty-value option like "Choose bank" is a prompt, not a choice. "Individual" (also empty) is a real choice. */
const isPrompt = (option: Option) => option.value === "" && /^(choose|select|pick)\b/i.test(option.label);

/** "HDFC · ₹1,000 due" → main "HDFC", detail "₹1,000 due". */
function splitLabel(label: string) {
  const at = label.indexOf(" · ");
  return at === -1 ? { main: label, detail: "" } : { main: label.slice(0, at), detail: label.slice(at + 3) };
}

type Place = { left: number; width: number; top?: number; bottom?: number; maxHeight: number; up: boolean };

/**
 * Drop-in replacement for a native <select>: same value / onChange / <option> children,
 * rendered as a styled listbox. The menu is portalled so sheets with overflow never clip it.
 */
export function Select({ value, onChange, children, disabled, className = "", id, "aria-label": ariaLabel }: ComponentProps<"select">) {
  const options = readOptions(children);
  const current = String(value ?? "");
  const selected = options.find((option) => option.value === current);
  const choices = options.filter((option) => !isPrompt(option));
  const showsPrompt = !selected || isPrompt(selected);

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<Place | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const measure = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewH = window.innerHeight;
    const viewW = window.innerWidth;
    // Closed once the field scrolls out of view.
    if (rect.bottom < 0 || rect.top > viewH) {
      setOpen(false);
      return;
    }
    const gap = 8;
    const below = viewH - rect.bottom - gap - 12;
    const above = rect.top - gap - 12;
    const wanted = Math.min(320, choices.length * 52 + 12);
    const up = below < Math.min(wanted, 200) && above > below;
    const width = Math.min(Math.max(rect.width, 220), viewW - 16);
    const left = Math.min(Math.max(8, rect.left), viewW - width - 8);
    setPlace({
      left,
      width,
      up,
      maxHeight: Math.max(120, Math.min(320, up ? above : below)),
      ...(up ? { bottom: viewH - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }, [choices.length]);

  const openMenu = () => {
    if (disabled || choices.length === 0) return;
    measure();
    const index = choices.findIndex((option) => option.value === current);
    setActive(index >= 0 ? index : choices.findIndex((option) => !option.disabled));
    setOpen(true);
  };

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const pick = (option: Option) => {
    if (option.disabled) return;
    if (option.value !== current) {
      const target = { value: option.value } as HTMLSelectElement;
      onChange?.({ target, currentTarget: target } as unknown as ChangeEvent<HTMLSelectElement>);
    }
    close();
  };

  useLayoutEffect(() => {
    if (!open) return;
    listRef.current?.focus({ preventScroll: true });
  }, [open]);

  // Keep the active row in view while moving with the keyboard.
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || listRef.current?.contains(target)) return;
      close(false);
    };
    const onScroll = (event: Event) => {
      if (listRef.current?.contains(event.target as Node)) return;
      measure();
    };
    // Capture phase so Escape closes only this menu, not the sheet behind it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      } else if (event.key === "Tab") {
        close(false);
      }
    };
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", measure);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", measure);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, close, measure]);

  const step = (from: number, delta: number) => {
    for (let i = 1; i <= choices.length; i += 1) {
      const next = (from + delta * i + choices.length * i) % choices.length;
      if (!choices[next].disabled) return next;
    }
    return from;
  };

  const onListKey = (event: ReactKeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => step(index, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => step(index < 0 ? 0 : index, -1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(step(-1, 1));
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(step(choices.length, -1));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (choices[active]) pick(choices[active]);
    } else if (event.key.length === 1) {
      // Type-ahead: jump to the next option starting with the typed letter.
      const letter = event.key.toLowerCase();
      for (let i = 1; i <= choices.length; i += 1) {
        const index = (active + i) % choices.length;
        if (!choices[index].disabled && choices[index].label.toLowerCase().startsWith(letter)) {
          setActive(index);
          break;
        }
      }
    }
  };

  const shown = selected ? splitLabel(selected.label) : { main: options[0]?.label ?? "Select", detail: "" };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          }
        }}
        className={`field flex items-center gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50 ${
          open ? "border-violet-400/60 bg-white/[0.06] ring-4 ring-violet-500/15" : ""
        } ${className}`}
      >
        <span className={`min-w-0 flex-1 truncate ${showsPrompt ? "text-zinc-500" : "text-white"}`}>
          {shown.main}
          {shown.detail && !showsPrompt && <span className="ml-1.5 text-zinc-500">· {shown.detail}</span>}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ type: "spring", stiffness: 500, damping: 30 }} className="shrink-0 text-zinc-500">
          <ChevronDown size={16} />
        </motion.span>
      </button>

      {createPortal(
        <AnimatePresence>
          {open && place && (
            <motion.div
              ref={listRef}
              id={listId}
              role="listbox"
              tabIndex={-1}
              aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
              onKeyDown={onListKey}
              initial={{ opacity: 0, scale: 0.96, y: place.up ? 6 : -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: place.up ? 4 : -4, transition: { duration: 0.12 } }}
              transition={{ type: "spring", stiffness: 520, damping: 34 }}
              style={{
                position: "fixed",
                left: place.left,
                width: place.width,
                top: place.top,
                bottom: place.bottom,
                maxHeight: place.maxHeight,
                transformOrigin: place.up ? "bottom center" : "top center",
              }}
              className="z-[90] overflow-y-auto overscroll-contain rounded-2xl border border-white/[0.1] bg-[#17161f]/95 p-1.5 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.8),0_0_0_1px_rgba(139,124,255,0.08)] outline-none backdrop-blur-2xl"
            >
              {choices.map((option, index) => {
                const isSelected = option.value === current;
                const isActive = index === active;
                const { main, detail } = splitLabel(option.label);
                return (
                  <div
                    key={`${option.value}-${index}`}
                    id={`${listId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    onPointerMove={() => !option.disabled && setActive(index)}
                    onClick={() => pick(option)}
                    className={`relative flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors ${
                      option.disabled ? "cursor-not-allowed opacity-35" : ""
                    } ${isSelected ? "text-white" : "text-zinc-300"}`}
                  >
                    {isActive && !option.disabled && (
                      <motion.span layoutId={`${listId}-hl`} transition={{ type: "spring", stiffness: 600, damping: 40 }} className="absolute inset-0 rounded-xl bg-white/[0.07]" />
                    )}
                    {isSelected && <span className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-500/20 to-indigo-500/5 ring-1 ring-inset ring-violet-400/25" />}
                    <span className="relative min-w-0 flex-1">
                      <span className={`block truncate ${isSelected ? "font-medium" : ""}`}>{main}</span>
                      {detail && <span className="num block truncate text-xs text-zinc-500">{detail}</span>}
                    </span>
                    <span className={`relative grid h-5 w-5 shrink-0 place-items-center rounded-full ${isSelected ? "bg-gradient-to-br from-violet-400 to-indigo-500 text-white shadow-[0_0_12px_-2px_rgba(139,124,255,0.9)]" : ""}`}>
                      {isSelected && <Check size={12} strokeWidth={3} />}
                    </span>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
