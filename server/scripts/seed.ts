/**
 * Loads the database:
 *   1. The catalog (books, authors, contributor roles, publishers and the
 *      category tree) comes from dataset/BooksDatasetClean.csv.
 *   2. People and circulation history (departments, patrons, librarians,
 *      physical copies, loans, fines, payments) are generated with a seeded
 *      random generator, so every run produces the same, realistic data.
 *
 *   npm run db:seed              all ~103,000 titles
 *   npm run db:seed -- --limit 5000   a smaller catalog for quick testing
 */
import bcrypt from 'bcryptjs';
import { parse } from 'csv-parse/sync';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Connection } from 'mysql2/promise';
import { parseAuthors } from './parseAuthors.js';
import { DATASET_DIR, requireEnv, rootConnection } from './sqlFiles.js';

// ----------------------------------------------------------------- helpers

/** Deterministic PRNG (mulberry32) so the seed data is reproducible. */
function makeRandom(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
    chance: (p: number) => next() < p,
    weighted: <T>(items: readonly (readonly [T, number])[]): T => {
      const total = items.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [item, w] of items) {
        r -= w;
        if (r <= 0) return item;
      }
      return items[items.length - 1][0];
    },
  };
}
const rand = makeRandom(3800);

const DAY = 86_400_000;
const today = new Date();
today.setHours(0, 0, 0, 0);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ymdhms = (d: Date) =>
  `${ymd(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
const atHour = (d: Date, h: number, m = 0) => {
  const x = new Date(d);
  x.setHours(h, m, 0, 0);
  return x;
};
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Same idea as utf8mb4_0900_ai_ci: case- and accent-insensitive key. */
const foldKey = (s: string) => clean(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Data cleaning: non-breaking spaces, tabs and runs of spaces -> one space. */
const clean = (s: string) => s.replace(/[\s  -​　]+/gu, ' ').trim();

async function insertBatches(conn: Connection, table: string, columns: string[], rows: unknown[][], batch = 1000) {
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch);
    await conn.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ?`, [chunk]);
  }
}

// ----------------------------------------------------- dataset parsing

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const ROLE_NAMES: Record<string, string> = {
  AUT: 'Author',
  EDT: 'Editor',
  ILT: 'Illustrator',
  COR: 'Corporate author',
  PHT: 'Photographer',
  FRW: 'Foreword author',
  CON: 'Contributor',
  COM: 'Compiler',
  TRN: 'Translator',
  INT: 'Introduction author',
  ADP: 'Adapter',
  CRT: 'Creator',
  NRT: 'Narrator',
  AFT: 'Afterword author',
  ART: 'Artist',
  RTL: 'Reteller',
  COL: 'Collaborator',
  COP: 'Copyright holder',
  PRD: 'Producer',
  CIA: 'Cover artist',
  VOC: 'Vocalist',
};

interface CsvRecord {
  Title: string;
  Authors: string;
  Description: string;
  Category: string;
  Publisher: string;
  'Price Starting With ($)': string;
  'Publish Date (Month)': string;
  'Publish Date (Year)': string;
}

// ------------------------------------------------------------- people

const FIRST_NAMES = ['James', 'Mary', 'Robert', 'Patricia', 'John', 'Jennifer', 'Michael', 'Linda', 'David', 'Elizabeth', 'William', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica', 'Thomas', 'Sarah', 'Christopher', 'Karen', 'Daniel', 'Lisa', 'Matthew', 'Nancy', 'Anthony', 'Sandra', 'Mark', 'Ashley', 'Steven', 'Emily', 'Andrew', 'Michelle', 'Joshua', 'Amanda', 'Kevin', 'Melissa', 'Brian', 'Stephanie', 'Ethan', 'Olivia', 'Noah', 'Sophia', 'Liam', 'Isabella', 'Mason', 'Ava', 'Lucas', 'Mia', 'Aiden', 'Harper', 'Wei', 'Priya', 'Mohammed', 'Fatima', 'Carlos', 'Lucia', 'Hiroshi', 'Yuna', 'Kwame', 'Amara', 'Diego', 'Sofia', 'Arjun', 'Ananya', 'Minh', 'Linh', 'Omar', 'Leila', 'Mateo', 'Valentina'];
const LAST_NAMES = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson', 'Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Torres', 'Nguyen', 'Hill', 'Flores', 'Green', 'Adams', 'Nelson', 'Baker', 'Hall', 'Rivera', 'Campbell', 'Mitchell', 'Carter', 'Roberts', 'Patel', 'Kim', 'Chen', 'Okafor', 'Haddad', 'Novak', 'Kowalski', 'Ivanova', 'Tanaka', 'Mensah', 'Silva', 'Duarte', 'Schmidt', 'Rossi', 'Dubois', 'Cohen', 'Singh', 'Tran', 'Park', 'Ortiz'];
const AREA_CODES = ['312', '773', '872', '847', '630', '708', '331', '815', '779', '224'];

const DEPARTMENTS: [string, string, string][] = [
  ['BIOL', 'Biology', 'Science Hall 210'],
  ['BUS', 'Business Administration', 'Commerce Building 105'],
  ['CHEM', 'Chemistry', 'Science Hall 330'],
  ['CSC', 'Computer Science', 'Engineering Center 402'],
  ['ECON', 'Economics', 'Commerce Building 220'],
  ['EDU', 'Education', 'Learning Commons 118'],
  ['ENG', 'English', 'Humanities Hall 301'],
  ['HIST', 'History', 'Humanities Hall 214'],
  ['MATH', 'Mathematics', 'Engineering Center 210'],
  ['MUS', 'Music', 'Fine Arts Center 120'],
  ['NURS', 'Nursing', 'Health Sciences 140'],
  ['PHIL', 'Philosophy', 'Humanities Hall 120'],
  ['PSY', 'Psychology', 'Social Sciences 305'],
  ['SOC', 'Sociology', 'Social Sciences 210'],
];

// [name, loan days, max loans, max renewals, daily rate, cap, weight]
const PATRON_TYPES = [
  ['Faculty', 60, 25, 3, 0.1, 10.0, 18],
  ['Graduate Student', 28, 15, 2, 0.25, 15.0, 22],
  ['Undergraduate', 21, 8, 2, 0.25, 15.0, 45],
  ['Staff', 28, 10, 2, 0.25, 15.0, 8],
  ['Community Member', 14, 4, 1, 0.5, 20.0, 7],
] as const;

function phone(): string {
  return `${rand.pick(AREA_CODES)}${rand.int(2, 9)}${rand.int(0, 9)}${rand.int(0, 9)}${String(rand.int(0, 9999)).padStart(4, '0')}`;
}

// ------------------------------------------------------------------ main

async function main() {
  const limitArg = process.argv.indexOf('--limit');
  const limit = limitArg > 0 ? Number(process.argv[limitArg + 1]) : Infinity;
  const demoPassword = requireEnv('DEMO_PASSWORD');
  const started = Date.now();

  console.log('Reading dataset/BooksDatasetClean.csv ...');
  const records = parse(readFileSync(path.join(DATASET_DIR, 'BooksDatasetClean.csv')), {
    columns: true,
    skip_empty_lines: true,
    relax_quotes: true,
    trim: false,
  }) as CsvRecord[];
  const books = records.filter((r) => r.Title && clean(r.Title)).slice(0, limit);
  console.log(`  ${books.length.toLocaleString()} titles`);

  const conn = await rootConnection('campus_library');
  await conn.query('SET @lms_seeding = 1');
  // Seeding replaces everything; the schema script already created empty tables.
  for (const t of ['payments', 'fines', 'book_issues', 'book_copies', 'book_authors', 'books', 'authors', 'categories', 'publishers', 'contributor_roles', 'librarians', 'patrons', 'patron_types', 'departments', 'audit_log']) {
    const [[row]] = (await conn.query(`SELECT COUNT(*) AS n FROM ${t}`)) as unknown as [{ n: number }[]];
    if (row.n > 0) {
      console.error(`Table ${t} is not empty. Run "npm run db:reset" to rebuild from scratch.`);
      process.exit(1);
    }
  }

  // ---------------------------------------------------- catalog tables
  const roleCodes = new Set<string>(Object.keys(ROLE_NAMES));
  const publisherIds = new Map<string, number>();
  const publisherRows: unknown[][] = [];
  const categoryIds = new Map<string, number>(); // folded path -> id
  const categoryRows: unknown[][] = [];
  const categoryTop = new Map<number, string>(); // id -> top-level name
  const authorIds = new Map<string, number>();
  const authorRows: unknown[][] = [];
  const bookRows: unknown[][] = [];
  const bookAuthorRows: unknown[][] = [];
  const bookMeta: { id: number; price: number; year: number | null; top: string | null }[] = [];

  books.forEach((r, index) => {
    const bookId = index + 1;

    // Publisher
    let publisherId: number | null = null;
    const pubName = clean(r.Publisher).slice(0, 150);
    if (pubName) {
      const key = foldKey(pubName);
      publisherId = publisherIds.get(key) ?? null;
      if (!publisherId) {
        publisherId = publisherIds.size + 1;
        publisherIds.set(key, publisherId);
        publisherRows.push([publisherId, pubName]);
      }
    }

    // Category path -> tree nodes
    let categoryId: number | null = null;
    let topName: string | null = null;
    const parts = r.Category.split(' , ').map(clean).filter(Boolean);
    let pathKey = '';
    for (const [depth, part] of parts.entries()) {
      const name = part.slice(0, 100);
      if (depth === 0) topName = name;
      pathKey += `>${foldKey(name)}`;
      let id = categoryIds.get(pathKey);
      if (!id) {
        id = categoryIds.size + 1;
        categoryIds.set(pathKey, id);
        categoryRows.push([id, categoryId, name]);
        categoryTop.set(id, topName!);
      }
      categoryId = id;
    }

    // Price / date
    const price = Number.parseFloat(r['Price Starting With ($)']) || 0;
    const year = Number.parseInt(r['Publish Date (Year)'], 10);
    const validYear = year >= 1450 && year <= 2100 ? year : null;
    const month = MONTHS.indexOf(r['Publish Date (Month)'].trim().toLowerCase()) + 1;

    bookRows.push([
      bookId,
      clean(r.Title).slice(0, 300),
      r.Description.trim() || null,
      publisherId,
      categoryId,
      round2(price),
      validYear,
      validYear && month > 0 ? month : null,
    ]);
    bookMeta.push({ id: bookId, price, year: validYear, top: topName });

    // Contributors
    const seen = new Set<string>();
    let order = 0;
    for (const a of parseAuthors(clean(r.Authors))) {
      const key = `${foldKey(a.last)}|${foldKey(a.first ?? '')}`;
      let authorId = authorIds.get(key);
      if (!authorId) {
        authorId = authorIds.size + 1;
        authorIds.set(key, authorId);
        authorRows.push([authorId, a.last, a.first]);
      }
      if (!roleCodes.has(a.role)) roleCodes.add(a.role);
      const link = `${authorId}|${a.role}`;
      if (seen.has(link)) continue;
      seen.add(link);
      bookAuthorRows.push([bookId, authorId, a.role, ++order]);
    }
  });

  console.log('Inserting catalog ...');
  await insertBatches(
    conn,
    'contributor_roles',
    ['role_code', 'role_name'],
    [...roleCodes].map((c) => [c, ROLE_NAMES[c] ?? `Contributor (${c})`]),
  );
  await insertBatches(conn, 'publishers', ['publisher_id', 'publisher_name'], publisherRows);
  await insertBatches(conn, 'categories', ['category_id', 'parent_category_id', 'category_name'], categoryRows);
  await insertBatches(conn, 'authors', ['author_id', 'last_name', 'first_name'], authorRows);
  await insertBatches(
    conn,
    'books',
    ['book_id', 'title', 'book_description', 'publisher_id', 'category_id', 'list_price', 'publication_year', 'publication_month'],
    bookRows,
    500,
  );
  await insertBatches(conn, 'book_authors', ['book_id', 'author_id', 'role_code', 'author_order'], bookAuthorRows);
  console.log(
    `  ${bookRows.length.toLocaleString()} books, ${authorRows.length.toLocaleString()} authors, ` +
      `${publisherRows.length.toLocaleString()} publishers, ${categoryRows.length.toLocaleString()} categories`,
  );

  // ----------------------------------------------------- reference data
  await insertBatches(
    conn,
    'departments',
    ['department_code', 'department_name', 'office_location', 'phone_number'],
    DEPARTMENTS.map(([code, name, office]) => [code, name, office, phone()]),
  );
  await insertBatches(
    conn,
    'patron_types',
    ['type_name', 'loan_period_days', 'max_active_loans', 'max_renewals', 'daily_fine_rate', 'max_overdue_fine'],
    PATRON_TYPES.map((t) => t.slice(0, 6)),
  );

  console.log('Hashing demo passwords (bcrypt) ...');
  const hash = () => bcrypt.hash(demoPassword, 10);

  // Librarians: [first, last, email, admin, hired]
  const librarianSeed: [string, string, string, boolean, string][] = [
    ['Grace', 'Holloway', 'admin@library.example.edu', true, '2012-08-15'],
    ['Marcus', 'Bell', 'librarian@library.example.edu', false, '2016-01-11'],
    ['Elena', 'Vasquez', 'elena.vasquez@library.example.edu', false, '2018-06-04'],
    ['Samuel', 'Osei', 'samuel.osei@library.example.edu', false, '2020-09-21'],
    ['Hannah', 'Brooks', 'hannah.brooks@library.example.edu', false, '2022-03-14'],
    ['Daniel', 'Cho', 'daniel.cho@library.example.edu', false, '2024-07-01'],
  ];
  const librarianRows: unknown[][] = [];
  for (const [i, [first, last, email, admin, hired]] of librarianSeed.entries()) {
    librarianRows.push([i + 1, `LIB${String(i + 1).padStart(4, '0')}`, first, last, email, await hash(), admin, true, hired]);
  }
  await insertBatches(
    conn,
    'librarians',
    ['librarian_id', 'employee_number', 'first_name', 'last_name', 'email', 'password_hash', 'is_admin', 'is_active', 'hired_on'],
    librarianRows,
  );
  const librarianIds = librarianRows.map((r) => r[0] as number);

  // Patrons. #1 is the demo account.
  interface Patron { id: number; type: number; joined: Date; active: boolean }
  const patrons: Patron[] = [];
  const patronRows: unknown[][] = [];
  const usedEmails = new Set<string>();
  const PATRON_COUNT = 260;
  for (let i = 1; i <= PATRON_COUNT; i++) {
    const demo = i === 1;
    const first = demo ? 'Avery' : rand.pick(FIRST_NAMES);
    const last = demo ? 'Johnson' : rand.pick(LAST_NAMES);
    const typeIndex = demo ? 1 : rand.weighted(PATRON_TYPES.map((t, idx) => [idx, t[6]] as const));
    const type = typeIndex + 1;
    let email = demo ? 'patron@example.edu' : `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '');
    if (!demo) {
      let candidate = `${email}@example.edu`;
      let n = 2;
      while (usedEmails.has(candidate)) candidate = `${email}${n++}@example.edu`;
      email = candidate;
    }
    usedEmails.add(email);
    const joined = demo ? addDays(today, -800) : addDays(today, -rand.int(30, 2400));
    const active = demo || rand.chance(0.95);
    const dept = PATRON_TYPES[typeIndex][0] === 'Community Member' ? null : rand.int(1, DEPARTMENTS.length);
    patrons.push({ id: i, type, joined, active });
    patronRows.push([
      i, type, dept, `P${String(10000 + i).padStart(8, '0')}`, first, last, email,
      rand.chance(0.85) ? phone() : null, await hash(), active, ymd(joined),
    ]);
  }
  await insertBatches(
    conn,
    'patrons',
    ['patron_id', 'patron_type_id', 'department_id', 'library_card', 'first_name', 'last_name', 'email', 'phone_number', 'password_hash', 'is_active', 'joined_on'],
    patronRows,
  );
  console.log(`  ${librarianRows.length} librarians, ${patronRows.length} patrons`);

  // ------------------------------------------------------ physical copies
  interface Copy { id: number; bookId: number; price: number; freeFrom: Date; status: string; condition: string }
  const copies: Copy[] = [];
  const copyRows: unknown[][] = [];
  let barcode = 31000000001;
  for (const b of bookMeta) {
    const count = rand.chance(0.05) ? 3 : rand.chance(0.18) ? 2 : 1;
    const prefix = (b.top ?? 'General').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'GEN';
    for (let c = 0; c < count; c++) {
      const id = copies.length + 1;
      const earliest = b.year && b.year > 2008 ? new Date(b.year, 0, 15) : new Date(2008, 0, 15);
      const acquired = addDays(earliest, rand.int(0, Math.max(1, daysBetween(earliest, addDays(today, -60)))));
      const status = rand.weighted([['ACTIVE', 970], ['MAINTENANCE', 15], ['WITHDRAWN', 15]] as const);
      const condition = rand.weighted([['NEW', 30], ['GOOD', 50], ['WORN', 16], ['DAMAGED', 4]] as const);
      copies.push({ id, bookId: b.id, price: b.price, freeFrom: acquired, status, condition });
      copyRows.push([id, b.id, String(barcode++), `${prefix}-${String(rand.int(1, 60)).padStart(2, '0')}`, ymd(acquired), condition, status]);
    }
  }
  await insertBatches(
    conn,
    'book_copies',
    ['copy_id', 'book_id', 'barcode', 'shelf_location', 'acquired_on', 'copy_condition', 'inventory_status'],
    copyRows,
  );
  console.log(`  ${copyRows.length.toLocaleString()} physical copies`);

  // ------------------------------------------------ circulation history
  // Borrowing concentrates on a "popular shelf" of recent, well-known
  // subjects, the way real circulation does.
  const popularTops = new Set(['Fiction', 'Juvenile Fiction', 'Young Adult Fiction', 'Cooking', 'History', 'Biography & Autobiography', 'Business & Economics', 'Self-help', 'Science', 'Computers', 'Psychology', 'Religion', 'Health & Fitness', 'Travel', 'Political Science', 'Social Science', 'Art', 'Poetry', 'Education', 'Philosophy']);
  const lendable = copies.filter((c) => c.status === 'ACTIVE' && c.condition !== 'DAMAGED');
  const popular = lendable.filter((c) => {
    const meta = bookMeta[c.bookId - 1];
    return meta.top && popularTops.has(meta.top) && (meta.year ?? 0) >= 1995;
  });
  const shelf: Copy[] = [];
  while (shelf.length < Math.min(3000, popular.length)) {
    const c = rand.pick(popular);
    if (!shelf.includes(c)) shelf.push(c);
  }
  const shelfPool = shelf.length ? shelf : lendable;

  interface Loan {
    id: number; copy: Copy; patron: Patron; issuedBy: number; returnedTo: number | null;
    issued: Date; due: Date; returned: Date | null; renewals: number; damaged: boolean; lost: boolean;
  }
  const loans: Loan[] = [];
  const patronLoans = new Map<number, Loan[]>();
  const WINDOW = 540; // days of history
  const LOAN_TARGET = 4200;
  const lostCopies = new Set<number>();
  const busyPatrons = patrons.filter((p) => p.active && p.id !== 1);

  for (let attempt = 0; loans.length < LOAN_TARGET && attempt < LOAN_TARGET * 6; attempt++) {
    // More borrowing in recent months and during semesters.
    const back = Math.floor(Math.pow(rand.next(), 1.25) * WINDOW);
    const day = addDays(today, -back);
    const month = day.getMonth();
    if ((month === 6 || month === 11) && rand.chance(0.45)) continue; // quieter in July / December
    if (day.getDay() === 0 && rand.chance(0.7)) continue; // few Sunday checkouts
    const patron = rand.pick(busyPatrons);
    if (patron.joined > day) continue;
    const type = PATRON_TYPES[patron.type - 1];
    const copy = rand.pick(shelfPool);
    if (lostCopies.has(copy.id) || copy.freeFrom > day) continue;
    const mine = patronLoans.get(patron.id) ?? [];
    const openThen = mine.filter((l) => l.issued <= day && (!l.returned || l.returned > day)).length;
    if (openThen >= Math.min(type[2], 6)) continue;

    const issued = atHour(day, rand.int(9, 19), rand.int(0, 59));
    let due = addDays(day, type[1]);
    let renewals = 0;
    // When the patron gives it back, relative to the due date.
    const behaviour = rand.weighted([['early', 64], ['late', 26], ['very_late', 4], ['renew', 6]] as const);
    let backDay: Date;
    if (behaviour === 'renew' && type[3] > 0) {
      renewals = 1;
      due = addDays(due, type[1]);
      backDay = addDays(day, rand.int(type[1], type[1] * 2 - 1));
    } else if (behaviour === 'late') {
      backDay = addDays(due, rand.int(1, 21));
    } else if (behaviour === 'very_late') {
      backDay = addDays(due, rand.int(22, 75));
    } else {
      backDay = addDays(day, rand.int(1, type[1]));
    }
    let returned: Date | null = backDay <= addDays(today, -1) ? atHour(backDay, rand.int(9, 19), rand.int(0, 59)) : null;
    let lost = false;
    if (behaviour === 'very_late' && returned && rand.chance(0.18)) lost = true;
    if (returned && returned <= issued) returned = addDays(issued, 1);

    const loan: Loan = {
      id: loans.length + 1, copy, patron, issuedBy: rand.pick(librarianIds),
      returnedTo: returned ? rand.pick(librarianIds) : null,
      issued, due, returned, renewals, damaged: !!returned && !lost && rand.chance(0.012), lost,
    };
    loans.push(loan);
    mine.push(loan);
    patronLoans.set(patron.id, mine);
    copy.freeFrom = returned ? addDays(returned, 1) : addDays(today, 3650);
    if (lost) {
      lostCopies.add(copy.id);
      copy.freeFrom = addDays(today, 3650);
    }
  }

  // Hand-made history for the demo patron so every patron feature shows.
  const demo = patrons[0];
  const freeCopy = () => {
    for (;;) {
      const c = rand.pick(lendable);
      if (c.freeFrom <= addDays(today, -400) && !lostCopies.has(c.id)) return c;
    }
  };
  const demoLoan = (issuedAgo: number, dueAfter: number, returnedAgo: number | null) => {
    const copy = freeCopy();
    const issued = atHour(addDays(today, -issuedAgo), 14, 5);
    const returned = returnedAgo === null ? null : atHour(addDays(today, -returnedAgo), 11, 20);
    const loan: Loan = {
      id: loans.length + 1, copy, patron: demo, issuedBy: 2, returnedTo: returned ? 2 : null,
      issued, due: addDays(addDays(today, -issuedAgo), dueAfter), returned, renewals: 0, damaged: false, lost: false,
    };
    copy.freeFrom = returned ? addDays(returned, 1) : addDays(today, 3650);
    loans.push(loan);
  };
  demoLoan(300, 28, 290); // on time
  demoLoan(200, 28, 160); // 12 days late -> fine
  demoLoan(90, 28, 70); // on time
  demoLoan(12, 28, null); // open, renewable
  demoLoan(5, 28, null); // open
  demoLoan(35, 28, null); // open, 7 days overdue

  loans.sort((a, b) => a.issued.getTime() - b.issued.getTime());
  loans.forEach((l, i) => (l.id = i + 1));

  await insertBatches(
    conn,
    'book_issues',
    ['issue_id', 'copy_id', 'patron_id', 'issued_by_librarian_id', 'returned_to_librarian_id', 'issued_at', 'due_date', 'returned_at', 'renewal_count'],
    loans.map((l) => [l.id, l.copy.id, l.patron.id, l.issuedBy, l.returnedTo, ymdhms(l.issued), ymd(l.due), l.returned ? ymdhms(l.returned) : null, l.renewals]),
  );

  // ------------------------------------------------ fines and payments
  interface Fine { id: number; loan: Loan; type: string; amount: number; assessed: Date; by: number }
  const fines: Fine[] = [];
  for (const l of loans) {
    if (!l.returned) continue;
    const type = PATRON_TYPES[l.patron.type - 1];
    const late = daysBetween(l.due, new Date(l.returned.getFullYear(), l.returned.getMonth(), l.returned.getDate()));
    if (late > 0) {
      fines.push({ id: 0, loan: l, type: 'OVERDUE', amount: round2(Math.min(late * type[4], type[5])), assessed: l.returned, by: l.returnedTo! });
    }
    if (l.damaged && l.copy.price > 0) {
      fines.push({ id: 0, loan: l, type: 'DAMAGE', amount: Math.max(round2(l.copy.price / 2), 1), assessed: l.returned, by: l.returnedTo! });
    }
    if (l.lost) {
      fines.push({ id: 0, loan: l, type: 'LOST', amount: Math.max(round2(l.copy.price), 5), assessed: l.returned, by: l.returnedTo! });
    }
  }
  fines.sort((a, b) => a.assessed.getTime() - b.assessed.getTime());
  fines.forEach((f, i) => (f.id = i + 1));

  const fineRows: unknown[][] = [];
  const paymentRows: unknown[][] = [];
  const reasons = ['First offense courtesy waiver', 'Book drop malfunction reported', 'Medical emergency documented', 'Library closure during due date', 'Hardship waiver approved by supervisor'];
  for (const f of fines) {
    const age = daysBetween(f.assessed, today);
    // Older fines are more likely to be resolved.
    const outcome = f.loan.patron.id === 1
      ? 'open'
      : rand.weighted([['paid', age > 20 ? 62 : 25], ['partial', 9], ['waived', 7], ['open', age > 20 ? 22 : 60]] as const);
    let waived = 0;
    let waivedBy: number | null = null;
    let reason: string | null = null;
    if (outcome === 'waived') {
      waived = f.amount;
      waivedBy = rand.pick(librarianIds);
      reason = rand.pick(reasons);
    }
    fineRows.push([f.id, f.loan.id, f.type, f.amount, ymdhms(f.assessed), f.by, waived, waivedBy, reason]);
    if (outcome === 'paid' || outcome === 'partial') {
      const amount = outcome === 'paid' ? f.amount : round2(Math.max(0.05, Math.floor((f.amount / 2) * 100) / 100));
      const paidAt = atHour(addDays(f.assessed, rand.int(0, Math.max(0, Math.min(20, age - 1)))), rand.int(9, 18), rand.int(0, 59));
      paymentRows.push([
        paymentRows.length + 1, f.id, amount, rand.weighted([['CARD', 55], ['CASH', 25], ['ONLINE', 17], ['CHECK', 3]] as const),
        `RCPT${String(paymentRows.length + 1).padStart(8, '0')}`, ymdhms(paidAt < f.assessed ? f.assessed : paidAt), rand.pick(librarianIds),
      ]);
    }
  }
  await insertBatches(
    conn,
    'fines',
    ['fine_id', 'issue_id', 'fine_type', 'amount', 'assessed_at', 'assessed_by_librarian_id', 'waived_amount', 'waived_by_librarian_id', 'waiver_reason'],
    fineRows,
  );
  await insertBatches(
    conn,
    'payments',
    ['payment_id', 'fine_id', 'amount', 'payment_method', 'receipt_number', 'paid_at', 'received_by_librarian_id'],
    paymentRows,
  );

  // Copy status side effects of the history.
  const lostIds = loans.filter((l) => l.lost).map((l) => l.copy.id);
  const damagedIds = loans.filter((l) => l.damaged).map((l) => l.copy.id);
  if (lostIds.length) await conn.query(`UPDATE book_copies SET inventory_status = 'LOST' WHERE copy_id IN (?)`, [lostIds]);
  if (damagedIds.length) await conn.query(`UPDATE book_copies SET copy_condition = 'DAMAGED' WHERE copy_id IN (?)`, [damagedIds]);

  await conn.query('SET @lms_seeding = NULL');
  await conn.query('ANALYZE TABLE books, book_copies, book_issues, authors, book_authors');

  const open = loans.filter((l) => !l.returned).length;
  const overdue = loans.filter((l) => !l.returned && l.due < today).length;
  console.log(`  ${loans.length.toLocaleString()} loans (${open} open, ${overdue} overdue), ${fineRows.length} fines, ${paymentRows.length} payments`);
  await conn.end();
  console.log(`Seed complete in ${Math.round((Date.now() - started) / 1000)}s.`);
  console.log(`Demo sign-ins (password: ${demoPassword}):`);
  console.log('  librarian@library.example.edu   (librarian)');
  console.log('  admin@library.example.edu       (librarian, admin)');
  console.log('  patron@example.edu              (patron)');
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.message}\n${(err as { sql?: string }).sql?.slice(0, 300) ?? ''}` : err);
  process.exit(1);
});
