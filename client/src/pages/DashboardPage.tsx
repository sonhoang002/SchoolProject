import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { Icon } from '../components/Icon';
import { Empty, ErrorNotice, Loading } from '../components/ui';
import { dateTime, money, num } from '../format';
import { useLoader } from '../hooks';
import type { OpenLoan } from '../types';

interface Dashboard {
  totals: {
    titles: number;
    active_copies: number;
    authors: number;
    active_patrons: number;
    open_loans: number;
    overdue_loans: number;
    outstanding_fines: number;
    collected_30d: number;
  };
  dueToday: OpenLoan[];
  recent: { audit_id: number; table_name: string; action: string; details: string; app_user: string; changed_at: string }[];
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useLoader(() => api<Dashboard>('/staff/dashboard'), []);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNotice message={error ?? 'Failed to load'} onRetry={reload} />;
  const t = data.totals;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>
            {greeting()}, {user?.name.split(' ')[0]}
          </h1>
          <p>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
        </div>
        <span className="spacer" />
        <Link className="btn primary" to="/desk">
          <Icon name="barcode" /> Open service desk
        </Link>
      </div>

      <div className="stats">
        <div className="card stat">
          <span className="stat-label">Collection</span>
          <span className="stat-value">{num(t.titles)}</span>
          <span className="stat-note">
            titles · {num(t.active_copies)} copies on shelf · {num(t.authors)} contributors
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">On loan</span>
          <span className="stat-value">{num(t.open_loans)}</span>
          <span className="stat-note">{num(t.active_patrons)} active patrons</span>
        </div>
        <Link to="/loans?status=overdue" className="card stat">
          <span className="stat-label">Overdue</span>
          <span className="stat-value" style={{ color: t.overdue_loans ? 'var(--danger)' : undefined }}>
            {num(t.overdue_loans)}
          </span>
          <span className="stat-note">{t.open_loans ? Math.round((t.overdue_loans / t.open_loans) * 100) : 0}% of open loans&nbsp;→</span>
        </Link>
        <Link to="/fines" className="card stat">
          <span className="stat-label">Unpaid fines</span>
          <span className="stat-value" style={{ color: Number(t.outstanding_fines) > 0 ? 'var(--danger)' : undefined }}>{money(t.outstanding_fines)}</span>
          <span className="stat-note">{money(t.collected_30d)} collected in the last 30 days&nbsp;→</span>
        </Link>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h2>Due back today</h2>
            <span className="spacer" />
            <Link to="/loans?status=due_soon" className="small">
              Due this week →
            </Link>
          </div>
          {data.dueToday.length === 0 ? (
            <Empty icon="check" title="Nothing due today" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {data.dueToday.map((l) => (
                    <tr key={l.issue_id}>
                      <td className="title-cell">{l.title}</td>
                      <td>
                        <Link to={`/patrons/${l.patron_id}`}>{l.patron_name}</Link>
                      </td>
                      <td className="mono">{l.barcode}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <h2>Recent activity</h2>
            <span className="spacer" />
            <Link to="/audit" className="small">
              Full audit trail →
            </Link>
          </div>
          {data.recent.length === 0 ? (
            <Empty icon="history" title="No activity recorded yet">
              Check-outs, returns, payments and edits will appear here.
            </Empty>
          ) : (
            <div className="card-body" style={{ paddingTop: 4, paddingBottom: 4 }}>
              {data.recent.map((r) => (
                <div className="log-item" key={r.audit_id}>
                  <span className={`pill ${r.action === 'DELETE' ? 'red' : ''}`}>{r.table_name.replace('_', ' ')}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>{r.details}</span>
                  <span className="small muted nowrap">{dateTime(r.changed_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
