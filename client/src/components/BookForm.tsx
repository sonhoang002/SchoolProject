import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { errorMessage } from '../format';
import { useDebounced } from '../hooks';
import type { BookDetail, Lookups } from '../types';
import { Icon } from './Icon';
import { CategoryPicker } from './pickers';
import { Field, Modal, Spinner, useToast } from './ui';

interface ContributorRow {
  firstName: string;
  lastName: string;
  roleCode: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Add a new title (with copies) or edit an existing one. */
export function BookForm({ existing, onClose, onSaved }: { existing?: BookDetail; onClose: () => void; onSaved: (bookId: number) => void }) {
  const toast = useToast();
  const b = existing?.book;
  const [title, setTitle] = useState(b?.title ?? '');
  const [description, setDescription] = useState(b?.book_description ?? '');
  const [publisher, setPublisher] = useState(b?.publisher_name ?? '');
  const [categoryId, setCategoryId] = useState<number | null>(b?.category_id ?? null);
  const [price, setPrice] = useState(b ? String(b.list_price) : '');
  const [year, setYear] = useState(b?.publication_year ? String(b.publication_year) : '');
  const [month, setMonth] = useState(b?.publication_month ? String(b.publication_month) : '');
  const [copies, setCopies] = useState('1');
  const [shelf, setShelf] = useState('NEW-01');
  const [contributors, setContributors] = useState<ContributorRow[]>(
    existing?.authors.map((a) => ({ firstName: a.first_name ?? '', lastName: a.last_name, roleCode: a.role_code })) ?? [
      { firstName: '', lastName: '', roleCode: 'AUT' },
    ],
  );
  const [roles, setRoles] = useState<Lookups['roles']>([]);
  const [pubOptions, setPubOptions] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const pubQuery = useDebounced(publisher, 200);

  useEffect(() => {
    api<Lookups>('/staff/lookups').then((l) => setRoles(l.roles)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (pubQuery.length < 2) return setPubOptions([]);
    api<{ publishers: { publisher_name: string }[] }>('/catalog/publishers', { query: { q: pubQuery } })
      .then((r) => setPubOptions(r.publishers.map((p) => p.publisher_name)))
      .catch(() => undefined);
  }, [pubQuery]);

  const update = (i: number, patch: Partial<ContributorRow>) =>
    setContributors((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  async function save() {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'Title is required';
    if (price === '' || Number.isNaN(Number(price)) || Number(price) < 0) errs.price = 'Enter a price of 0 or more';
    if (year && (Number(year) < 1450 || Number(year) > 2100)) errs.year = 'Year must be between 1450 and 2100';
    if (month && !year) errs.year = 'Add a year when a month is chosen';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const body = {
      title,
      description: description || null,
      publisherName: publisher.trim() || null,
      categoryId,
      listPrice: Number(price),
      publicationYear: year ? Number(year) : null,
      publicationMonth: month ? Number(month) : null,
      authors: contributors.filter((c) => c.lastName.trim()).map((c) => ({ ...c, firstName: c.firstName || null })),
      ...(existing ? {} : { copies: Number(copies), shelfLocation: shelf }),
    };
    setBusy(true);
    try {
      if (existing) {
        await api(`/staff/books/${existing.book.book_id}`, { method: 'PUT', body });
        toast({ kind: 'success', title: 'Title updated' });
        onSaved(existing.book.book_id);
      } else {
        const r = await api<{ bookId: number; barcodes: string[] }>('/staff/books', { method: 'POST', body });
        toast({ kind: 'success', title: 'Title added to catalog', body: r.barcodes.length ? `Barcodes: ${r.barcodes.join(', ')}` : undefined });
        onSaved(r.bookId);
      }
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details)) {
        setErrors(Object.fromEntries(e.details.map((d) => [d.field, d.message])));
      }
      toast({ kind: 'error', title: 'Could not save', body: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title={existing ? 'Edit title' : 'Add a title'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>
            {busy && <Spinner />} {existing ? 'Save changes' : 'Add to catalog'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Title" error={errors.title} full>
          <input className={`input ${errors.title ? 'invalid' : ''}`} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </Field>

        <div className="field full" role="group" aria-labelledby="contributors-label">
          <span className="label" id="contributors-label">Contributors</span>
          {contributors.map((c, i) => (
            <div className="row" key={i} style={{ marginBottom: 6 }}>
              <input className="input" placeholder="First name" aria-label={`Contributor ${i + 1} first name`} value={c.firstName} onChange={(e) => update(i, { firstName: e.target.value })} />
              <input className="input" placeholder="Last name or organization" aria-label={`Contributor ${i + 1} last name or organization`} value={c.lastName} onChange={(e) => update(i, { lastName: e.target.value })} />
              <select className="select" style={{ maxWidth: 170 }} aria-label={`Contributor ${i + 1} role`} value={c.roleCode} onChange={(e) => update(i, { roleCode: e.target.value })}>
                {(roles.length ? roles : [{ role_code: 'AUT', role_name: 'Author' }]).map((r) => (
                  <option key={r.role_code} value={r.role_code}>
                    {r.role_name}
                  </option>
                ))}
              </select>
              <button className="icon-btn" aria-label="Remove contributor" onClick={() => setContributors((cs) => cs.filter((_, j) => j !== i))}>
                <Icon name="x" />
              </button>
            </div>
          ))}
          <div>
            <button className="btn sm ghost" onClick={() => setContributors((cs) => [...cs, { firstName: '', lastName: '', roleCode: 'AUT' }])}>
              <Icon name="plus" /> Add contributor
            </button>
          </div>
        </div>

        <Field label="Publisher" hint="Pick an existing publisher or type a new one">
          <input className="input" list="publisher-options" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
          <datalist id="publisher-options">
            {pubOptions.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </Field>
        <Field label="List price (USD)" error={errors.price ?? errors.listPrice}>
          <input className={`input ${errors.price ? 'invalid' : ''}`} type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <Field label="Publication year" error={errors.year}>
          <input className={`input ${errors.year ? 'invalid' : ''}`} type="number" min="1450" max="2100" value={year} onChange={(e) => setYear(e.target.value)} />
        </Field>
        <Field label="Publication month">
          <select className="select" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">—</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Subject" full>
          <CategoryPicker value={categoryId} onChange={setCategoryId} />
        </Field>
        <Field label="Description" full>
          <textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {!existing && (
          <>
            <Field label="Copies to add" hint="Barcodes are assigned automatically">
              <input className="input" type="number" min="0" max="20" value={copies} onChange={(e) => setCopies(e.target.value)} />
            </Field>
            <Field label="Shelf location">
              <input className="input" value={shelf} onChange={(e) => setShelf(e.target.value.toUpperCase())} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
