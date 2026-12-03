/** CSV downloads that open cleanly in Excel. */

// A text cell starting with = + - @ would run as a formula in Excel; prefix it with ' to keep it text.
const cell = (value) => {
  if (value == null) return '';
  let s = typeof value === 'number' ? String(Math.round(value * 100) / 100) : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** columns: [{ label, value: key or (row) => value }] */
const toCsv = (columns, rows) => {
  const lines = [columns.map((c) => cell(c.label))];
  rows.forEach((row) => lines.push(columns.map((c) => cell(typeof c.value === 'function' ? c.value(row) : row[c.value]))));
  // The BOM tells Excel the file is UTF-8, so ₹ and non-English names show correctly.
  return `﻿${lines.map((l) => l.join(',')).join('\r\n')}`;
};

const sendCsv = (res, filename, columns, rows) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(toCsv(columns, rows));
};

module.exports = { toCsv, sendCsv };
