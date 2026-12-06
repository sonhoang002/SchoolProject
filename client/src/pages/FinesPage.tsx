import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { PayFineDialog, WaiveFineDialog } from '../components/fineDialogs';
import { Icon } from '../components/Icon';
import { Empty, ErrorNotice, ExportMenu, FineStatusPill, Loading, Modal, Pager, Tabs } from '../components/ui';
import { date, dateTime, money } from '../format';
import { useDebounced, useLoader } from '../hooks';
import type { FineRow, Paged } from '../types';

type Status = 'OPEN' | 'SETTLED' | 'WAIVED' | 'ALL';

export function FinesPage() {
  const [status, setStatus] = useState<Status>('OPEN');
  const [page, setPage] = useState(1);
  const [text, setText] = useState('');
  const q = useDebounced(text, 300);
  const { data, error, loading, reload } = useLoader(
    () => api<Paged<FineRow> & { outstanding: number }>('/staff/fines', { query: { status, q, page, pageSize: 25 } }),
    [status, q, page],
  );
  const [paying, setPaying] = useState<FineRow | null>(null);
  const [waiving, setWaiving] = useState<FineRow | null>(null);
  const [history, setHistory] = useState<FineRow | null>(null);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fines & payments</h1>
          <p>Overdue, damage and lost-item charges. Payment records can never be edited or deleted.</p>
        </div>
      </div>
      <Tabs<Status>
        value={status}
        onChange={(s) => {
          setStatus(s);
          setPage(1);
        }}
        tabs={[
          { value: 'OPEN', label: 'Outstanding' },
          { value: 'SETTLED', label: 'Paid' },
          { value: 'WAIVED', label: 'Waived' },
          { value: 'ALL', label: 'All' },
        ]}
      />
      <div className="card">
        <div className="toolbar">
          <div className="search-input">
            <input className="input" placeholder="Search patron, card or title" value={text} onChange={(e) => { setText(e.target.value); setPage(1); }} />
            <Icon name="search" />
          </div>
          {data && (
            <span className="muted small">
              {data.total.toLocaleString()} fines{status !== 'SETTLED' && status !== 'WAIVED' && <> · <b style={{ color: 'var(--danger)' }}>{money(data.outstanding)}</b> outstanding</>}
            </span>
          )}
          <ExportMenu path="/staff/export/fines" query={{ status, q }} />
        </div>
        {error && <ErrorNotice message={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {data && data.rows.length === 0 && <Empty icon="money" title="No fines in this list" />}
        {data && data.rows.length > 0 && (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Patron</th>
                  <th>Title</th>
                  <th>Type</th>
                  <th>Assessed</th>
                  <th className="right">Amount</th>
                  <th className="right">Paid</th>
                  <th className="right">Waived</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.rows.map((f) => (
                  <tr key={f.fine_id}>
                    <td>
                      <Link to={`/patrons/${f.patron_id}`}>{f.patron_name}</Link>
                      <div className="mono muted">{f.library_card}</div>
                    </td>
                    <td className="title-cell">{f.title}</td>
                    <td>
                      <span className="pill">{f.fine_type.toLowerCase()}</span>
                    </td>
                    <td className="nowrap">{date(f.assessed_at)}</td>
                    <td className="right">{money(f.amount)}</td>
                    <td className="right">{f.paid_amount ? money(f.paid_amount) : '—'}</td>
                    <td className="right">{f.waived_amount ? money(f.waived_amount) : '—'}</td>
                    <td>
                      <FineStatusPill status={f.fine_status} outstanding={f.outstanding_amount} />
                    </td>
                    <td>
                      <div className="actions">
                        {f.fine_status === 'OPEN' && (
                          <>
                            <button className="btn sm primary" onClick={() => setPaying(f)}>
                              Pay
                            </button>
                            <button className="btn sm" onClick={() => setWaiving(f)}>
                              Waive
                            </button>
                          </>
                        )}
                        {f.paid_amount > 0 && (
                          <button className="btn sm ghost" onClick={() => setHistory(f)}>
                            Receipts
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      </div>
      {paying && <PayFineDialog fine={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); reload(); }} />}
      {waiving && <WaiveFineDialog fine={waiving} onClose={() => setWaiving(null)} onDone={() => { setWaiving(null); reload(); }} />}
      {history && <PaymentHistory fine={history} onClose={() => setHistory(null)} />}
    </>
  );
}

export function PaymentHistory({ fine, onClose }: { fine: FineRow; onClose: () => void }) {
  const { data, loading } = useLoader(
    () =>
      api<{ payments: { payment_id: number; amount: number; payment_method: string; receipt_number: string; paid_at: string; received_by: string }[] }>(
        `/staff/fines/${fine.fine_id}/payments`,
      ),
    [fine.fine_id],
  );
  return (
    <Modal title="Payment receipts" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>
        {fine.fine_type.toLowerCase()} fine of {money(fine.amount)} · {fine.title}
      </p>
      {loading ? (
        <Loading />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Receipt</th>
              <th>Date</th>
              <th>Method</th>
              <th>Taken by</th>
              <th className="right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {data?.payments.map((p) => (
              <tr key={p.payment_id}>
                <td className="mono">{p.receipt_number}</td>
                <td className="nowrap">{dateTime(p.paid_at)}</td>
                <td>{p.payment_method.toLowerCase()}</td>
                <td>{p.received_by}</td>
                <td className="right">{money(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
