export type Kind = "expense" | "income" | "saving";
export type Scope = "shared" | "personal";
/** equal = 50/50, payer = only the payer's own cost, other = the partner owes the full amount */
export type Split = "equal" | "payer" | "other";

export interface Profile {
  id: string;
  display_name: string;
  emoji: string;
  color: string;
  couple_id: string | null;
}

export interface Couple {
  id: string;
  name: string;
  invite_code: string;
  currency: string;
}

export interface Txn {
  id: string;
  couple_id: string;
  scope: Scope;
  /** payer (shared) or owner (personal) */
  user_id: string;
  kind: Kind;
  amount: number;
  category: string;
  note: string;
  /** YYYY-MM-DD, local date */
  occurred_on: string;
  split: Split;
  goal_id: string | null;
  created_at: string;
}

export interface Budget {
  id: string;
  couple_id: string;
  scope: Scope;
  /** null for shared budgets, owner id for personal ones */
  user_id: string | null;
  category: string;
  amount: number;
}

export interface Goal {
  id: string;
  couple_id: string;
  scope: Scope;
  user_id: string | null;
  name: string;
  emoji: string;
  color: string;
  target: number;
  due_on: string | null;
  created_at: string;
}

export interface Settlement {
  id: string;
  couple_id: string;
  from_user: string;
  to_user: string;
  amount: number;
  settled_on: string;
  created_at: string;
}

export type TxnInput = Omit<Txn, "id" | "created_at" | "couple_id"> & { id?: string };
export type BudgetInput = { id?: string; scope: Scope; category: string; amount: number };
export type GoalInput = {
  id?: string;
  scope: Scope;
  name: string;
  emoji: string;
  color: string;
  target: number;
  due_on: string | null;
};
export type SettlementInput = { from_user: string; to_user: string; amount: number; settled_on: string };
