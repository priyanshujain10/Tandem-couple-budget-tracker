"use client";

import { getCategory, groupOf } from "@/lib/categories";
import { useStore } from "@/lib/store";
import type { Txn } from "@/lib/types";
import { Avatar, useMoney } from "./ui";

export function TxnRow({ txn, showDate }: { txn: Txn; showDate?: boolean }) {
  const { members, openAdd, me } = useStore();
  const fmt = useMoney();
  const cat = getCategory(txn.category);
  const color = groupOf(txn.category).color;
  const payer = members.find((m) => m.id === txn.user_id);
  const shared = txn.scope === "shared";
  const sign = txn.kind === "income" ? "+" : "";
  const amountColor = txn.kind === "income" ? "text-mint-text" : txn.kind === "saving" ? "text-lime-text" : "";

  const splitTag =
    shared && txn.kind === "expense" && txn.split !== "equal"
      ? txn.split === "payer"
        ? "just " + (payer?.id === me?.id ? "me" : payer?.display_name)
        : "all " + (payer?.id === me?.id ? "them" : "me")
      : null;

  return (
    <button
      onClick={() => openAdd({ txn })}
      className="flex w-full items-center gap-3 rounded-2xl px-1 py-2 text-left active:bg-ink/5"
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-ink text-xl"
        style={{ background: color }}
      >
        {cat.emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.95rem] font-bold">{txn.note || cat.name}</span>
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
          {shared && <Avatar profile={payer ?? null} size={16} ring={false} />}
          <span className="truncate">
            {txn.note ? cat.name : txn.kind === "income" ? "Income" : txn.kind === "saving" ? "Savings" : "Spent"}
            {showDate ? ` · ${txn.occurred_on.slice(8)}/${txn.occurred_on.slice(5, 7)}` : ""}
            {splitTag ? ` · ${splitTag}` : ""}
          </span>
        </span>
      </span>
      <span className={`num text-lg font-semibold ${amountColor}`}>
        {sign}
        {fmt(txn.amount)}
      </span>
    </button>
  );
}
