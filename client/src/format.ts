const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const money = (n: number | null | undefined) => usd.format(Number(n ?? 0));
export const num = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('en-US');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-11-23' or '2026-11-23 14:05:00' -> 'Nov 23, 2026' (no timezone shifting). */
export function date(s: string | null | undefined): string {
  if (!s) return '—';
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function dateTime(s: string | null | undefined): string {
  if (!s) return '—';
  const time = s.slice(11, 16);
  if (!time) return date(s);
  const [h, min] = time.split(':').map(Number);
  return `${date(s)}, ${((h + 11) % 12) + 1}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function pubDate(year: number | null, month: number | null): string {
  if (!year) return 'Undated';
  return month ? `${MONTHS[month - 1]} ${year}` : String(year);
}

/** Whole days from today until the given date (negative when in the past). */
export function daysUntil(s: string): number {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / 86_400_000);
}

export function dueLabel(s: string): string {
  const n = daysUntil(s);
  if (n < 0) return `${-n} day${n === -1 ? '' : 's'} overdue`;
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  return `Due in ${n} days`;
}

export const phone = (p: string | null | undefined) =>
  p && p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : '—';

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong.';
}
