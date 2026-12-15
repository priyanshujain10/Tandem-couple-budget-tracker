"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { money } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Profile } from "@/lib/types";

const PATHS: Record<string, ReactNode> = {
  home: <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10" />,
  list: <path d="M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12h.01" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
    </>
  ),
  left: <path d="m15 5-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
  down: <path d="m5 9 7 7 7-7" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9.5" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  heart: <path d="M12 20.5S3.5 15 3.5 9.2A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.6C20.5 15 12 20.5 12 20.5Z" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M5 15V6.5A1.5 1.5 0 0 1 6.5 5H15" />
    </>
  ),
  share: <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v7.5h14V12" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  backspace: <path d="M9 5h11v14H9l-6-7ZM13 9.5l4 5M17 9.5l-4 5" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
};

const COLOR_NAMES: Record<string, string> = {
  "#ff4d8d": "Pink", "#8b5cf6": "Violet", "#3aa8ff": "Blue", "#ff8a3d": "Orange", "#16c784": "Green", "#ffc531": "Yellow",
};
export const colorName = (hex: string) => COLOR_NAMES[hex.toLowerCase()] ?? hex;

export function Icon({ name, size = 22, className }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  );
}

export function useMoney() {
  const { currency } = useStore();
  return (n: number, opts?: { compact?: boolean }) => money(n, currency, opts);
}

export function Avatar({
  profile,
  size = 36,
  ring = true,
}: {
  profile: Pick<Profile, "emoji" | "color" | "display_name"> | null;
  size?: number;
  ring?: boolean;
}) {
  return (
    <span
      title={profile?.display_name}
      className="inline-flex shrink-0 items-center justify-center rounded-full leading-none select-none"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.52,
        background: profile?.color ?? "#ddd",
        border: ring ? "2px solid var(--ink)" : undefined,
      }}
    >
      {profile?.emoji ?? "🙂"}
    </span>
  );
}

/** Black or white, whichever reads better on `hex` (WCAG contrast). */
export function onColor(hex: string): string {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return 1.05 / (L + 0.05) > (L + 0.05) / 0.0607 ? "#ffffff" : "#1b1340";
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className = "",
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
  label?: string;
}) {
  return (
    <div className={`flex gap-1 rounded-full border-2 border-ink bg-white p-1 ${className}`} role="group" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`min-h-11 flex-1 rounded-full px-3 py-1.5 text-sm font-bold transition-colors ${
              on ? "bg-ink text-white" : "text-ink/70"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  tall,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  tall?: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusables = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? [],
      ).filter((el) => el.offsetParent !== null);
    // move focus into the dialog (the close button, else the dialog itself)
    if (!dialogRef.current?.contains(document.activeElement))
      (dialogRef.current?.querySelector<HTMLElement>("[data-sheet-close]") ?? dialogRef.current)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onCloseRef.current();
      if (e.key !== "Tab") return;
      const els = focusables();
      if (els.length === 0) return e.preventDefault();
      const first = els[0];
      const last = els[els.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!dialogRef.current?.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      if (trigger && document.contains(trigger)) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 m-0! flex items-end justify-center overscroll-contain">
      <div className="fade-in absolute inset-0 bg-ink/55" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : "Dialog"}
        tabIndex={-1}
        className={`sheet-in relative flex w-full max-w-[30rem] flex-col rounded-t-[2rem] border-2 border-b-0 border-ink bg-cream outline-none ${
          tall ? "h-[94dvh] [@media(max-height:680px)]:h-[98dvh]" : "max-h-[92dvh]"
        }`}
      >
        <div className="flex items-center gap-3 px-5 pt-3 pb-2 [@media(max-height:680px)]:pt-2 [@media(max-height:680px)]:pb-1">
          <div className="mx-auto h-1.5 w-12 rounded-full bg-ink/20" />
        </div>
        {title && (
          <div className="flex items-center justify-between px-5 pb-2">
            <h2 id={titleId} className="font-display text-xl font-semibold">
              {title}
            </h2>
            <button onClick={onClose} aria-label="Close" data-sheet-close className="hit rounded-full border-2 border-ink bg-white p-1.5">
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && <div className="safe-b border-t-2 border-ink bg-cream px-5 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({
  emoji,
  title,
  hint,
  action,
}: {
  emoji: string;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="pop-in flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div className="wiggle text-6xl">{emoji}</div>
      <p className="font-display text-xl font-semibold">{title}</p>
      {hint && <p className="max-w-[16rem] text-sm text-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Toast() {
  const { toast } = useStore();
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex justify-center px-6">
      {toast && <div className="card-flat pop-in bg-ink! px-4 py-2 text-sm font-semibold text-white">{toast}</div>}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-end justify-between px-1">
      <h2 className="font-display text-lg font-semibold">{children}</h2>
      {right}
    </div>
  );
}
