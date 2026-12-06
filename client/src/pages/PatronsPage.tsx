import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { PatronForm, TemporaryPasswordDialog } from '../components/PatronForm';
import { Empty, ErrorNotice, ExportMenu, Loading, Pager } from '../components/ui';
import { date, initials, money } from '../format';
import { useDebounced, useLoader } from '../hooks';
import type { Lookups, Paged, PatronSummary } from '../types';

export function PatronsPage() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const q = useDebounced(text, 300);
  const [status, setStatus] = useState('all');
  const [typeId, setTypeId] = useState('');
  const [sort, setSort] = useState('name');
  const [page, setPage] = useState(1);
  const lookups = useLoader(() => api<Lookups>('/staff/lookups'), []);
  const { data, error, loading, reload } = useLoader(
    () => api<Paged<PatronSummary>>('/staff/patrons', { query: { q, status, typeId, sort, page, pageSize: 25 } }),
    [q, status, typeId, sort, page],
  );
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<{ card?: string; password: string } | null>(null);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Patrons</h1>
          <p>Library card holders, what they have out, and what they owe.</p>
        </div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setAdding(true)}>
          <Icon name="plus" /> Register patron
        </button>
      </div>
      <div className="card">
        <div className="toolbar">
          <div className="search-input">
            <input className="input" placeholder="Search name, card, e-mail or phone" value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} />
            <Icon name="search" />
          </div>
          <select className="select" style={{ width: 170 }} value={typeId} onChange={(e) => { setTypeId(e.target.value); setPage(1); }} aria-label="Patron type">
            <option value="">All types</option>
            {lookups.data?.patronTypes.map((t) => (
              <option key={t.patron_type_id} value={t.patron_type_id}>
                {t.type_name}
              </option>
            ))}
          </select>
          <select className="select" style={{ width: 160 }} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
            <option value="all">Any status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="overdue">Has overdue items</option>
            <option value="owing">Owes fines</option>
          </select>
          <select className="select" style={{ width: 160 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="name">Sort: name</option>
            <option value="balance">Sort: balance owed</option>
            <option value="loans">Sort: items out</option>
            <option value="joined">Sort: newest</option>
          </select>
          <ExportMenu path="/staff/export/patrons" query={{ q, status, typeId, sort }} />
        </div>
        {error && <ErrorNotice message={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {data && data.rows.length === 0 && <Empty icon="users" title="No patrons match" />}
        {data && data.rows.length > 0 && (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Patron</th>
                  <th>Card</th>
                  <th>Type</th>
                  <th>Department</th>
                  <th>Member since</th>
                  <th className="right">On loan</th>
                  <th className="right">Owes</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((p) => (
                  <tr key={p.patron_id} className="clickable" onClick={() => navigate(`/patrons/${p.patron_id}`)}>
                    <td>
                      <div className="row">
                        <div className={`avatar ${p.is_active ? '' : 'off'}`} style={{ width: 32, height: 32, fontSize: 12 }}>
                          {initials(`${p.first_name} ${p.last_name}`)}
                        </div>
                        <div>
                          <Link to={`/patrons/${p.patron_id}`} className="row-link" onClick={(e) => e.stopPropagation()}>
                            {p.first_name} {p.last_name}
                          </Link>{' '}
                          {!p.is_active && <span className="pill">Inactive</span>}
                          <div className="small muted">{p.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="mono">{p.library_card}</td>
                    <td>{p.type_name}</td>
                    <td className="muted">{p.department_name ?? '—'}</td>
                    <td className="nowrap">{date(p.joined_on)}</td>
                    <td className="right">
                      {p.open_loans}
                      {p.overdue_loans > 0 && <span className="pill red" style={{ marginLeft: 6 }}>{p.overdue_loans} late</span>}
                    </td>
                    <td className="right">{Number(p.outstanding_balance) > 0 ? <b style={{ color: 'var(--danger)' }}>{money(p.outstanding_balance)}</b> : <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </div>
      {adding && (
        <PatronForm
          onClose={() => setAdding(false)}
          onSaved={(r) => {
            setAdding(false);
            reload();
            if (r.temporaryPassword) setCreated({ card: r.libraryCard, password: r.temporaryPassword });
          }}
        />
      )}
      {created && <TemporaryPasswordDialog card={created.card} password={created.password} onClose={() => setCreated(null)} />}
    </>
  );
}
