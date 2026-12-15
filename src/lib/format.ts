import { CURRENCIES } from "./categories";

const pad = (n: number) => String(n).padStart(2, "0");

export const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());
export const monthOf = (dateStr: string) => dateStr.slice(0, 7);
export const currentMonth = () => monthOf(todayStr());

const parseDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d ?? 1);
};

export const addMonths = (ym: string, n: number) => {
  const d = parseDate(`${ym}-01`);
  d.setMonth(d.getMonth() + n);
  return monthOf(toDateStr(d));
};

export const daysInMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};

export const monthLabel = (ym: string, opts: { short?: boolean; year?: boolean } = {}) =>
  parseDate(`${ym}-01`).toLocaleDateString("en-US", {
    month: opts.short ? "short" : "long",
    ...(opts.year === false ? {} : { year: "numeric" }),
  });

export const weekdayOf = (dateStr: string) => parseDate(dateStr).getDay();

export const dayLabel = (dateStr: string) => {
  const today = todayStr();
  if (dateStr === today) return "Today";
  const y = parseDate(today);
  y.setDate(y.getDate() - 1);
  if (dateStr === toDateStr(y)) return "Yesterday";
  return parseDate(dateStr).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
};

export const shortDate = (dateStr: string) =>
  parseDate(dateStr).toLocaleDateString("en-US", { day: "numeric", month: "short" });

const localeFor = (currency: string) => CURRENCIES.find((c) => c.code === currency)?.locale ?? "en-US";
export const localeOf = localeFor;

const fmtCache = new Map<string, Intl.NumberFormat>();
const nf = (currency: string, kind: "whole" | "cents" | "compact") => {
  const key = `${currency}:${kind}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(localeFor(currency), {
      style: "currency",
      currency,
      maximumFractionDigits: kind === "cents" ? 2 : kind === "compact" ? 1 : 0,
      minimumFractionDigits: kind === "cents" ? 2 : 0,
      ...(kind === "compact" ? { notation: "compact" as const } : {}),
    });
    fmtCache.set(key, f);
  }
  return f;
};

export const money = (amount: number, currency: string, opts: { compact?: boolean } = {}) => {
  const v = Math.round(amount * 100) / 100 + 0; // settle float noise (99.99999999999999) and avoid "-0"
  if (opts.compact && Math.abs(v) >= 10000) return nf(currency, "compact").format(v);
  return nf(currency, Math.abs(v % 1) > 0.004 ? "cents" : "whole").format(v);
};

export const currencySymbol = (currency: string) =>
  new Intl.NumberFormat(localeFor(currency), { style: "currency", currency, maximumFractionDigits: 0 })
    .formatToParts(0)
    .find((p) => p.type === "currency")?.value ?? currency;

export const pct = (n: number) => `${Math.round(n)}%`;

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
