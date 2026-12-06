import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { ConfirmDialog, DuePill, Empty, ErrorNotice, ExportMenu, Loading, Pager, Tabs, useToast } from '../components/ui';
import { date, dateTime, errorMessage, money } from '../format';
import { useDebounced, useLoader } from '../hooks';
import type { OpenLoan, Paged } from '../types';

type Status = 'open' | 'overdue' | 'due_soon' | 'returned';

export function LoansPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') as Status) || 'open';
  const [page, setPage] = useState(1);
  const [text, setText] = useState('');
  const q = useDebounced(text, 300);
  const { data, error, loading, reload } = useLoader(
    () => api<Paged<OpenLoan>>('/staff/loans', { query: { status, q, page, pageSize: 25 } }),
    [status, q, page],
  );
  const [lost, setLost] = useState<OpenLoan | null>(null);

  async function act(loan: OpenLoan, action: 'renew' | 'return') {
    try {
      if (action === 'renew') {
        const r = await api<{ dueDate: string }>(`/staff/loans/${loan.issue_id}/renew`, { method: 'POST' });
        toast({ kind: 'success', title: 'Renewed', body: `${loan.title}: now due ${date(r.dueDate)}` });
      } else {
        const r = await api<{ fineCharged: number }>(`/staff/loans/${loan.issue_id}/return`, { method: 'POST', body: {} });
        toast({ kind: 'success', title: 'Returned', body: r.fineCharged ? `${money(r.fineCharged)} overdue fine charged` : 'No fine due' });
      }
      reload();
    } catch (e) {
      toast({ kind: 'error', title: action === 'renew' ? 'Cannot renew' : 'Return failed', body: errorMessage(e) });
    }
  }

  const returned = status === 'returned';
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Loans</h1>
          <p>Every checkout, renewal and return. Overdue fines are calculated by the database.</p>
        </div>
      </div>
      <Tabs<Status>
        value={status}
        onChange={(s) => {
          setParams({ status: s });
          setPage(1);
        }}
        tabs={[
          { value: 'open', label: 'On loan' },
          { value: 'overdue', label: 'Overdue' },
          { value: 'due_soon', label: 'Due within 7 days' },
          { value: 'returned', label: 'Returned' },
        ]}
      />
      <div className="card">
        <div className="toolbar">
          <div className="search-input">
            <input className="input" placeholder="Search title, patron, card or barcode" value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} />
            <Icon name="search" />
          </div>
          {data && <span className="muted small">{data.total.toLocaleString()} loans</span>}
          <ExportMenu path="/staff/export/loans" query={{ status, q }} />
        </div>
        {error && <ErrorNotice message={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {data && data.rows.length === 0 && <Empty icon="loans" title="No loans here" />}
        {data && data.rows.length > 0 && (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Patron</th>
                  <th>Barcode</th>
                  <th>Checked out</th>
                  <th>{returned ? 'Returned' : 'Due'}</th>
                  <th>{returned ? 'Late by' : 'Status'}</th>
                  {!returned && <th className="right">Fine if returned today</th>}
                  {!returned && <th />}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((l) => (
                  <tr key={l.issue_id}>
                    <td className="title-cell">{l.title}</td>
                    <td>
                      <Link to={`/patrons/${l.patron_id}`}>{l.patron_name}</Link>
                      <div className="mono muted">{l.library_card}</div>
                    </td>
                    <td className="mono">{l.barcode}</td>
                    <td className="nowrap">{date(l.issued_at)}</td>
                    <td className="nowrap">
                      {returned ? dateTime(l.returned_at) : date(l.due_date)}
                      {!returned && l.renewal_count > 0 && <div className="small muted">renewed {l.renewal_count}×</div>}
                    </td>
                    <td>{returned ? (l.days_late ? <span className="pill amber">{l.days_late} days</span> : <span className="pill green">On time</span>) : <DuePill due={l.due_date} />}</td>
                    {!returned && <td className="right">{l.accrued_fine ? money(l.accrued_fine) : '—'}</td>}
                    {!returned && (
                      <td>
                        <div className="actions">
                          <button className="btn sm" onClick={() => act(l, 'renew')} disabled={(l.days_overdue ?? 0) > 0 || l.renewal_count >= (l.max_renewals ?? 0)} title="Extend by one loan period">
                            Renew
                          </button>
                          <button className="btn sm" onClick={() => act(l, 'return')}>
                            Return
                          </button>
                          <button className="btn sm danger" onClick={() => setLost(l)}>
                            Lost
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </div>
      {lost && (
        <ConfirmDialog
          danger
          title="Mark as lost?"
          confirmLabel="Mark lost and charge"
          message={
            <>
              <b>{lost.title}</b> will be closed as lost and {lost.patron_name} will be charged the list price (at least $5.00)
              {lost.accrued_fine ? <> plus the {money(lost.accrued_fine)} overdue fine</> : null}. The copy is marked LOST.
            </>
          }
          onConfirm={async () => {
            try {
              const r = await api<{ fineCharged: number }>(`/staff/loans/${lost.issue_id}/lost`, { method: 'POST' });
              toast({ kind: 'success', title: 'Marked lost', body: `${money(r.fineCharged)} charged` });
              reload();
            } catch (e) {
              toast({ kind: 'error', title: 'Failed', body: errorMessage(e) });
            }
          }}
          onClose={() => setLost(null)}
        />
      )}
    </>
  );
}
