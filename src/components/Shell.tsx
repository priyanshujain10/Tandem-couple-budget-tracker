"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { AddSheet } from "./AddSheet";
import { Avatar, Icon, Toast } from "./ui";

export function Splash({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
      <Logo size={72} className="wiggle" />
      <p className="font-display text-lg text-muted">{label}</p>
    </div>
  );
}

export function Logo({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size * 1.5} height={size} viewBox="0 0 60 40" className={className} aria-label="Tandem">
      <circle cx="20" cy="20" r="16" fill="#ff4d8d" stroke="#1b1340" strokeWidth="3" />
      <circle cx="40" cy="20" r="16" fill="#ffc531" stroke="#1b1340" strokeWidth="3" fillOpacity="0.92" />
    </svg>
  );
}

function SpaceSwitch() {
  const { space, setSpace } = useStore();
  const opt = (v: "shared" | "personal", label: string, icon: string) => (
    <button
      aria-pressed={space === v}
      onClick={() => setSpace(v)}
      className={`flex min-h-11 items-center gap-1.5 rounded-full px-3.5 py-1.5 font-display text-[0.95rem] font-semibold transition-all ${
        space === v ? "bg-accent text-white shadow-[2px_2px_0_var(--ink)]" : "text-muted"
      }`}
      style={space === v ? { border: "2px solid var(--ink)" } : { border: "2px solid transparent" }}
    >
      <span>{icon}</span>
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Space" className="flex items-center rounded-full border-2 border-ink bg-white p-0.5">
      {opt("shared", "Us", "💞")}
      {opt("personal", "Me", "🔒")}
    </div>
  );
}

function Header() {
  const { me, space, mode } = useStore();
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b-2 border-ink bg-[var(--bg)] px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3">
      <SpaceSwitch />
      <div className="flex items-center gap-2">
        {space === "personal" && (
          <span className="hidden items-center gap-1 text-xs font-bold text-accent-text min-[380px]:flex">
            <Icon name="lock" size={14} /> only you
          </span>
        )}
        {mode === "demo" && (
          <span className="rounded-full border-2 border-ink bg-sun px-2 py-0.5 text-[0.65rem] font-extrabold uppercase">Demo</span>
        )}
        <Link href="/settings" aria-label="Settings" className="hit flex rounded-full">
          <Avatar profile={me} size={38} />
        </Link>
      </div>
    </header>
  );
}

const TABS = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/activity", label: "Activity", icon: "list" },
  { href: "/stats", label: "Stats", icon: "chart" },
  { href: "/plan", label: "Plan", icon: "target" },
];

function BottomNav() {
  const path = usePathname();
  const { openAdd, space } = useStore();
  const tab = (t: (typeof TABS)[number]) => {
    const on = path.startsWith(t.href);
    return (
      <Link
        key={t.href}
        href={t.href}
        aria-current={on ? "page" : undefined}
        className={`flex min-h-12 flex-1 flex-col items-center gap-0.5 py-1.5 text-[0.7rem] font-extrabold ${on ? "text-accent-text" : "text-muted"}`}
      >
        <span className={`rounded-full px-3 py-0.5 ${on ? "bg-accent-soft" : ""}`}>
          <Icon name={t.icon} size={22} />
        </span>
        {t.label}
      </Link>
    );
  };
  return (
    <nav aria-label="Main" className="safe-b fixed bottom-0 left-1/2 z-40 flex w-full max-w-[30rem] -translate-x-1/2 items-end border-t-2 border-ink bg-white px-2 pt-1">
      {tab(TABS[0])}
      {tab(TABS[1])}
      <div className="flex flex-1 justify-center">
        <button
          onClick={() => openAdd({ scope: space })}
          aria-label="Add entry"
          className="-mt-7 mb-1 flex h-16 w-16 items-center justify-center rounded-full border-2 border-ink bg-accent text-white shadow-[3px_3px_0_var(--ink)] transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
        >
          <Icon name="plus" size={32} />
        </button>
      </div>
      {tab(TABS[2])}
      {tab(TABS[3])}
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { status, space } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (status === "signed-out") router.replace("/login");
    else if (status === "needs-couple") router.replace("/onboarding");
  }, [status, router]);

  if (status !== "ready") return <Splash />;

  return (
    <div data-space={space} className="min-h-dvh bg-[var(--bg)] pb-32 transition-colors">
      <Header />
      <main className="space-y-5 px-4 pt-4">{children}</main>
      <BottomNav />
      <AddSheet />
      <Toast />
    </div>
  );
}
