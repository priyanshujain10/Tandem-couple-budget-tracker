"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo, Splash } from "@/components/Shell";
import { Avatar, Segmented, colorName } from "@/components/ui";
import { CURRENCIES, MEMBER_COLORS, MEMBER_EMOJIS } from "@/lib/categories";
import { useStore } from "@/lib/store";

export default function OnboardingPage() {
  const { status, me, updateProfile, createCouple, joinCouple, signOut } = useStore();
  const router = useRouter();
  const [mode, setMode] = useState<"start" | "join">("start");
  const [emoji, setEmoji] = useState(MEMBER_EMOJIS[0]);
  const [color, setColor] = useState(MEMBER_COLORS[0]);
  const [coupleName, setCoupleName] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (status === "ready") router.replace("/home");
    else if (status === "signed-out") router.replace("/login");
  }, [status, router]);

  if (status !== "needs-couple" || !me) return <Splash />;

  const go = async () => {
    setBusy(true);
    setError("");
    try {
      await updateProfile({ emoji, color });
      if (mode === "start") await createCouple(coupleName.trim() || `${me.display_name} & co`, currency);
      else await joinCouple(code);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 px-5 pt-10 pb-10">
      <div className="pop-in text-center">
        <Logo size={44} className="mx-auto" />
        <h1 className="mt-3 font-display text-3xl font-semibold">Hey {me.display_name}! 👋</h1>
        <p className="text-sm text-muted">Pick your look, then pair up with your partner.</p>
      </div>

      <div className="card space-y-4 p-4">
        <div className="flex justify-center">
          <Avatar profile={{ ...me, emoji, color }} size={72} />
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {MEMBER_EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => setEmoji(e)}
              aria-pressed={emoji === e}
              aria-label={`Avatar ${e}`}
              className={`flex h-11 w-11 items-center justify-center rounded-xl border-2 border-ink text-xl ${emoji === e ? "bg-sun shadow-[2px_2px_0_var(--ink)]" : "bg-white"}`}
            >
              {e}
            </button>
          ))}
        </div>
        <div className="flex justify-center gap-2.5">
          {MEMBER_COLORS.map((c) => (
            <button
              key={c}
              aria-label={colorName(c)}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className="hit h-9 w-9 rounded-full border-2 border-ink"
              style={{ background: c, boxShadow: color === c ? "0 0 0 3px white, 0 0 0 5px var(--ink)" : undefined }}
            />
          ))}
        </div>
      </div>

      <Segmented
        label="Start or join"
        value={mode}
        onChange={setMode}
        options={[
          { value: "start", label: "✨ Start a couple" },
          { value: "join", label: "🔑 I have a code" },
        ]}
      />

      <div className="card space-y-3 p-4">
        {mode === "start" ? (
          <>
            <input className="field" placeholder="Couple name (e.g. Alex & Sam)" value={coupleName} maxLength={30} onChange={(e) => setCoupleName(e.target.value)} />
            <select className="field" aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted">You&apos;ll get an invite code to send your partner.</p>
          </>
        ) : (
          <>
            <input
              className="field num text-center text-2xl tracking-[0.3em] uppercase"
              placeholder="ABC123"
              aria-label="Invite code"
              value={code}
              maxLength={6}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <p className="text-xs text-muted">Ask your partner for the 6-character code from their Settings.</p>
          </>
        )}
        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/20 px-3 py-2 text-sm font-bold">{error}</p>}
        <button className="btn w-full" disabled={busy || (mode === "join" && code.length < 6)} onClick={go}>
          {busy ? "One sec…" : mode === "start" ? "Create our space" : "Join my partner"}
        </button>
      </div>

      <button className="mx-auto block text-sm font-bold text-muted underline" onClick={() => signOut().then(() => router.replace("/login"))}>
        Use a different account
      </button>
    </div>
  );
}
