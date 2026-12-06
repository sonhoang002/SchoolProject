import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { DuePill, Empty, ErrorNotice, ExportMenu, FineStatusPill, Loading, Tabs, useToast } from '../components/ui';
import { date, daysUntil, errorMessage, initials, money } from '../format';
import { useLoader } from '../hooks';

interface Profile {
  patron_id: number;
  library_card: string;
  first_name: string;
  last_name: string;
  email: string;
  type_name: string;
  department_name: string | null;
  joined_on: string;
  open_loans: number;
  overdue_loans: number;
  outstanding_balance: number;
  loan_period_days: number;
  max_active_loans: number;
  max_renewals: number;
  daily_fine_rate: number;
}
interface MyLoan {
  issue_id: number;
  book_id: number;
  title: string;
  barcode: string;
  issued_at: string;
  due_date: string;
  returned_at: string | null;
  renewal_count: number;
  max_renewals: number;
  days_overdue: number;
}
interface MyFine {
  fine_id: number;
  fine_type: string;
  amount: number;
  paid_amount: number;
  waived_amount: number;
  outstanding_amount: number;
  fine_status: string;
  assessed_at: string;
  title: string;
}

export function MyAccountPage() {
  const toast = useToast();
  const { data, error, loading, reload } = useLoader(async () => {
    const [p, l, f] = await Promise.all([
      api<{ profile: Profile }>('/me/profile'),
      api<{ loans: MyLoan[] }>('/me/loans'),
      api<{ fines: MyFine[] }>('/me/fines'),
    ]);
    return { profile: p.profile, loans: l.loans, fines: f.fines };
  }, []);
  const [tab, setTab] = useState<'current' | 'history' | 'fines'>('current');

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNotice message={error ?? 'Failed to load'} onRetry={reload} />;
  const { profile: p, loans, fines } = data;
  const current = loans.filter((l) => !l.returned_at);
  const past = loans.filter((l) => l.returned_at);

  async function renew(l: MyLoan) {
    try {
      const r = await api<{ dueDate: string }>(`/me/loans/${l.issue_id}/renew`, { method: 'POST' });
      toast({ kind: 'success', title: 'Renewed', body: `${l.title}: now due ${date(r.dueDate)}` });
      reload();
    } catch (e) {
      toast({ kind: 'error', title: 'Cannot renew', body: errorMessage(e) });
    }
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="card card-pad">
        <div className="profile-card">
          <div className="avatar lg">{initials(`${p.first_name} ${p.last_name}`)}</div>
          <div style={{ flex: 1 }}>
            <h1>Hello, {p.first_name}</h1>
            <div className="muted">
              {p.type_name}
              {p.department_name && ` · ${p.department_name}`} · card <span className="mono">{p.library_card}</span> · member since {date(p.joined_on)}
            </div>
          </div>
          <Link className="btn primary" to="/catalog">
            <Icon name="search" /> Find a book
          </Link>
        </div>
        <div className="divider" />
        <div className="rules">
          <div className="rule">
            <b>{p.loan_period_days} days</b>
            <span>loan period</span>
          </div>
          <div className="rule">
            <b>
              {p.open_loans} / {p.max_active_loans}
            </b>
            <span>items borrowed</span>
          </div>
          <div className="rule">
            <b>{p.max_renewals}×</b>
            <span>renewals per item</span>
          </div>
          <div className="rule">
            <b>{money(p.daily_fine_rate)}</b>
            <span>per day when late</span>
          </div>
        </div>
      </div>

      {(p.overdue_loans > 0 || Number(p.outstanding_balance) > 0) && (
        <div className="notice warn">
          <Icon name="alert" size={18} />
          <div>
            {p.overdue_loans > 0 && (
              <div>
                You have <b>{p.overdue_loans} overdue item{p.overdue_loans > 1 ? 's' : ''}</b>. Please return {p.overdue_loans > 1 ? 'them' : 'it'} to keep borrowing.
              </div>
            )}
            {Number(p.outstanding_balance) > 0 && (
              <div>
                You owe <b>{money(p.outstanding_balance)}</b> in fines. Pay at the service desk; borrowing stops above $10.00.
              </div>
            )}
          </div>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ padding: '0 16px' }}>
          <div style={{ flex: 1 }}>
            <Tabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'current', label: 'Checked out', count: current.length },
                { value: 'history', label: 'Reading history', count: past.length },
                { value: 'fines', label: 'Fines', count: fines.length },
              ]}
            />
          </div>
          <ExportMenu path="/me/export" query={{ what: tab === 'fines' ? 'fines' : 'loans' }} label="Download" />
        </div>

        {tab === 'current' &&
          (current.length === 0 ? (
            <Empty title="Nothing checked out">
              <Link to="/catalog">Browse the catalog</Link> to find your next read.
            </Empty>
          ) : (
            <div className="card-body stack">
              {current.map((l) => {
                const left = daysUntil(l.due_date);
                const total = Math.max(1, daysUntil(l.due_date) - daysUntil(l.issued_at));
                const pct = Math.min(100, Math.max(0, ((total - left) / total) * 100));
                return (
                  <div key={l.issue_id} className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
                    <div style={{ flex: 1 }}>
                      <b style={{ fontSize: 16 }}>{l.title}</b>
                      <div className="small muted">
                        Borrowed {date(l.issued_at)} · due {date(l.due_date)} · renewed {l.renewal_count} of {l.max_renewals}
                      </div>
                      <div className="due-bar">
                        <div style={{ width: `${pct}%`, background: left < 0 ? 'var(--danger)' : 'var(--ink)' }} />
                      </div>
                    </div>
                    <DuePill due={l.due_date} />
                    <button className="btn sm" onClick={() => renew(l)} disabled={l.days_overdue > 0 || l.renewal_count >= l.max_renewals}>
                      Renew
                    </button>
                  </div>
                );
              })}
            </div>
          ))}

        {tab === 'history' &&
          (past.length === 0 ? (
            <Empty icon="history" title="No reading history yet" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Borrowed</th>
                  <th>Returned</th>
                </tr>
              </thead>
              <tbody>
                {past.map((l) => (
                  <tr key={l.issue_id}>
                    <td className="title-cell">{l.title}</td>
                    <td>{date(l.issued_at)}</td>
                    <td>
                      {date(l.returned_at)} {l.returned_at && l.returned_at.slice(0, 10) > l.due_date && <span className="pill amber">late</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}

        {tab === 'fines' &&
          (fines.length === 0 ? (
            <Empty icon="check" title="No fines. Thank you for returning on time!" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Reason</th>
                  <th>Date</th>
                  <th className="right">Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {fines.map((f) => (
                  <tr key={f.fine_id}>
                    <td className="title-cell">{f.title}</td>
                    <td>{f.fine_type === 'OVERDUE' ? 'Returned late' : f.fine_type === 'DAMAGE' ? 'Damaged item' : 'Lost item'}</td>
                    <td>{date(f.assessed_at)}</td>
                    <td className="right">{money(f.amount)}</td>
                    <td>
                      <FineStatusPill status={f.fine_status} outstanding={f.outstanding_amount} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
      </div>
    </div>
  );
}
