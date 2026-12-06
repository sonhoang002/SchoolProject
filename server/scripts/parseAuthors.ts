const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v|m\.?d\.?|ph\.?d\.?)$/i;
const ROLE_AT_END = /\s*\(([A-Z]{3})\)\s*$/;

export interface ParsedAuthor {
  last: string;
  first: string | null;
  role: string;
}

/**
 * "By Ripken, Cal, Jr., Iooss, Walter (PHT), and Vancil, Mark (EDT)" ->
 *   [{Ripken, Cal Jr., AUT}, {Iooss, Walter, PHT}, {Vancil, Mark, EDT}]
 * Names are "Last, First" pairs separated by commas; a trailing "(XXX)" is a
 * contributor-role code. A token that already carries a role code with no
 * comma partner (e.g. "Time-Life Books (COR)") is a single-part name.
 */
export function parseAuthors(raw: string): ParsedAuthor[] {
  let s = raw.trim().replace(/^By\b\s*/i, '').trim();
  if (!s) return [];
  s = s.replace(/,?\s+and\s+/g, ', ');
  const tokens = s.split(/\s*,\s*/).filter(Boolean);
  const out: ParsedAuthor[] = [];
  let i = 0;
  while (i < tokens.length) {
    let token = tokens[i];
    let role = 'AUT';
    const own = ROLE_AT_END.exec(token);
    if (own || i === tokens.length - 1) {
      if (own) {
        role = own[1];
        token = token.replace(ROLE_AT_END, '');
      }
      out.push({ last: token.trim(), first: null, role });
      i += 1;
      continue;
    }
    let first = tokens[i + 1];
    i += 2;
    while (i < tokens.length && SUFFIX.test(tokens[i].replace(ROLE_AT_END, ''))) {
      first = `${first} ${tokens[i]}`;
      i += 1;
    }
    const r = ROLE_AT_END.exec(first);
    if (r) {
      role = r[1];
      first = first.replace(ROLE_AT_END, '');
    }
    out.push({ last: token.trim(), first: first.trim() || null, role });
  }
  return out
    .filter((a) => a.last.length > 0)
    .map((a) => ({ last: a.last.slice(0, 150), first: a.first ? a.first.slice(0, 100) : null, role: a.role }));
}
