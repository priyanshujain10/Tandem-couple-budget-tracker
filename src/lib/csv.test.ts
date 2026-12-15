import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "./csv";
import { newId } from "./id";

describe("csvCell", () => {
  it("quotes and escapes embedded quotes", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
  });
  it.each(["=SUM(A1)", "+1+1", "-2+3", "@cmd", "\tx", "\rx"])("neutralises formula starter %j", (v) => {
    expect(csvCell(v)).toBe(`"'${v}"`);
  });
  it("leaves ordinary text and mid-string symbols alone", () => {
    expect(csvCell("lunch = 12 - tip")).toBe('"lunch = 12 - tip"');
    expect(csvCell("")).toBe('""');
  });
  it("keeps unicode intact", () => {
    expect(csvCell("₹ चाय ☕")).toBe('"₹ चाय ☕"');
  });
});

describe("toCsv", () => {
  it("adds a BOM and CRLF row separators", () => {
    const out = toCsv([["a", "b"], ["=1", "2"]]);
    expect(out.startsWith("﻿")).toBe(true);
    expect(out.slice(1)).toBe('"a","b"\r\n"\'=1","2"');
  });
});

describe("newId", () => {
  it("returns RFC4122 v4 ids, with and without crypto.randomUUID", () => {
    const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(newId()).toMatch(v4);
    const real = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const ids = new Set(Array.from({ length: 200 }, newId));
      expect(ids.size).toBe(200);
      for (const id of ids) expect(id).toMatch(v4);
    } finally {
      Object.defineProperty(globalThis.crypto, "randomUUID", { value: real, configurable: true });
    }
  });
});
