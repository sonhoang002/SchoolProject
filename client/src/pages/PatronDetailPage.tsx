import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { PayFineDialog, WaiveFineDialog } from '../components/fineDialogs';
import { Icon } from '../components/Icon';
import { PatronForm, TemporaryPasswordDialog } from '../components/PatronForm';
import { ConfirmDialog, DuePill, Empty, ErrorNotice, FineStatusPill, Loading, Tabs, useToast } from '../components/ui';
import { date, errorMessage, initials, money, phone } from '../format';
import { useLoader } from '../hooks';
import type { FineRow, OpenLoan, PatronSummary } from '../types';

interface Detail {
  patron: PatronSummary;
  loans: (OpenLoan & { days_overdue: number })[];
  fines: FineRow[];
}

export function PatronDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, loading, reload } = useLoader(() => api<Detail>(`/staff/patrons/${id}`), [id]);
  const [tab, setTab] = useState<'current' | 'history' | 'fines'>('current');
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState<FineRow | null>(null);
  const [waiving, setWaiving] = useState<FineRow | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNotice message={error ?? 'Not found'} onRetry={reload} />;
  const p = data.patron;
  const current = data.loans.filter((l) => !l.returned_at);
  const history = data.loans.filter((l) => l.returned_at);
  const name = `${p.first_name} ${p.last_name}`;

  async function renew(l: OpenLoan) {
    try {
      const r = await api<{ dueDate: string }>(`/staff/loans/${l.issue_id}/renew`, { method: 'POST' });
      toast({ kind: 'success', title: 'Renewed', body: `Now due ${date(r.dueDate)}` });
      reload();
    } catch (e) {
      toast({ kind: 'error', title: 'Cannot renew', body: errorMessage(e) });
    }
  }
  async function giveBack(l: OpenLoan) {
    try {
      const r = await api<{ fineCharged: number }>(`/staff/loans/${l.issue_id}/return`, { method: 'POST', body: {} });
      toast({ kind: 'success', title: 'Returned', body: r.fineCharged ? `${money(r.fineCharged)} fine charged` : 'No fine due' });
      reload();
    } catch (e) {
      toast({ kind: 'error', title: 'Return failed', body: errorMessage(e) });
    }
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <Link to="/patrons" className="small">
          ← All patrons
        </Link>
      </div>
      <div className="card card-pad">
        <div className="profile-card">
          <div className="avatar lg" style={{ opacity: p.is_active ? 1 : 0.45 }}>{initials(name)}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="row wrap">
              <h1>{name}</h1>
              <span className="pill teal">{p.type_name}</span>
              {!p.is_active && <span className="pill red">Inactive</span>}
            </div>
            <div className="muted" style={{ marginTop: 4 }}>
              <span className="mono">{p.library_card}</span> · {p.email} · {phone(p.phone_number)} · {p.department_name ?? 'No department'} · since {date(p.joined_on)}
            </div>
          </div>
          <div className="row wrap">
            <Link className="btn" to="/desk">
              <Icon name="barcode" /> Check out
            </Link>
            <button className="btn" onClick={() => setEditing(true)}>
              <Icon name="edit" /> Edit
            </button>
            <button
              className="btn"
              onClick={async () => {
                try {
                  const r = await api<{ temporaryPassword: string }>(`/staff/patrons/${p.patron_id}/reset-password`, { method: 'POST' });
                  setPassword(r.temporaryPassword);
                } catch (e) {
                  toast({ kind: 'error', title: 'Reset failed', body: errorMessage(e) });
                }
              }}
            >
              <Icon name="key" /> Reset password
            </button>
            <button className="btn danger" onClick={() => setConfirmDelete(true)} aria-label="Delete patron">
              <Icon name="trash" />
            </button>
          </div>
        </div>
      </div>

      <div className="stats">
        <div className="card stat">
          <span className="stat-label">Items out</span>
          <span className="stat-value">{p.open_loans}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Overdue</span>
          <span className="stat-value" style={{ color: p.overdue_loans ? 'var(--danger)' : undefined }}>{p.overdue_loans}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Balance owed</span>
          <span className="stat-value" style={{ color: Number(p.outstanding_balance) > 0 ? 'var(--danger)' : undefined }}>{money(p.outstanding_balance)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Lifetime loans</span>
          <span className="stat-value">{data.loans.length >= 100 ? '100+' : data.loans.length}</span>
        </div>
      </div>

      <div className="card">
        <div style={{ padding: '0 16px' }}>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'current', label: 'On loan', count: current.length },
              { value: 'history', label: 'History', count: history.length },
              { value: 'fines', label: 'Fines', count: data.fines.length },
            ]}
          />
        </div>
        {tab === 'current' &&
          (current.length === 0 ? (
            <Empty icon="book" title="Nothing checked out" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Barcode</th>
                  <th>Checked out</th>
                  <th>Due</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {current.map((l) => (
                  <tr key={l.issue_id}>
                    <td className="title-cell">{l.title}</td>
                    <td className="mono">{l.barcode}</td>
                    <td>{date(l.issued_at)}</td>
                    <td>
                      {date(l.due_date)} <DuePill due={l.due_date} />
                    </td>
                    <td>
                      <div className="actions">
                        <button className="btn sm" onClick={() => renew(l)} disabled={l.days_overdue > 0}>
                          Renew
                        </button>
                        <button className="btn sm" onClick={() => giveBack(l)}>
                          Return
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {tab === 'history' &&
          (history.length === 0 ? (
            <Empty icon="history" title="No past loans" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Checked out</th>
                  <th>Due</th>
                  <th>Returned</th>
                </tr>
              </thead>
              <tbody>
                {history.map((l) => (
                  <tr key={l.issue_id}>
                    <td className="title-cell">{l.title}</td>
                    <td>{date(l.issued_at)}</td>
                    <td>{date(l.due_date)}</td>
                    <td>
                      {date(l.returned_at)}
                      {l.returned_at && l.returned_at.slice(0, 10) > l.due_date && <span className="pill amber" style={{ marginLeft: 6 }}>late</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {tab === 'fines' &&
          (data.fines.length === 0 ? (
            <Empty icon="money" title="No fines, ever" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Assessed</th>
                  <th className="right">Amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.fines.map((f) => (
                  <tr key={f.fine_id}>
                    <td className="title-cell">{f.title}</td>
                    <td>{f.fine_type.toLowerCase()}</td>
                    <td>{date(f.assessed_at)}</td>
                    <td className="right">{money(f.amount)}</td>
                    <td>
                      <FineStatusPill status={f.fine_status} outstanding={f.outstanding_amount} />
                    </td>
                    <td>
                      {f.fine_status === 'OPEN' && (
                        <div className="actions">
                          <button className="btn sm primary" onClick={() => setPaying({ ...f, patron_name: name })}>
                            Pay
                          </button>
                          <button className="btn sm" onClick={() => setWaiving(f)}>
                            Waive
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
      </div>

      {editing && <PatronForm existing={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      {paying && <PayFineDialog fine={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); reload(); }} />}
      {waiving && <WaiveFineDialog fine={waiving} onClose={() => setWaiving(null)} onDone={() => { setWaiving(null); reload(); }} />}
      {password && <TemporaryPasswordDialog password={password} onClose={() => setPassword(null)} />}
      {confirmDelete && (
        <ConfirmDialog
          danger
          title={`Delete ${name}?`}
          confirmLabel="Delete patron"
          message="Only patrons who have never borrowed anything can be deleted. Anyone with loan history must be deactivated instead, so the circulation records stay intact."
          onConfirm={async () => {
            try {
              await api(`/staff/patrons/${p.patron_id}`, { method: 'DELETE' });
              toast({ kind: 'success', title: 'Patron deleted' });
              navigate('/patrons');
            } catch (e) {
              toast({ kind: 'error', title: 'Not deleted', body: errorMessage(e) });
            }
          }}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}
