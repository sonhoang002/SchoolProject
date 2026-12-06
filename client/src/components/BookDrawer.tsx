import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { date, errorMessage, money, pubDate } from '../format';
import { useDismiss, useLoader } from '../hooks';
import type { BookDetail, CopyStatus } from '../types';
import { BookForm } from './BookForm';
import { Icon } from './Icon';
import { AvailabilityPill, ConfirmDialog, Drawer, ErrorNotice, Field, Loading, Modal, Spinner, useToast } from './ui';

function CopyMenu({ copy, onAction }: { copy: CopyStatus; onAction: (action: string) => void }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  const items: [string, string][] = [];
  if (copy.inventory_status !== 'ACTIVE' && copy.inventory_status !== 'LOST') items.push(['ACTIVE', 'Return to shelf']);
  if (copy.inventory_status === 'LOST') items.push(['ACTIVE', 'Found — return to shelf']);
  if (copy.availability === 'AVAILABLE') {
    items.push(['MAINTENANCE', 'Send for repair']);
    items.push(['WITHDRAWN', 'Withdraw from collection']);
  }
  items.push(['DELETE', 'Delete copy record']);
  return (
    <div className="dropdown" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label="Copy actions">
        <Icon name="chevronDown" />
      </button>
      {open && (
        <div className="menu">
          {items.map(([action, label]) => (
            <button
              key={label}
              className="menu-item"
              style={action === 'DELETE' ? { color: 'var(--danger)' } : undefined}
              onClick={() => {
                close();
                onAction(action);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function BookDrawer({ bookId, onClose, onChanged }: { bookId: number; onClose: () => void; onChanged?: () => void }) {
  const { user } = useAuth();
  const staff = user?.role === 'librarian';
  const toast = useToast();
  const navigate = useNavigate();
  const [currentId, setCurrentId] = useState(bookId);
  const { data, error, loading, reload } = useLoader(() => api<BookDetail>(`/catalog/books/${currentId}`), [currentId]);
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addingCopies, setAddingCopies] = useState(false);
  const [confirm, setConfirm] = useState<null | { title: string; message: string; run: () => Promise<void> }>(null);

  const changed = () => {
    reload();
    onChanged?.();
  };

  async function copyAction(copy: CopyStatus, action: string) {
    if (action === 'DELETE') {
      setConfirm({
        title: 'Delete copy record?',
        message: `Copy ${copy.barcode} will be removed. Copies that have ever been borrowed cannot be deleted. Withdraw them instead so the loan history is kept.`,
        run: async () => {
          try {
            await api(`/staff/copies/${copy.copy_id}`, { method: 'DELETE' });
            toast({ kind: 'success', title: 'Copy deleted' });
            changed();
          } catch (e) {
            toast({ kind: 'error', title: 'Not deleted', body: errorMessage(e) });
          }
        },
      });
      return;
    }
    try {
      await api(`/staff/copies/${copy.copy_id}`, { method: 'PATCH', body: { inventoryStatus: action } });
      toast({ kind: 'success', title: 'Copy updated' });
      changed();
    } catch (e) {
      toast({ kind: 'error', title: 'Not updated', body: errorMessage(e) });
    }
  }

  const head = data ? (
    <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
      <div style={{ minWidth: 0 }}>
        {data.book.category_path && (
          <div className="breadcrumb">
            {data.book.category_path.split(' > ').map((p) => (
              <span key={p}>{p}</span>
            ))}
          </div>
        )}
        <h2 style={{ fontSize: 28, lineHeight: 1.2, letterSpacing: '-0.02em', margin: '4px 0 6px' }}>{data.book.title}</h2>
        <div className="muted">
          {data.authors.length === 0
            ? 'Unknown author'
            : data.authors.map((a, i) => (
                <span key={`${a.author_id}-${a.role_code}`}>
                  {i > 0 && ', '}
                  {[a.first_name, a.last_name].filter(Boolean).join(' ')}
                  {a.role_code !== 'AUT' && <span className="small"> ({a.role_name.toLowerCase()})</span>}
                </span>
              ))}
        </div>
        {staff && (
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn sm" onClick={() => setEditing(true)}>
              <Icon name="edit" /> Edit
            </button>
            <button className="btn sm" onClick={() => setAddingCopies(true)}>
              <Icon name="plus" /> Add copies
            </button>
            <button
              className="btn sm danger"
              onClick={() =>
                setConfirm({
                  title: 'Delete this title?',
                  message: 'The title, its contributors list and any never-borrowed copies will be removed. Titles with circulation history cannot be deleted.',
                  run: async () => {
                    try {
                      await api(`/staff/books/${data.book.book_id}`, { method: 'DELETE' });
                      toast({ kind: 'success', title: 'Title deleted' });
                      onChanged?.();
                      onClose();
                    } catch (e) {
                      toast({ kind: 'error', title: 'Not deleted', body: errorMessage(e) });
                    }
                  },
                })
              }
            >
              <Icon name="trash" /> Delete
            </button>
          </div>
        )}
      </div>
    </div>
  ) : (
    <div className="skeleton" style={{ width: 240, height: 24 }} />
  );

  const available = data?.copies.filter((c) => c.availability === 'AVAILABLE').length ?? 0;

  return (
    <Drawer onClose={onClose} head={head}>
      {loading && !data && <Loading />}
      {error && <ErrorNotice message={error} onRetry={reload} />}
      {data && (
        <div className="stack" style={{ gap: 22 }}>
          {data.book.book_description && (
            <div>
              <p style={{ margin: 0, whiteSpace: 'pre-line' }}>
                {expanded || data.book.book_description.length <= 420 ? data.book.book_description : `${data.book.book_description.slice(0, 400)}…`}
              </p>
              {data.book.book_description.length > 420 && (
                <button className="btn sm ghost" style={{ paddingLeft: 0 }} onClick={() => setExpanded((x) => !x)}>
                  {expanded ? 'Show less' : 'Read more'}
                </button>
              )}
            </div>
          )}

          <dl className="kv">
            <dt>Publisher</dt>
            <dd>{data.book.publisher_name ?? '—'}</dd>
            <dt>Published</dt>
            <dd>{pubDate(data.book.publication_year, data.book.publication_month)}</dd>
            <dt>List price</dt>
            <dd>{money(data.book.list_price)}</dd>
            <dt>Record #</dt>
            <dd className="mono">{data.book.book_id}</dd>
          </dl>

          <div>
            <div className="row" style={{ marginBottom: 8 }}>
              <h3>Copies</h3>
              <span className={`pill ${available ? 'green' : 'amber'}`}>
                {available} of {data.copies.filter((c) => c.availability === 'AVAILABLE' || c.availability === 'ON_LOAN').length} available
              </span>
            </div>
            {data.copies.length === 0 ? (
              <div className="muted small">The library holds no physical copies of this title.</div>
            ) : (
              <div className="card table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Barcode</th>
                      <th>Shelf</th>
                      <th>Condition</th>
                      <th>Status</th>
                      {staff && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {data.copies.map((c) => (
                      <tr key={c.copy_id}>
                        <td className="mono">{c.barcode}</td>
                        <td className="mono">{c.shelf_location}</td>
                        <td className="small">{c.copy_condition.toLowerCase()}</td>
                        <td>
                          <AvailabilityPill status={c.availability} due={c.due_date} />
                        </td>
                        {staff && (
                          <td>
                            <div className="actions">
                              {c.availability === 'AVAILABLE' && (
                                <button className="btn sm" onClick={() => navigate(`/desk?barcode=${c.barcode}`)}>
                                  Check out
                                </button>
                              )}
                              <CopyMenu copy={c} onAction={(a) => copyAction(c, a)} />
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!staff && available === 0 && data.copies.length > 0 && (
              <div className="notice info" style={{ marginTop: 10 }}>
                <Icon name="info" size={18} /> All copies are out. The earliest due date is{' '}
                {date(data.copies.map((c) => c.due_date).filter(Boolean).sort()[0] ?? null)}.
              </div>
            )}
          </div>

          {data.related.length > 0 && (
            <div>
              <h3 style={{ marginBottom: 8 }}>More in this subject</h3>
              <div className="stack" style={{ gap: 6 }}>
                {data.related.map((r) => (
                  <button key={r.book_id} className="menu-item" onClick={() => setCurrentId(r.book_id)}>
                    <span>
                      <b>{r.title}</b>
                      <div className="small muted">{r.publication_year ?? 'Undated'}</div>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {editing && data && (
        <BookForm
          existing={data}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            changed();
          }}
        />
      )}
      {addingCopies && data && (
        <AddCopies
          bookId={data.book.book_id}
          onClose={() => setAddingCopies(false)}
          onDone={() => {
            setAddingCopies(false);
            changed();
          }}
        />
      )}
      {confirm && <ConfirmDialog danger title={confirm.title} message={confirm.message} confirmLabel="Delete" onConfirm={confirm.run} onClose={() => setConfirm(null)} />}
    </Drawer>
  );
}

function AddCopies({ bookId, onClose, onDone }: { bookId: number; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [count, setCount] = useState('1');
  const [shelf, setShelf] = useState('NEW-01');
  const [condition, setCondition] = useState('NEW');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Add copies"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await api<{ barcodes: string[] }>(`/staff/books/${bookId}/copies`, {
                  method: 'POST',
                  body: { count: Number(count), shelfLocation: shelf, condition },
                });
                toast({ kind: 'success', title: `${r.barcodes.length} copy record(s) created`, body: r.barcodes.join(', ') });
                onDone();
              } catch (e) {
                toast({ kind: 'error', title: 'Could not add copies', body: errorMessage(e) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner />} Add
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="How many">
          <input className="input" type="number" min="1" max="20" value={count} onChange={(e) => setCount(e.target.value)} />
        </Field>
        <Field label="Condition">
          <select className="select" value={condition} onChange={(e) => setCondition(e.target.value)}>
            {['NEW', 'GOOD', 'WORN'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Shelf location" full>
          <input className="input" value={shelf} onChange={(e) => setShelf(e.target.value.toUpperCase())} />
        </Field>
      </div>
    </Modal>
  );
}
