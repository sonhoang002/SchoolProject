import { useState } from 'react';
import { api } from '../api';
import { errorMessage, money } from '../format';
import type { FineRow } from '../types';
import { Field, Modal, Spinner, useToast } from './ui';

export function PayFineDialog({ fine, onClose, onDone }: { fine: FineRow; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(String(fine.outstanding_amount));
  const [method, setMethod] = useState('CARD');
  const [busy, setBusy] = useState(false);
  const value = Number(amount);
  const invalid = !(value > 0) || value > fine.outstanding_amount + 1e-9;

  return (
    <Modal
      title="Record a payment"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy || invalid}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await api<{ receipt: string }>(`/staff/fines/${fine.fine_id}/payments`, {
                  method: 'POST',
                  body: { amount: value, method },
                });
                toast({ kind: 'success', title: `Payment recorded: ${money(value)}`, body: `Receipt ${r.receipt}` });
                onDone();
              } catch (e) {
                toast({ kind: 'error', title: 'Payment refused', body: errorMessage(e) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner />} Take {money(value || 0)}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        {fine.fine_type.toLowerCase()} fine for <b>{fine.title}</b>
        {fine.patron_name && <> · {fine.patron_name}</>}. Outstanding: <b>{money(fine.outstanding_amount)}</b>.
      </p>
      <div className="form-grid">
        <Field label="Amount" error={invalid ? `Enter between $0.01 and ${money(fine.outstanding_amount)}` : undefined}>
          <input className={`input ${invalid ? 'invalid' : ''}`} type="number" min="0.01" step="0.01" max={fine.outstanding_amount} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        </Field>
        <Field label="Method">
          <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="CARD">Card</option>
            <option value="CASH">Cash</option>
            <option value="CHECK">Check</option>
            <option value="ONLINE">Online</option>
          </select>
        </Field>
      </div>
      <p className="small muted">Payments are permanent records. The database rejects edits, deletions and overpayments.</p>
    </Modal>
  );
}

export function WaiveFineDialog({ fine, onClose, onDone }: { fine: FineRow; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(String(fine.outstanding_amount));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const value = Number(amount);
  const invalid = !(value > 0) || value > fine.outstanding_amount + 1e-9;

  return (
    <Modal
      title="Waive a fine"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy || invalid || reason.trim().length < 3}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`/staff/fines/${fine.fine_id}/waive`, { method: 'POST', body: { amount: value, reason } });
                toast({ kind: 'success', title: `Waived ${money(value)}` });
                onDone();
              } catch (e) {
                toast({ kind: 'error', title: 'Waiver refused', body: errorMessage(e) });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner />} Waive
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Amount to waive" error={invalid ? `Up to ${money(fine.outstanding_amount)}` : undefined}>
          <input className="input" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <div />
        <Field label="Reason" hint="Stored with the fine and in the audit trail" full>
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Book drop malfunction reported" autoFocus />
        </Field>
      </div>
    </Modal>
  );
}
