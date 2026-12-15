import type { Kind } from "./types";

export interface Group {
  id: string;
  name: string;
  emoji: string;
  color: string;
  kind: Kind;
}

export interface Category {
  id: string;
  name: string;
  emoji: string;
  group: string;
  kind: Kind;
}

export const GROUPS: Group[] = [
  { id: "income", name: "Income", emoji: "💰", color: "#16C784", kind: "income" },
  { id: "housing", name: "Home & Bills", emoji: "🏠", color: "#3AA8FF", kind: "expense" },
  { id: "food", name: "Food", emoji: "🍜", color: "#FF8A3D", kind: "expense" },
  { id: "transport", name: "Getting Around", emoji: "🚌", color: "#FFC531", kind: "expense" },
  { id: "health", name: "Health & House", emoji: "🩺", color: "#19C9D8", kind: "expense" },
  { id: "lifestyle", name: "Fun & Lifestyle", emoji: "🎡", color: "#FF4D8D", kind: "expense" },
  { id: "personal", name: "Personal", emoji: "🧸", color: "#8B5CF6", kind: "expense" },
  { id: "misc", name: "Misc", emoji: "🎲", color: "#FF6B5E", kind: "expense" },
  { id: "savings", name: "Savings & Investing", emoji: "🐷", color: "#9BDD1B", kind: "saving" },
];

const c = (id: string, name: string, emoji: string, group: string, kind: Kind = "expense"): Category => ({
  id,
  name,
  emoji,
  group,
  kind,
});

export const CATEGORIES: Category[] = [
  c("salary", "Salary", "💼", "income", "income"),
  c("side_income", "Side income", "🧑‍💻", "income", "income"),
  c("other_income", "Interest & gifts", "🎁", "income", "income"),

  c("rent", "Rent", "🏠", "housing"),
  c("electricity", "Electricity", "💡", "housing"),
  c("water_gas", "Water & gas", "🚰", "housing"),
  c("internet", "Internet & TV", "📡", "housing"),
  c("phones", "Phones", "📱", "housing"),
  c("repairs", "Repairs", "🛠️", "housing"),

  c("groceries", "Groceries", "🛒", "food"),
  c("dining", "Dining & delivery", "🍕", "food"),

  c("fuel", "Fuel / EV", "⛽", "transport"),
  c("cabs", "Cabs & transit", "🚕", "transport"),
  c("vehicle", "Vehicle & parking", "🚗", "transport"),

  c("medical", "Medical", "💊", "health"),
  c("gym", "Gym & fitness", "🏋️", "health"),
  c("household", "Household & help", "🧺", "health"),

  c("subscriptions", "Subscriptions", "📺", "lifestyle"),
  c("outings", "Movies & outings", "🎬", "lifestyle"),
  c("travel", "Trips", "✈️", "lifestyle"),
  c("shopping", "Shopping", "🛍️", "lifestyle"),
  c("gifts", "Gifts & parties", "🎉", "lifestyle"),

  c("wants", "Wants", "✨", "personal"),
  c("grooming", "Self-care", "💇", "personal"),
  c("hobbies", "Hobbies & learning", "🎨", "personal"),
  c("pocket", "Pocket money", "👛", "personal"),

  c("family", "Family support", "👪", "misc"),
  c("unplanned", "Unplanned", "🎲", "misc"),

  c("emergency", "Emergency fund", "🛟", "savings", "saving"),
  c("invest", "Investments / SIP", "📈", "savings", "saving"),
  c("short_goal", "Short-term goals", "🎯", "savings", "saving"),
  c("long_goal", "Long-term goals", "🏡", "savings", "saving"),
];

const catMap = new Map(CATEGORIES.map((x) => [x.id, x]));
const groupMap = new Map(GROUPS.map((g) => [g.id, g]));

const FALLBACK: Category = c("unplanned", "Other", "🎲", "misc");

export const getCategory = (id: string): Category => catMap.get(id) ?? FALLBACK;
export const getGroup = (id: string): Group => groupMap.get(id) ?? GROUPS[GROUPS.length - 2];
export const groupOf = (categoryId: string): Group => getGroup(getCategory(categoryId).group);
export const colorOf = (categoryId: string): string => groupOf(categoryId).color;
export const categoriesIn = (groupId: string) => CATEGORIES.filter((x) => x.group === groupId);
export const categoriesOfKind = (kind: Kind) => CATEGORIES.filter((x) => x.kind === kind);
export const groupsOfKind = (kind: Kind) => GROUPS.filter((g) => g.kind === kind);

export const MEMBER_COLORS = ["#FF4D8D", "#8B5CF6", "#3AA8FF", "#FF8A3D", "#16C784", "#FFC531"];
export const MEMBER_EMOJIS = ["🦊", "🐼", "🐯", "🦄", "🐸", "🐙", "🦋", "🐻", "🐰", "🦉", "🐳", "🌻"];
export const GOAL_EMOJIS = ["🏖️", "📷", "🏡", "💍", "🚗", "💻", "📱", "🎓", "✈️", "🛟", "🎸", "🐶"];
export const CURRENCIES = [
  { code: "INR", label: "₹ Indian Rupee", locale: "en-IN" },
  { code: "USD", label: "$ US Dollar", locale: "en-US" },
  { code: "EUR", label: "€ Euro", locale: "de-DE" },
  { code: "GBP", label: "£ Pound", locale: "en-GB" },
  { code: "AED", label: "د.إ Dirham", locale: "en-AE" },
  { code: "SGD", label: "S$ Singapore Dollar", locale: "en-SG" },
];
