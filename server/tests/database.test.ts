/**
 * Database-level tests: privileges of each MySQL account, constraints and
 * triggers. These prove the rules hold even if the web application were
 * bypassed entirely.
 */
import 'dotenv/config';
import mysql, { type Connection } from 'mysql2/promise';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const connect = (user: string, password: string) =>
  mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user, password, database: 'campus_library' });

let auth: Connection;
let staff: Connection;
let patron: Connection;
let root: Connection;

beforeAll(async () => {
  auth = await connect('lms_auth', process.env.LMS_AUTH_PASSWORD!);
  staff = await connect('lms_staff', process.env.LMS_STAFF_PASSWORD!);
  patron = await connect('lms_patron', process.env.LMS_PATRON_PASSWORD!);
  root = await connect(process.env.DB_ROOT_USER!, process.env.DB_ROOT_PASSWORD!);
});
afterAll(async () => {
  await Promise.all([auth, staff, patron, root].map((c) => c.end()));
});

const errno = async (p: Promise<unknown>) => {
  try {
    await p;
    return 0;
  } catch (e) {
    return (e as { errno: number }).errno;
  }
};

describe('least-privilege accounts', () => {
  it('auth account can read credentials but nothing else', async () => {
    const [rows] = await auth.query('SELECT email, password_hash FROM patrons LIMIT 1');
    expect((rows as unknown[]).length).toBe(1);
    expect(await errno(auth.query('SELECT title FROM books LIMIT 1'))).toBe(1142);
    expect(await errno(auth.query('SELECT phone_number FROM patrons LIMIT 1'))).toBe(1143);
  });

  it('staff account cannot read password hashes', async () => {
    expect(await errno(staff.query('SELECT password_hash FROM patrons LIMIT 1'))).toBe(1143);
    expect(await errno(staff.query('SELECT password_hash FROM librarians LIMIT 1'))).toBe(1143);
    // SELECT * touches the hidden column, so MySQL refuses the whole query.
    expect([1142, 1143]).toContain(await errno(staff.query('SELECT * FROM patrons LIMIT 1')));
  });

  it('staff account cannot write loans, fines or payments directly', async () => {
    expect(await errno(staff.query("INSERT INTO payments (fine_id, amount, payment_method, receipt_number, received_by_librarian_id) VALUES (1, 1, 'CASH', 'RCPT99999999', 1)"))).toBe(1142);
    expect(await errno(staff.query('UPDATE fines SET amount = 0.01 WHERE fine_id = 1'))).toBe(1142);
    expect(await errno(staff.query('DELETE FROM book_issues WHERE issue_id = 1'))).toBe(1142);
    expect(await errno(staff.query('DELETE FROM audit_log'))).toBe(1142);
  });

  it('patron account cannot read anyone’s loans, fines or personal data', async () => {
    expect(await errno(patron.query('SELECT * FROM book_issues LIMIT 1'))).toBe(1142);
    expect(await errno(patron.query('SELECT * FROM fines LIMIT 1'))).toBe(1142);
    expect(await errno(patron.query('SELECT email FROM patrons LIMIT 1'))).toBe(1142);
    expect(await errno(patron.query('CALL sp_checkout("31000000001", 1, 1, @x)'))).toBe(1370);
    const [rows] = await patron.query('SELECT title FROM books LIMIT 1');
    expect((rows as unknown[]).length).toBe(1);
  });

  it('no application account can modify the schema', async () => {
    expect(await errno(staff.query('DROP TABLE audit_log'))).toBe(1142);
    expect(await errno(staff.query('ALTER TABLE books ADD COLUMN x INT'))).toBe(1142);
  });
});

describe('constraints and triggers', () => {
  it('rejects malformed phone numbers and e-mails (CHECK constraints)', async () => {
    expect(await errno(root.query("UPDATE patrons SET phone_number = '0123456789' WHERE patron_id = 1"))).toBe(3819);
    expect(await errno(root.query("UPDATE patrons SET email = 'not-an-email' WHERE patron_id = 1"))).toBe(3819);
  });

  it('prevents two open loans for one physical copy', async () => {
    const [[loan]] = (await root.query('SELECT copy_id FROM book_issues WHERE returned_at IS NULL LIMIT 1')) as unknown as [{ copy_id: number }[]];
    const err = await errno(
      root.query('INSERT INTO book_issues (copy_id, patron_id, issued_by_librarian_id, due_date) VALUES (?, 2, 1, DATE_ADD(CURRENT_DATE, INTERVAL 7 DAY))', [loan.copy_id]),
    );
    expect(err).toBe(1062);
  });

  it('refuses to lend a lost or withdrawn copy even on a direct INSERT', async () => {
    const [[copy]] = (await root.query("SELECT copy_id FROM book_copies WHERE inventory_status = 'LOST' LIMIT 1")) as unknown as [{ copy_id: number }[]];
    const err = await errno(
      root.query('INSERT INTO book_issues (copy_id, patron_id, issued_by_librarian_id, due_date) VALUES (?, 2, 1, DATE_ADD(CURRENT_DATE, INTERVAL 7 DAY))', [copy.copy_id]),
    );
    expect(err).toBe(1644);
  });

  it('makes payments permanent, even for root', async () => {
    expect(await errno(root.query('UPDATE payments SET amount = amount WHERE payment_id = 1'))).toBe(1644);
    expect(await errno(root.query('DELETE FROM payments WHERE payment_id = 1'))).toBe(1644);
    expect(await errno(root.query('DELETE FROM fines WHERE fine_id = 1'))).toBe(1644);
  });

  it('fine balances in the view always equal amount − waived − paid', async () => {
    const [rows] = await root.query(`
      SELECT COUNT(*) AS bad FROM v_fine_balances AS v
      WHERE v.outstanding_amount <> v.amount - v.waived_amount
            - COALESCE((SELECT SUM(amount) FROM payments AS p WHERE p.fine_id = v.fine_id), 0)
         OR v.outstanding_amount < 0`);
    expect((rows as { bad: number }[])[0].bad).toBe(0);
  });

  it('category tree has no orphans and every book category resolves to a path', async () => {
    const [rows] = await root.query(`
      SELECT COUNT(*) AS bad FROM books AS b
      LEFT JOIN v_category_paths AS p ON p.category_id = b.category_id
      WHERE b.category_id IS NOT NULL AND p.category_id IS NULL`);
    expect((rows as { bad: number }[])[0].bad).toBe(0);
  });
});
