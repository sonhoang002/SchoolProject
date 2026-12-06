import { useState } from 'react';
import { api } from '../api';
import { Empty, ErrorNotice, Loading, Pager } from '../components/ui';
import { dateTime } from '../format';
import { useLoader } from '../hooks';
import type { Paged } from '../types';

interface AuditRow {
  audit_id: number;
  table_name: string;
  record_id: number;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  details: string | null;
  app_user: string | null;
  actor: string | null;
  db_user: string;
  changed_at: string;
}

const TABLES = ['books', 'book_copies', 'patrons', 'book_issues', 'fines', 'payments'];

export function AuditPage() {
  const [table, setTable] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useLoader(
    () => api<Paged<AuditRow>>('/staff/audit', { query: { table, action, page } }),
    [table, action, page],
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Audit trail</h1>
          <p>
            Written by database triggers, so every change is recorded no matter which program made it. Application
            accounts can read this log but cannot change it.
          </p>
        </div>
      </div>
      <div className="card">
        <div className="toolbar">
          <select className="select" style={{ width: 180 }} value={table} onChange={(e) => { setTable(e.target.value); setPage(1); }} aria-label="Table">
            <option value="">All records</option>
            {TABLES.map((t) => (
              <option key={t} value={t}>
                {t.replace('_', ' ')}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 160 }} value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label="Action">
            <option value="">All actions</option>
            <option value="INSERT">Created</option>
            <option value="UPDATE">Changed</option>
            <option value="DELETE">Deleted</option>
          </select>
          <span className="spacer" />
          <button className="btn" onClick={reload}>
            Refresh
          </button>
        </div>
        {error && <ErrorNotice message={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {data && data.rows.length === 0 && (
          <Empty icon="shield" title="Nothing recorded yet">
            Check a book out or edit a record and it will appear here.
          </Empty>
        )}
        {data && data.rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Record</th>
                  <th>Action</th>
                  <th>Details</th>
                  <th>By</th>
                  <th>DB account</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.audit_id}>
                    <td className="nowrap">{dateTime(r.changed_at)}</td>
                    <td className="nowrap">
                      {r.table_name.replace('_', ' ')} <span className="mono muted">#{r.record_id}</span>
                    </td>
                    <td>
                      <span className={`pill ${r.action === 'DELETE' ? 'red' : ''}`}>{r.action.toLowerCase()}</span>
                    </td>
                    <td>{r.details}</td>
                    <td className="nowrap">{r.actor ?? <span className="muted">—</span>}</td>
                    <td className="mono muted">{r.db_user.split('@')[0]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </div>
    </>
  );
}
