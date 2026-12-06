import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { errorMessage } from '../format';
import type { Lookups, PatronSummary } from '../types';
import { Field, Modal, Spinner, useToast } from './ui';

export function PatronForm({
  existing,
  onClose,
  onSaved,
}: {
  existing?: PatronSummary;
  onClose: () => void;
  onSaved: (result: { patronId: number; libraryCard?: string; temporaryPassword?: string }) => void;
}) {
  const toast = useToast();
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [form, setForm] = useState({
    firstName: existing?.first_name ?? '',
    lastName: existing?.last_name ?? '',
    email: existing?.email ?? '',
    phone: existing?.phone_number ?? '',
    patronTypeId: existing?.patron_type_id ?? 3,
    departmentId: existing?.department_id ?? '',
    isActive: existing ? Boolean(existing.is_active) : true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Lookups>('/staff/lookups').then(setLookups).catch(() => undefined);
  }, []);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    const errs: Record<string, string> = {};
    if (!form.firstName.trim()) errs.firstName = 'Required';
    if (!form.lastName.trim()) errs.lastName = 'Required';
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(form.email.trim())) errs.email = 'Enter a valid e-mail address';
    const digits = form.phone.replace(/\D/g, '');
    if (digits && !/^[2-9]\d{9}$/.test(digits)) errs.phone = 'Enter a 10-digit US phone number';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const body = { ...form, phone: digits || null, departmentId: form.departmentId === '' ? null : Number(form.departmentId) };
    setBusy(true);
    try {
      if (existing) {
        await api(`/staff/patrons/${existing.patron_id}`, { method: 'PUT', body });
        toast({ kind: 'success', title: 'Patron updated' });
        onSaved({ patronId: existing.patron_id });
      } else {
        const r = await api<{ patronId: number; libraryCard: string; temporaryPassword: string }>('/staff/patrons', { method: 'POST', body });
        onSaved(r);
      }
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details)) setErrors(Object.fromEntries(e.details.map((d) => [d.field, d.message])));
      toast({ kind: 'error', title: 'Could not save', body: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  const type = lookups?.patronTypes.find((t) => t.patron_type_id === Number(form.patronTypeId));

  return (
    <Modal
      title={existing ? 'Edit patron' : 'Register a patron'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>
            {busy && <Spinner />} {existing ? 'Save changes' : 'Register'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="First name" error={errors.firstName}>
          <input className={`input ${errors.firstName ? 'invalid' : ''}`} value={form.firstName} onChange={(e) => set('firstName', e.target.value)} autoFocus />
        </Field>
        <Field label="Last name" error={errors.lastName}>
          <input className={`input ${errors.lastName ? 'invalid' : ''}`} value={form.lastName} onChange={(e) => set('lastName', e.target.value)} />
        </Field>
        <Field label="E-mail" error={errors.email} hint="Used to sign in">
          <input className={`input ${errors.email ? 'invalid' : ''}`} type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Phone" error={errors.phone} hint="Optional">
          <input className={`input ${errors.phone ? 'invalid' : ''}`} placeholder="(312) 555-0142" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Patron type">
          <select className="select" value={form.patronTypeId} onChange={(e) => set('patronTypeId', Number(e.target.value))}>
            {lookups?.patronTypes.map((t) => (
              <option key={t.patron_type_id} value={t.patron_type_id}>
                {t.type_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Department">
          <select className="select" value={form.departmentId} onChange={(e) => set('departmentId', e.target.value === '' ? '' : Number(e.target.value))}>
            <option value="">None</option>
            {lookups?.departments.map((d) => (
              <option key={d.department_id} value={d.department_id}>
                {d.department_name}
              </option>
            ))}
          </select>
        </Field>
        {type && (
          <div className="notice info full">
            {type.type_name}s borrow up to {type.max_active_loans} items for {type.loan_period_days} days, renew {type.max_renewals}×, and pay ${type.daily_fine_rate.toFixed(2)}/day
            when late (capped at ${type.max_overdue_fine.toFixed(2)}).
          </div>
        )}
        {existing && (
          <label className="checkbox full">
            <input type="checkbox" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} /> Account active (inactive patrons cannot sign in or borrow)
          </label>
        )}
      </div>
    </Modal>
  );
}

export function TemporaryPasswordDialog({ card, password, onClose }: { card?: string; password: string; onClose: () => void }) {
  return (
    <Modal title="Give these details to the patron" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="stack">
        {card && (
          <div>
            <div className="label">Library card</div>
            <div className="mono" style={{ fontSize: 16 }}>{card}</div>
          </div>
        )}
        <div>
          <div className="label">Temporary password</div>
          <div className="row">
            <div className="mono" style={{ fontSize: 16 }}>{password}</div>
            <button className="btn sm" onClick={() => navigator.clipboard?.writeText(password)}>
              Copy
            </button>
          </div>
        </div>
        <div className="notice warn">This password is shown only once. Only a bcrypt hash is stored, so nobody can look it up later.</div>
      </div>
    </Modal>
  );
}
