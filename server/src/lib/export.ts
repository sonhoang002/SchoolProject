import type { Response } from 'express';
import { z } from 'zod';

export const ExportFormat = z.enum(['json', 'csv', 'xml']).default('csv');
export type ExportFormat = z.infer<typeof ExportFormat>;

type Rows = Record<string, unknown>[];

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  // Neutralise spreadsheet formula injection (=, +, -, @ at the start).
  if (/^[=+\-@]/.test(s) && typeof value === 'string') s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Rows): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(',')];
  for (const row of rows) lines.push(headers.map((h) => csvCell(row[h])).join(','));
  return '﻿' + lines.join('\r\n'); // BOM so Excel reads UTF-8 correctly
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Characters that are illegal in XML 1.0
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

export function toXml(rows: Rows, root: string, item: string): string {
  const body = rows
    .map((row) => {
      const fields = Object.entries(row)
        .map(([k, v]) => (v === null || v === undefined ? `    <${k}/>` : `    <${k}>${xmlEscape(String(v))}</${k}>`))
        .join('\n');
      return `  <${item}>\n${fields}\n  </${item}>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<${root} exported="${new Date().toISOString()}" count="${rows.length}">\n${body}\n</${root}>\n`;
}

export function sendExport(res: Response, rows: Rows, format: ExportFormat, name: string, item: string): void {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${name}-${stamp}.${format}`;
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  if (format === 'json') {
    res.type('application/json').send(JSON.stringify({ exported: new Date().toISOString(), count: rows.length, [name]: rows }, null, 2));
  } else if (format === 'xml') {
    res.type('application/xml').send(toXml(rows, name, item));
  } else {
    res.type('text/csv').send(toCsv(rows));
  }
}
