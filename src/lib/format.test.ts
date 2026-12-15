import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addMonths,
  clamp,
  currencySymbol,
  currentMonth,
  dayLabel,
  daysInMonth,
  money,
  monthLabel,
  monthOf,
  pct,
  shortDate,
  toDateStr,
  todayStr,
  weekdayOf,
} from "./format";

const norm = (s: string) => s.replace(/[  ]/g, " ");

describe("money", () => {
  it("INR uses the en-IN grouping", () => {
    expect(norm(money(1234567, "INR"))).toBe("₹12,34,567");
    expect(norm(money(1234.5, "INR"))).toBe("₹1,234.50");
  });
  it("USD / GBP / SGD", () => {
    expect(money(1234.5, "USD")).toBe("$1,234.50");
    expect(money(1234, "USD")).toBe("$1,234");
    expect(money(99.99, "GBP")).toBe("£99.99");
    expect(money(5, "SGD")).toMatch(/\$5$/);
  });
  it("EUR (de-DE) and AED render without throwing and contain the digits", () => {
    expect(norm(money(1234.5, "EUR"))).toBe("1.234,50 €");
    expect(money(1234, "AED")).toMatch(/1,234/);
  });
  it("every supported currency formats 0, negatives, decimals and compact", async () => {
    const { CURRENCIES } = await import("./categories");
    for (const c of CURRENCIES) {
      for (const v of [0, 0.5, -0.5, 12.34, -12.34, 1e6, -250000, 9_999_999.99]) {
        const out = money(v, c.code);
        expect(out).toMatch(/\d/);
        expect(out).not.toMatch(/NaN|Infinity|undefined/);
        expect(money(v, c.code, { compact: true })).toMatch(/\d/);
      }
    }
  });
  it("negative amounts keep their sign", () => {
    expect(money(-12.5, "USD")).toMatch(/^-\$12\.50$|^-\$12\.50$/);
    expect(money(-12, "USD")).toBe("-$12");
  });
  it("compact only kicks in at 10,000+", () => {
    expect(money(9999, "USD", { compact: true })).toBe("$9,999");
    expect(money(12500, "USD", { compact: true })).toBe("$12.5K");
    expect(money(-12500, "USD", { compact: true })).toBe("-$12.5K");
    expect(norm(money(1_500_000, "INR", { compact: true }))).toMatch(/^₹15(\.0)?L$|^₹1\.5M$|^₹15L$/);
  });
  it("floating point noise: 0.1 + 0.2 shows $0.30", () => {
    expect(money(0.1 + 0.2, "USD")).toBe("$0.30");
  });
  it("float drift just under a whole number shows as whole (regression: $100.00 next to $100)", () => {
    expect(money(99.99999999999999, "USD")).toBe("$100");
    expect(money(100.00000000000001, "USD")).toBe("$100");
    expect(money(0.1 + 0.7 + 0.2, "USD")).toBe("$1");
  });
  it("sub-cent noise never renders as negative zero", () => {
    expect(money(-0.001, "USD")).toBe("$0");
    expect(money(-1e-12, "INR")).not.toMatch(/-/);
  });
  it("odd paise: 100.01 splits to 50.005 -> shows 2dp without exploding", () => {
    expect(money(100.01 / 2, "USD")).toMatch(/^\$50\.0[01]$/);
  });
  it("cent values keep 2dp, whole values drop them", () => {
    expect(money(10, "USD")).toBe("$10");
    expect(money(10.1, "USD")).toBe("$10.10");
    expect(money(0.01, "USD")).toBe("$0.01");
  });
  it("unknown currency code falls back to en-US locale but still throws only for invalid codes", () => {
    expect(() => money(1, "XXX")).not.toThrow();
  });
});

describe("currencySymbol / pct / clamp", () => {
  it("symbols", () => {
    expect(currencySymbol("INR")).toBe("₹");
    expect(currencySymbol("USD")).toBe("$");
    expect(currencySymbol("EUR")).toBe("€");
    expect(currencySymbol("GBP")).toBe("£");
    expect(currencySymbol("SGD")).toMatch(/\$/);
    expect(currencySymbol("AED")).toMatch(/\S/);
  });
  it("pct rounds", () => {
    expect(pct(33.5)).toBe("34%");
    expect(pct(0)).toBe("0%");
  });
  it("clamp", () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });
});

describe("date helpers (pure)", () => {
  it("daysInMonth: leap and non-leap February, 30/31 day months", () => {
    expect(daysInMonth("2024-02")).toBe(29);
    expect(daysInMonth("2025-02")).toBe(28);
    expect(daysInMonth("2100-02")).toBe(28);
    expect(daysInMonth("2000-02")).toBe(29);
    expect(daysInMonth("2026-04")).toBe(30);
    expect(daysInMonth("2026-12")).toBe(31);
  });
  it("addMonths across year boundaries and with negative n", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-03", -14)).toBe("2025-01");
    expect(addMonths("2026-03", 0)).toBe("2026-03");
    expect(addMonths("2026-03", 24)).toBe("2028-03");
  });
  it("addMonths never skips a month (works off the 1st, so 31st quirks cannot happen)", () => {
    for (let m = 1; m <= 12; m++) {
      const ym = `2026-${String(m).padStart(2, "0")}`;
      const next = addMonths(ym, 1);
      expect(next).toBe(m === 12 ? "2027-01" : `2026-${String(m + 1).padStart(2, "0")}`);
      expect(addMonths(next, -1)).toBe(ym);
    }
  });
  it("monthOf / toDateStr / weekdayOf", () => {
    expect(monthOf("2026-03-31")).toBe("2026-03");
    expect(toDateStr(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(weekdayOf("2026-03-08")).toBe(0);
    expect(weekdayOf("2024-02-29")).toBe(4);
  });
  it("monthLabel / shortDate render in English", () => {
    expect(monthLabel("2026-03")).toBe("March 2026");
    expect(monthLabel("2026-03", { short: true, year: false })).toBe("Mar");
    expect(shortDate("2026-03-05")).toBe("Mar 5");
  });
});

/** Time-zone sensitive behaviour. Node honours runtime changes to process.env.TZ. */
const ZONES = ["America/New_York", "Asia/Kolkata", "Pacific/Auckland", "UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago"];

describe.each(ZONES)("local-date helpers in %s", (tz) => {
  const original = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = tz;
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
  const at = (y: number, m: number, d: number, h = 12, min = 0) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(y, m - 1, d, h, min, 0));
  };

  it("todayStr/currentMonth use the LOCAL calendar date, 1 minute either side of midnight", () => {
    at(2026, 3, 31, 23, 59);
    expect(todayStr()).toBe("2026-03-31");
    expect(currentMonth()).toBe("2026-03");
    at(2026, 4, 1, 0, 0);
    expect(todayStr()).toBe("2026-04-01");
    expect(currentMonth()).toBe("2026-04");
    at(2026, 1, 1, 0, 1);
    expect(todayStr()).toBe("2026-01-01");
  });

  it("dayLabel Today / Yesterday across month and year boundaries", () => {
    at(2026, 3, 1, 9);
    expect(dayLabel("2026-03-01")).toBe("Today");
    expect(dayLabel("2026-02-28")).toBe("Yesterday");
    at(2024, 3, 1, 9);
    expect(dayLabel("2024-02-29")).toBe("Yesterday");
    at(2027, 1, 1, 9);
    expect(dayLabel("2026-12-31")).toBe("Yesterday");
    expect(dayLabel("2026-12-30")).toMatch(/Wed.*Dec/);
    expect(dayLabel("2027-01-02")).toMatch(/Sat.*Jan/);
  });

  it("Yesterday survives DST transitions (US spring forward / fall back, NZ)", () => {
    for (const [y, m, d] of [
      [2026, 3, 8],
      [2026, 3, 9],
      [2026, 11, 1],
      [2026, 11, 2],
      [2026, 9, 27],
      [2026, 9, 28],
      [2026, 4, 5],
      [2026, 4, 6],
    ]) {
      at(y, m, d, 0, 30);
      expect(dayLabel(toDateStr(new Date(y, m - 1, d)))).toBe("Today");
      const prev = new Date(y, m - 1, d - 1);
      expect(dayLabel(toDateStr(prev))).toBe("Yesterday");
      const twoAgo = new Date(y, m - 1, d - 2);
      expect(dayLabel(toDateStr(twoAgo))).not.toMatch(/^(Today|Yesterday)$/);
    }
  });

  it("addMonths / daysInMonth / weekdayOf do not move across DST or zones", () => {
    expect(addMonths("2026-03", 1)).toBe("2026-04");
    expect(addMonths("2026-10", 1)).toBe("2026-11");
    expect(addMonths("2026-11", -1)).toBe("2026-10");
    expect(daysInMonth("2026-03")).toBe(31);
    expect(weekdayOf("2026-03-08")).toBe(0);
    expect(weekdayOf("2026-11-01")).toBe(0);
    expect(weekdayOf("2026-09-27")).toBe(0);
  });

  it("toDateStr round trips every day of 2026 (parse -> format)", () => {
    for (let m = 1; m <= 12; m++)
      for (let d = 1; d <= daysInMonth(`2026-${String(m).padStart(2, "0")}`); d++) {
        const s = `2026-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        expect(toDateStr(new Date(2026, m - 1, d))).toBe(s);
        expect(monthOf(shortDate(s) && s)).toBe(s.slice(0, 7));
      }
  });
});
