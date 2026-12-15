"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar, Icon, SectionTitle, colorName } from "@/components/ui";
import { CURRENCIES, MEMBER_COLORS, MEMBER_EMOJIS, getCategory } from "@/lib/categories";
import { toCsv } from "@/lib/csv";
import { todayStr } from "@/lib/format";
import { useStore } from "@/lib/store";

export default function SettingsPage() {
  const router = useRouter();
  const { me, partner, couple, mode, allTxns, members, updateProfile, updateCouple, signOut, resetDemo, notify } = useStore();
  const [name, setName] = useState(me?.display_name ?? "");
  const [coupleName, setCoupleName] = useState(couple?.name ?? "");

  if (!me || !couple) return null;

  const invite = async () => {
    const text = `Join me on Tandem! Use invite code ${couple.invite_code}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(couple.invite_code);
        notify("Code copied 📋");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) notify(`Couldn't copy. Your code is ${couple.invite_code}`);
    }
  };

  const exportCsv = () => {
    const nameOf = (id: string) => members.find((m) => m.id === id)?.display_name ?? id;
    const rows = [["date", "space", "type", "category", "amount", "note", "paid_by", "split"]];
    for (const t of [...allTxns].sort((a, b) => a.occurred_on.localeCompare(b.occurred_on)))
      rows.push([t.occurred_on, t.scope === "shared" ? "us" : "me", t.kind, getCategory(t.category).name, String(t.amount), t.note, nameOf(t.user_id), t.scope === "shared" && t.kind === "expense" ? t.split : ""]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    a.download = `tandem-${todayStr()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <>
      <section>
        <SectionTitle>You</SectionTitle>
        <div className="card space-y-4 p-4">
          <div className="flex items-center gap-3">
            <Avatar profile={me} size={56} />
            <input
              className="field"
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() && name.trim() !== me.display_name && updateProfile({ display_name: name.trim() })}
              aria-label="Your name"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {MEMBER_EMOJIS.map((e) => (
              <button
                key={e}
                onClick={() => updateProfile({ emoji: e })}
                aria-pressed={me.emoji === e}
                aria-label={`Avatar ${e}`}
                className={`flex h-11 w-11 items-center justify-center rounded-xl border-2 border-ink text-xl ${me.emoji === e ? "bg-sun shadow-[2px_2px_0_var(--ink)]" : "bg-white"}`}
              >
                {e}
              </button>
            ))}
          </div>
          <div className="flex gap-2.5">
            {MEMBER_COLORS.map((c) => (
              <button
                key={c}
                aria-label={colorName(c)}
                aria-pressed={me.color === c}
                onClick={() => updateProfile({ color: c })}
                className="hit h-9 w-9 rounded-full border-2 border-ink"
                style={{ background: c, boxShadow: me.color === c ? "0 0 0 3px var(--cream), 0 0 0 5px var(--ink)" : undefined }}
              />
            ))}
          </div>
        </div>
      </section>

      <section>
        <SectionTitle>Us</SectionTitle>
        <div className="card space-y-4 p-4">
          <div>
            <p className="label mb-1">Couple name</p>
            <input
              className="field"
              aria-label="Couple name"
              value={coupleName}
              maxLength={30}
              onChange={(e) => setCoupleName(e.target.value)}
              onBlur={() => coupleName.trim() && coupleName.trim() !== couple.name && updateCouple({ name: coupleName.trim() })}
            />
          </div>
          <div>
            <p className="label mb-1">Currency</p>
            <select className="field" aria-label="Currency" value={couple.currency} onChange={(e) => updateCouple({ currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              {members.map((m) => (
                <Avatar key={m.id} profile={m} size={40} />
              ))}
            </div>
            <p className="flex-1 text-sm font-bold">{partner ? `${me.display_name} + ${partner.display_name}` : "Waiting for your partner…"}</p>
          </div>
          {!partner && (
            <div className="rounded-2xl border-2 border-dashed border-ink bg-sun/40 p-4 text-center">
              <p className="label">Invite code</p>
              <p className="num my-1 text-4xl font-semibold tracking-[0.2em]">{couple.invite_code}</p>
              <button className="btn btn-sm mt-1" onClick={invite}>
                <Icon name="share" size={16} /> Share code
              </button>
            </div>
          )}
        </div>
      </section>

      <section>
        <SectionTitle>Your data</SectionTitle>
        <div className="card space-y-2 p-4">
          <p className="text-sm text-muted">
            <Icon name="lock" size={14} className="mr-1 inline" />
            Entries in your <b>Me</b> tracker are private to you. Your partner can never see them.
          </p>
          <button className="btn btn-light w-full" onClick={exportCsv}>
            Export everything I can see (CSV)
          </button>
          {mode === "demo" ? (
            <button
              className="btn btn-light w-full text-coral-text!"
              onClick={() => {
                resetDemo();
                notify("Demo data reset");
              }}
            >
              Reset demo data
            </button>
          ) : (
            <button
              className="btn btn-light w-full"
              onClick={async () => {
                await signOut();
                router.replace("/login");
              }}
            >
              Sign out
            </button>
          )}
        </div>
        {mode === "demo" && (
          <p className="mt-3 px-2 text-center text-xs text-muted">
            Demo mode: everything is stored in this browser only. Add Supabase keys to go live.
          </p>
        )}
      </section>
    </>
  );
}
