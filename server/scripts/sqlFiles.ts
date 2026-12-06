import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

export const DATABASE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database');
export const DATASET_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dataset');

/**
 * Split a .sql file into statements, honouring DELIMITER lines the way the
 * mysql command-line client and Workbench do (needed for triggers/procedures).
 */
export function splitSql(text: string): string[] {
  const statements: string[] = [];
  let delimiter = ';';
  let buffer: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const delimiterMatch = /^\s*DELIMITER\s+(\S+)\s*$/i.exec(line);
    if (delimiterMatch) {
      delimiter = delimiterMatch[1];
      continue;
    }
    if (buffer.length === 0 && /^\s*(--.*)?$/.test(line)) continue; // comment/blank between statements
    buffer.push(rawLine);
    if (line.endsWith(delimiter)) {
      const stmt = buffer.join('\n').trimEnd();
      statements.push(stmt.slice(0, stmt.length - delimiter.length).trim());
      buffer = [];
    }
  }
  const rest = buffer.join('\n').trim();
  if (rest) statements.push(rest);
  return statements.filter((s) => s.length > 0);
}

export function readSqlFile(name: string, replacements: Record<string, string> = {}): string[] {
  let text = readFileSync(path.join(DATABASE_DIR, name), 'utf8');
  for (const [key, value] of Object.entries(replacements)) {
    text = text.split(`{{${key}}}`).join(value.replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
  }
  return splitSql(text);
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined) {
    console.error(`Missing ${name} in server/.env (copy server/.env.example).`);
    process.exit(1);
  }
  return value;
}

export async function rootConnection(database?: string) {
  return mysql.createConnection({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: requireEnv('DB_ROOT_USER'),
    password: requireEnv('DB_ROOT_PASSWORD'),
    database,
    dateStrings: true,
    multipleStatements: false,
  });
}
