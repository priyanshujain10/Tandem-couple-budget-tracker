/** Quote a CSV cell and neutralise spreadsheet formula injection (=, +, -, @, tab, CR at the start). */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** UTF-8 BOM so Excel detects the encoding; CRLF line endings per RFC 4180. */
export function toCsv(rows: string[][]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
