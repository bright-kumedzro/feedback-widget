const COLS = ['id', 'created_at', 'status', 'rating', 'message', 'email', 'page_url', 'browser', 'os', 'device', 'viewport', 'lang'];

/* Every cell is quoted. Cells that start with = + - @ (or tab/CR) get a leading apostrophe so a spreadsheet never runs them as a formula. */
export function cell(v) {
  let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function toCsv(rows) {
  const lines = [COLS.map(cell).join(',')];
  for (const r of rows) lines.push(COLS.map((c) => cell(r[c])).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';   // BOM so Excel reads UTF-8 (Ewe, Twi, emoji) correctly
}
