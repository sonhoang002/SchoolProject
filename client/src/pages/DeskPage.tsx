import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { PatronPicker, type PatronHit } from '../components/pickers';
import { AvailabilityPill, Spinner, useToast } from '../components/ui';
import { date, errorMessage, initials, money } from '../format';
import { useDebounced } from '../hooks';

interface CopyLookup {
  copy_id: number;
  barcode: string;
  shelf_location: string;
  copy_condition: string;
  inventory_status: string;
  availability: string;
  due_date: string | null;
  book_id: number;
  title: string;
  issue_id: number | null;
  patron_id: number | null;
  patron_name: string | null;
  library_card: string | null;
  days_overdue: number | null;
  accrued_fine: number | null;
}

interface LogEntry {
  id: number;
  kind: 'out' | 'in';
  text: string;
  detail: string;
  fine?: number;
}

/** Looks a barcode up as soon as 11 digits have been typed or scanned. */
function useCopyLookup(barcode: string) {
  const [copy, setCopy] = useState<CopyLookup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const value = useDebounced(barcode.trim(), 120);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    setCopy(null);
    setError(null);
    if (!/^\d{11}$/.test(value)) return;
    let stale = false;
    setLoading(true);
    api<{ copy: CopyLookup }>('/staff/copies/lookup', { query: { barcode: value } })
      .then((r) => !stale && setCopy(r.copy))
      .catch((e) => !stale && setError(errorMessage(e)))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [value, nonce]);
  return { copy, error, loading, refresh: () => setNonce((n) => n + 1) };
}

export function DeskPage() {
  const toast = useToast();
  const [params] = useSearchParams();
  const [log, setLog] = useState<LogEntry[]>([]);
  const addLog = (e: Omit<LogEntry, 'id'>) => setLog((l) => [{ ...e, id: Date.now() }, ...l].slice(0, 12));

  // ---------------------------------------------------------------- check out
  const [patron, setPatron] = useState<PatronHit | null>(null);
  const [outCode, setOutCode] = useState(params.get('barcode') ?? '');
  const out = useCopyLookup(outCode);
  const [outBusy, setOutBusy] = useState(false);
  const outInput = useRef<HTMLInputElement>(null);

  async function refreshPatron(id: number) {
    const r = await api<{ patrons: PatronHit[] }>('/staff/patrons/search', { query: { q: patron?.library_card ?? String(id) } });
    const p = r.patrons.find((x) => x.patron_id === id);
    if (p) setPatron(p);
  }

  async function checkout() {
    if (!patron || !out.copy) return;
    setOutBusy(true);
    try {
      const r = await api<{ loan: { due_date: string; title: string } }>('/staff/loans', {
        method: 'POST',
        body: { barcode: out.copy.barcode, patronId: patron.patron_id },
      });
      toast({ kind: 'success', title: 'Checked out', body: `${r.loan.title} — due ${date(r.loan.due_date)}` });
      addLog({ kind: 'out', text: r.loan.title, detail: `to ${patron.first_name} ${patron.last_name} · due ${date(r.loan.due_date)}` });
      setOutCode('');
      await refreshPatron(patron.patron_id);
      outInput.current?.focus();
    } catch (e) {
      toast({ kind: 'error', title: 'Checkout refused', body: errorMessage(e) });
    } finally {
      setOutBusy(false);
    }
  }

  // ----------------------------------------------------------------- check in
  const [inCode, setInCode] = useState('');
  const back = useCopyLookup(inCode);
  const [condition, setCondition] = useState('');
  const [inBusy, setInBusy] = useState(false);
  useEffect(() => setCondition(''), [back.copy?.copy_id]);

  async function checkin() {
    if (!back.copy?.issue_id) return;
    setInBusy(true);
    try {
      const r = await api<{ fineCharged: number }>(`/staff/loans/${back.copy.issue_id}/return`, {
        method: 'POST',
        body: { condition: condition || null },
      });
      toast({
        kind: 'success',
        title: 'Returned',
        body: r.fineCharged > 0 ? `${money(r.fineCharged)} fine charged to ${back.copy.patron_name}` : 'No fine due',
      });
      addLog({ kind: 'in', text: back.copy.title, detail: `from ${back.copy.patron_name}`, fine: r.fineCharged });
      setInCode('');
    } catch (e) {
      toast({ kind: 'error', title: 'Return failed', body: errorMessage(e) });
    } finally {
      setInBusy(false);
    }
  }

  const blocked = patron && (!patron.is_active || patron.overdue_loans > 0 || Number(patron.outstanding_balance) > 10);

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="page-head">
        <div>
          <h1>Service desk</h1>
          <p>Scan or type an 11-digit barcode. Items are looked up as you type.</p>
        </div>
      </div>

      <div className="grid-2">
        {/* ------------------------------------------------------ CHECK OUT */}
        <div className="card">
          <div className="card-head">
            <Icon name="upload" />
            <h2>Check out</h2>
          </div>
          <div className="card-body stack">
            <div className="desk-step">
              <span className="desk-num">1</span>
              <div style={{ flex: 1 }}>
                <div className="label" style={{ marginBottom: 6 }}>Patron</div>
                {patron ? (
                  <div className="patron-chip">
                    <div className="avatar">{initials(`${patron.first_name} ${patron.last_name}`)}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Link to={`/patrons/${patron.patron_id}`}>
                        <b>
                          {patron.first_name} {patron.last_name}
                        </b>
                      </Link>{' '}
                      <span className="mono muted">{patron.library_card}</span>
                      <div className="small muted">
                        {patron.type_name} · {patron.open_loans} on loan
                        {patron.overdue_loans > 0 && <span style={{ color: 'var(--danger)' }}> · {patron.overdue_loans} overdue</span>}
                        {Number(patron.outstanding_balance) > 0 && <span style={{ color: 'var(--danger)' }}> · owes {money(patron.outstanding_balance)}</span>}
                      </div>
                    </div>
                    <button className="btn sm ghost" onClick={() => setPatron(null)}>
                      Change
                    </button>
                  </div>
                ) : (
                  <PatronPicker onPick={(p) => { setPatron(p); setTimeout(() => outInput.current?.focus(), 0); }} autoFocus />
                )}
                {blocked && (
                  <div className="notice warn" style={{ marginTop: 8 }}>
                    <Icon name="alert" size={18} />
                    {!patron.is_active
                      ? 'This account is inactive.'
                      : patron.overdue_loans > 0
                        ? 'Overdue items must be returned before borrowing more.'
                        : 'Fines over $10.00 must be paid before borrowing.'}
                  </div>
                )}
              </div>
            </div>

            <div className="desk-step">
              <span className="desk-num">2</span>
              <div style={{ flex: 1 }}>
                <div className="label" style={{ marginBottom: 6 }}>Item barcode</div>
                <input
                  ref={outInput}
                  className="input mono"
                  placeholder="310…"
                  inputMode="numeric"
                  value={outCode}
                  onChange={(e) => setOutCode(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  onKeyDown={(e) => e.key === 'Enter' && out.copy?.availability === 'AVAILABLE' && checkout()}
                />
                <ItemPreview lookup={out} />
              </div>
            </div>

            <button className="btn primary lg" disabled={!patron || out.copy?.availability !== 'AVAILABLE' || outBusy} onClick={checkout}>
              {outBusy && <Spinner />} Check out
            </button>
          </div>
        </div>

        {/* ------------------------------------------------------- CHECK IN */}
        <div className="card">
          <div className="card-head">
            <Icon name="undo" />
            <h2>Check in</h2>
          </div>
          <div className="card-body stack">
            <div className="desk-step">
              <span className="desk-num">1</span>
              <div style={{ flex: 1 }}>
                <div className="label" style={{ marginBottom: 6 }}>Item barcode</div>
                <input
                  className="input mono"
                  placeholder="310…"
                  inputMode="numeric"
                  value={inCode}
                  onChange={(e) => setInCode(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  onKeyDown={(e) => e.key === 'Enter' && back.copy?.issue_id && checkin()}
                />
                <ItemPreview lookup={back} />
                {back.copy && back.copy.issue_id && (
                  <div className="patron-chip" style={{ marginTop: 10 }}>
                    <div className="avatar">{initials(back.copy.patron_name ?? '?')}</div>
                    <div style={{ flex: 1 }}>
                      Borrowed by{' '}
                      <Link to={`/patrons/${back.copy.patron_id}`}>
                        <b>{back.copy.patron_name}</b>
                      </Link>{' '}
                      <span className="mono muted">{back.copy.library_card}</span>
                      <div className="small">
                        Due {date(back.copy.due_date)}
                        {Number(back.copy.days_overdue) > 0 ? (
                          <span style={{ color: 'var(--danger)' }}>
                            {' '}
                            · {back.copy.days_overdue} days late · fine {money(back.copy.accrued_fine)}
                          </span>
                        ) : (
                          <span> · on time</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {back.copy && !back.copy.issue_id && <div className="notice info" style={{ marginTop: 10 }}>This copy is not checked out.</div>}
              </div>
            </div>

            <div className="desk-step">
              <span className="desk-num">2</span>
              <div style={{ flex: 1 }}>
                <div className="label" style={{ marginBottom: 6 }}>Condition on return</div>
                <select className="select" value={condition} onChange={(e) => setCondition(e.target.value)}>
                  <option value="">Unchanged{back.copy ? ` (${back.copy.copy_condition.toLowerCase()})` : ''}</option>
                  <option value="GOOD">Good</option>
                  <option value="WORN">Worn</option>
                  <option value="DAMAGED">Damaged: charges half the list price</option>
                </select>
              </div>
            </div>

            <button className="btn primary lg" disabled={!back.copy?.issue_id || inBusy} onClick={checkin}>
              {inBusy && <Spinner />} Check in
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>This session</h3>
          <span className="small muted">{log.length} transaction{log.length === 1 ? '' : 's'}</span>
        </div>
        <div className="card-body" style={{ paddingTop: 4, paddingBottom: 4 }}>
          {log.length === 0 ? (
            <div className="muted small" style={{ padding: '10px 0' }}>
              Completed check-outs and check-ins will be listed here.
            </div>
          ) : (
            log.map((l) => (
              <div key={l.id} className="log-item">
                <span className={`pill ${l.kind === 'out' ? 'teal' : 'blue'}`}>{l.kind === 'out' ? 'OUT' : 'IN'}</span>
                <b style={{ flex: 1 }}>{l.text}</b>
                <span className="muted">{l.detail}</span>
                {l.fine ? <span className="pill red">{money(l.fine)} fine</span> : null}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function ItemPreview({ lookup }: { lookup: ReturnType<typeof useCopyLookup> }) {
  if (lookup.loading) return <div className="small muted" style={{ marginTop: 8 }}><Spinner /> Looking up…</div>;
  if (lookup.error) return <div className="small" style={{ marginTop: 8, color: 'var(--danger)' }}>{lookup.error}</div>;
  if (!lookup.copy) return null;
  const c = lookup.copy;
  return (
    <div className="row" style={{ marginTop: 10, alignItems: 'flex-start' }}>
      <Icon name="book" />
      <div style={{ flex: 1 }}>
        <b>{c.title}</b>
        <div className="small muted">
          Shelf {c.shelf_location} · condition {c.copy_condition.toLowerCase()}
        </div>
      </div>
      <AvailabilityPill status={c.availability} due={c.due_date} />
    </div>
  );
}
