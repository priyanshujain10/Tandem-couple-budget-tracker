"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo, Splash } from "@/components/Shell";
import { Toast } from "@/components/ui";
import { useStore } from "@/lib/store";

export default function LoginPage() {
  const { status, signIn, signUp } = useStore();
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("up");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (status === "ready") router.replace("/home");
    else if (status === "needs-couple") router.replace("/onboarding");
  }, [status, router]);

  if (status === "loading" || status === "ready" || status === "needs-couple") return <Splash />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "in") await signIn(email.trim(), password);
      else {
        const r = await signUp(email.trim(), password, name.trim());
        if (r.needsConfirmation) setSent(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col px-6 pt-14 pb-10">
      <div className="pop-in mb-8 text-center">
        <Logo size={64} className="wiggle mx-auto" />
        <h1 className="mt-4 font-display text-5xl font-semibold tracking-tight">Tandem</h1>
        <p className="mt-1 text-base font-medium text-muted">Money, together &amp; solo.</p>
      </div>

      {sent ? (
        <div className="card pop-in space-y-2 p-6 text-center">
          <p className="text-5xl">💌</p>
          <p className="font-display text-xl font-semibold">Check your inbox</p>
          <p className="text-sm text-muted">We sent a confirmation link to {email}. Tap it, then come back and sign in.</p>
          <button
            className="btn mt-2"
            onClick={() => {
              setSent(false);
              setMode("in");
            }}
          >
            Back to sign in
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="card pop-in space-y-3 p-5">
          <div role="group" aria-label="Account" className="flex gap-1 rounded-full border-2 border-ink bg-cream p-1">
            {(["up", "in"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={`min-h-11 flex-1 rounded-full py-1.5 text-sm font-bold ${mode === m ? "bg-ink text-white" : "text-ink/60"}`}
              >
                {m === "up" ? "Create account" : "Sign in"}
              </button>
            ))}
          </div>
          {mode === "up" && (
            <input className="field" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} required autoComplete="given-name" />
          )}
          <input className="field" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          <input
            className="field"
            type="password"
            placeholder="Password (6+ characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
            autoComplete={mode === "up" ? "new-password" : "current-password"}
          />
          {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/20 px-3 py-2 text-sm font-bold">{error}</p>}
          <button className="btn w-full" disabled={busy}>
            {busy ? "One sec…" : mode === "up" ? "Let's go" : "Welcome back"}
          </button>
        </form>
      )}

      <div className="mt-8 flex flex-wrap justify-center gap-2 text-sm font-bold">
        <span className="chip">💞 Shared tracker</span>
        <span className="chip">🔒 Private tracker each</span>
        <span className="chip">📊 Pretty graphs</span>
      </div>
      <Toast />
    </div>
  );
}
