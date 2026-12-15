import type {
  Budget,
  BudgetInput,
  Couple,
  Goal,
  GoalInput,
  Profile,
  Settlement,
  SettlementInput,
  Txn,
  TxnInput,
} from "../types";

export interface Snapshot {
  me: Profile;
  couple: Couple | null;
  /** includes `me` */
  members: Profile[];
  txns: Txn[];
  budgets: Budget[];
  goals: Goal[];
  settlements: Settlement[];
}

export interface SessionInfo {
  userId: string;
  email: string;
}

/**
 * The single seam between the UI and wherever data lives.
 * - demo.ts keeps everything in localStorage (no accounts, runs with zero setup)
 * - supabase.ts talks to Postgres through Supabase with row-level security
 * Every method rejects with an Error whose message is safe to show to the user.
 */
export interface Backend {
  mode: "demo" | "supabase";

  getSession(): Promise<SessionInfo | null>;
  onAuthChange(cb: (s: SessionInfo | null) => void): () => void;
  signUp(email: string, password: string, displayName: string): Promise<{ needsConfirmation: boolean }>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Forces a token refresh after the server rejected our token. Resolves false when the session is really gone. */
  refreshAuth?(): Promise<boolean>;

  load(): Promise<Snapshot>;

  createCouple(input: { name: string; currency: string }): Promise<void>;
  joinCouple(code: string): Promise<void>;
  updateProfile(patch: Partial<Pick<Profile, "display_name" | "emoji" | "color">>): Promise<void>;
  updateCouple(patch: Partial<Pick<Couple, "name" | "currency">>): Promise<void>;

  saveTxn(input: TxnInput): Promise<Txn>;
  deleteTxn(id: string): Promise<void>;
  saveBudget(input: BudgetInput): Promise<Budget>;
  deleteBudget(id: string): Promise<void>;
  saveGoal(input: GoalInput): Promise<Goal>;
  deleteGoal(id: string): Promise<void>;
  saveSettlement(input: SettlementInput): Promise<Settlement>;
  deleteSettlement(id: string): Promise<void>;

  /** Called when the partner changes something. Returns an unsubscribe fn. */
  onRemoteChange?(coupleId: string, cb: () => void): () => void;
  resetDemo?(): void;
}
