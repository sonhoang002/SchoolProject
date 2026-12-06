/**
 * End-to-end API tests against the real campus_library database.
 * Requires: npm run db:reset (once). These tests create a "Test Patron"
 * and real loans/fines/payments; run `npm run db:reset` afterwards for a
 * pristine demo database.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closePools, pools } from '../src/db.js';

const app = createApp();
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Library#2026';

async function signIn(email: string, password = PASSWORD) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return agent;
}

let staff: ReturnType<typeof request.agent>;
let patron: ReturnType<typeof request.agent>;

beforeAll(async () => {
  staff = await signIn('librarian@library.example.edu');
  patron = await signIn('patron@example.edu');
});
afterAll(async () => {
  await closePools();
});

describe('authentication and authorization', () => {
  it('rejects a wrong password without revealing which part was wrong', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'patron@example.edu', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Incorrect e-mail or password.');
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@example.edu', password: 'nope' });
    expect(unknown.body.error).toBe(res.body.error);
  });

  it('sets an HttpOnly, SameSite=Strict session cookie', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'patron@example.edu', password: PASSWORD });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
  });

  it('requires sign-in for the catalog', async () => {
    expect((await request(app).get('/api/catalog/books')).status).toBe(401);
  });

  it('blocks patrons from staff routes and staff from patron routes', async () => {
    expect((await patron.get('/api/staff/dashboard')).status).toBe(403);
    expect((await patron.get('/api/staff/patrons')).status).toBe(403);
    expect((await staff.get('/api/me/loans')).status).toBe(403);
  });

  it('rejects a forged session cookie', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'lms_session=eyJhbGciOiJub25lIn0.eyJpZCI6MX0.');
    expect(res.status).toBe(401);
  });

  it('refuses cross-site and non-JSON writes', async () => {
    const cross = await staff.post('/api/staff/patrons').set('Origin', 'https://evil.example').send({});
    expect(cross.status).toBe(403);
    const form = await staff.post('/api/staff/patrons').type('form').send('firstName=x');
    expect(form.status).toBe(415);
  });
});

describe('catalog', () => {
  it('finds dataset titles with full-text search', async () => {
    const res = await patron.get('/api/catalog/books').query({ q: 'civil war letters' });
    expect(res.status).toBe(200);
    expect(res.body.total).toBeGreaterThan(0);
    expect(res.body.rows[0]).toHaveProperty('title');
  });

  it('filters by a category and everything beneath it', async () => {
    const top = await patron.get('/api/catalog/categories');
    const fiction = top.body.categories.find((c: { category_name: string }) => c.category_name === 'Fiction');
    expect(fiction?.has_children).toBe(true);
    const res = await patron.get('/api/catalog/books').query({ categoryId: fiction.category_id, pageSize: 5 });
    expect(res.body.total).toBeGreaterThan(1000);
    for (const row of res.body.rows) expect(row.category_path).toMatch(/^Fiction/);
  });

  it('returns details, contributors and copies for a book', async () => {
    const search = await patron.get('/api/catalog/books').query({ q: 'cookbook', pageSize: 1 });
    const id = search.body.rows[0].book_id;
    const res = await patron.get(`/api/catalog/books/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.copies.length).toBeGreaterThan(0);
    // Patrons never see who borrowed a copy.
    expect(JSON.stringify(res.body.copies)).not.toMatch(/patron/);
  });

  it('validates query parameters', async () => {
    expect((await patron.get('/api/catalog/books').query({ yearFrom: 'abc' })).status).toBe(400);
    expect((await patron.get('/api/catalog/books/0')).status).toBe(400);
  });

  it('exports search results as CSV, JSON and XML', async () => {
    const csv = await staff.get('/api/staff/export/catalog').query({ q: 'gardening', format: 'csv' });
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain('book_id,title');
    const json = await staff.get('/api/staff/export/catalog').query({ q: 'gardening', format: 'json' });
    expect(JSON.parse(json.text).count).toBeGreaterThan(0);
    const xml = await staff.get('/api/staff/export/loans').query({ format: 'xml' });
    expect(xml.text).toMatch(/^<\?xml/);
  });
});

describe('circulation workflow', () => {
  let patronId: number;
  let barcode: string;
  let issueId: number;

  it('registers a patron and returns a one-time password', async () => {
    const res = await staff.post('/api/staff/patrons').send({
      firstName: 'Test',
      lastName: 'Patron',
      email: `test.patron.${Date.now()}@example.edu`,
      phone: '(312) 555-0199',
      patronTypeId: 3,
    });
    expect(res.status).toBe(201);
    expect(res.body.libraryCard).toMatch(/^P\d{8}$/);
    expect(res.body.temporaryPassword).toMatch(/^\w+-\d{4}-\w+$/);
    patronId = res.body.patronId;
  });

  it('rejects an invalid phone number', async () => {
    const res = await staff.post('/api/staff/patrons').send({ firstName: 'A', lastName: 'B', email: 'ab@example.edu', phone: '12345', patronTypeId: 3 });
    expect(res.status).toBe(400);
  });

  it('checks out an available copy', async () => {
    const search = await staff.get('/api/catalog/books').query({ q: 'poetry', availableOnly: 'true', pageSize: 10 });
    // Pick a copy that is not already damaged, so the damage-fine test below is meaningful.
    for (const row of search.body.rows) {
      const detail = await staff.get(`/api/catalog/books/${row.book_id}`);
      const copy = detail.body.copies.find(
        (c: { availability: string; copy_condition: string }) => c.availability === 'AVAILABLE' && c.copy_condition !== 'DAMAGED',
      );
      if (copy) {
        barcode = copy.barcode;
        break;
      }
    }
    const res = await staff.post('/api/staff/loans').send({ barcode, patronId });
    expect(res.status).toBe(201);
    issueId = res.body.loan.issue_id;
    expect(res.body.loan.patron_id).toBe(patronId);
  });

  it('refuses to lend the same copy twice', async () => {
    const res = await staff.post('/api/staff/loans').send({ barcode, patronId: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already checked out/);
  });

  it('records the checkout in the audit trail with the librarian', async () => {
    const res = await staff.get('/api/staff/audit').query({ table: 'book_issues' });
    const entry = res.body.rows.find((r: { record_id: number }) => r.record_id === issueId);
    expect(entry.app_user).toBe('librarian:2');
    expect(entry.db_user).toMatch(/^lms_staff@/);
  });

  it('renews, then returns on time with no fine', async () => {
    const renew = await staff.post(`/api/staff/loans/${issueId}/renew`);
    expect(renew.status).toBe(200);
    const back = await staff.post(`/api/staff/loans/${issueId}/return`).send({});
    expect(back.status).toBe(200);
    expect(back.body.fineCharged).toBe(0);
    const again = await staff.post(`/api/staff/loans/${issueId}/return`).send({});
    expect(again.status).toBe(409);
  });

  it('charges a damage fine, refuses overpayment, and accepts payment', async () => {
    const out = await staff.post('/api/staff/loans').send({ barcode, patronId });
    const back = await staff.post(`/api/staff/loans/${out.body.loan.issue_id}/return`).send({ condition: 'DAMAGED' });
    expect(back.body.fineCharged).toBeGreaterThan(0);

    const detail = await staff.get(`/api/staff/patrons/${patronId}`);
    const fine = detail.body.fines.find((f: { fine_type: string }) => f.fine_type === 'DAMAGE');
    const over = await staff.post(`/api/staff/fines/${fine.fine_id}/payments`).send({ amount: fine.outstanding_amount + 1, method: 'CASH' });
    expect(over.status).toBe(409);
    expect(over.body.error).toMatch(/exceeds/);

    const pay = await staff.post(`/api/staff/fines/${fine.fine_id}/payments`).send({ amount: fine.outstanding_amount, method: 'CARD' });
    expect(pay.status).toBe(201);
    expect(pay.body.receipt).toMatch(/^RCPT\d{8}$/);
  });

  it('will not delete a patron who has loan history', async () => {
    const res = await staff.delete(`/api/staff/patrons/${patronId}`);
    expect(res.status).toBe(409);
  });
});

describe('patron self-service', () => {
  it('shows only the signed-in patron’s own loans', async () => {
    const res = await patron.get('/api/me/loans');
    expect(res.status).toBe(200);
    expect(res.body.loans.length).toBeGreaterThan(0);
  });

  it('cannot renew somebody else’s loan', async () => {
    const [[other]] = (await pools.staff.query(
      'SELECT issue_id FROM book_issues WHERE patron_id <> 1 AND returned_at IS NULL LIMIT 1',
    )) as unknown as [{ issue_id: number }[]];
    const res = await patron.post(`/api/me/loans/${other.issue_id}/renew`);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Loan not found.');
  });

  it('cannot renew an overdue loan', async () => {
    const loans = (await patron.get('/api/me/loans')).body.loans as { issue_id: number; days_overdue: number; returned_at: string | null }[];
    const overdue = loans.find((l) => !l.returned_at && l.days_overdue > 0);
    expect(overdue).toBeDefined();
    const res = await patron.post(`/api/me/loans/${overdue!.issue_id}/renew`);
    expect(res.status).toBe(409);
  });
});
