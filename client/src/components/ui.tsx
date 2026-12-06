import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { exportUrl } from '../api';
import { daysUntil, dueLabel, money } from '../format';
import { useDismiss } from '../hooks';
import { Icon, type IconName } from './Icon';

// ------------------------------------------------------------------ toasts

type Toast = { id: number; kind: 'success' | 'error' | 'info'; title: string; body?: string };
const ToastContext = createContext<(t: Omit<Toast, 'id'>) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all, { ...t, id }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), t.kind === 'error' ? 6000 : 3800);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            <Icon name={t.kind === 'error' ? 'alert' : t.kind === 'success' ? 'check' : 'info'} size={18} />
            <div>
              <div className="toast-title">{t.title}</div>
              {t.body && <div className="small">{t.body}</div>}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

// ------------------------------------------------------------- overlays

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FIRST_FIELD = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

// Dialogs can stack (a confirm opened from the book drawer); only the top one
// answers Escape and Tab.
const dialogStack: symbol[] = [];

/**
 * Keyboard behavior shared by Modal and Drawer: Escape closes the top dialog,
 * Tab stays inside it, the first form field (or the dialog itself) gets focus
 * on open, and focus goes back to whatever opened it on close.
 */
function useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: () => void, focusFirstField = true) {
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });
  // Read the opener during the first render: by the time effects run, an
  // autoFocus field inside the dialog has already taken focus.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  useEffect(() => {
    const token = Symbol('dialog');
    dialogStack.push(token);
    const node = ref.current;
    if (node && !node.contains(document.activeElement)) {
      ((focusFirstField && node.querySelector<HTMLElement>(FIRST_FIELD)) || node).focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== token || !node) return;
      if (e.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (items.length === 0) {
        e.preventDefault();
        node.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === node || !node.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !node.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = dialogStack.indexOf(token);
      if (i >= 0) dialogStack.splice(i, 1);
      if (opener && opener.isConnected) opener.focus();
    };
  }, [ref, focusFirstField, opener]);
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(ref, onClose);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ onClose, children, head }: { onClose: () => void; children: ReactNode; head: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const headId = useId();
  useDialogFocus(ref, onClose, false);
  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <aside ref={ref} className="drawer" role="dialog" aria-modal="true" aria-labelledby={headId} tabIndex={-1}>
        <div className="drawer-head">
          <div id={headId} style={{ flex: 1, minWidth: 0 }}>{head}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className={`btn ${danger ? 'danger solid' : 'primary'}`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <span className="spinner" />} {confirmLabel}
          </button>
        </>
      }
    >
      <div className="muted">{message}</div>
    </Modal>
  );
}

// ------------------------------------------------------------- small bits

export function Spinner() {
  return <span className="spinner" aria-label="Loading" />;
}

export function Loading() {
  return (
    <div className="loading-block">
      <Spinner />
    </div>
  );
}

export function Empty({ icon = 'book', title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h3>{title}</h3>
      {children && <div className="small">{children}</div>}
    </div>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="notice error" style={{ margin: 16 }}>
      <Icon name="alert" size={18} />
      <div className="spacer">{message}</div>
      {onRetry && (
        <button className="btn sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="pager">
      <span>
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
      </span>
      <span className="spacer" />
      <button className="btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </button>
      <span>
        Page {page.toLocaleString()} of {pages.toLocaleString()}
      </span>
      <button className="btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </button>
    </div>
  );
}

const NATIVE_CONTROLS = new Set(['input', 'select', 'textarea']);

/**
 * A labelled form field. The label is tied to the first native input/select/
 * textarea child (plus its hint or error); a custom control such as the subject
 * picker is wrapped in a group named by the label instead.
 */
export function Field({ label, hint, error, children, full }: { label: string; hint?: string; error?: string; children: ReactNode; full?: boolean }) {
  const id = useId();
  const labelId = `${id}label`;
  const messageId = `${id}message`;
  const message = error ?? hint;
  let controlId: string | undefined;
  const content = Children.map(children, (child) => {
    if (controlId || !isValidElement<Record<string, unknown>>(child) || typeof child.type !== 'string' || !NATIVE_CONTROLS.has(child.type)) {
      return child;
    }
    controlId = typeof child.props.id === 'string' ? child.props.id : id;
    return cloneElement(child, {
      id: controlId,
      'aria-describedby': message ? messageId : undefined,
      'aria-invalid': error ? true : undefined,
    });
  });
  return (
    <div className={`field ${full ? 'full' : ''}`} {...(controlId ? {} : { role: 'group', 'aria-labelledby': labelId })}>
      <label id={labelId} htmlFor={controlId}>
        {label}
      </label>
      {content}
      {message && (
        <span className={error ? 'err' : 'hint'} id={messageId}>
          {message}
        </span>
      )}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: string; count?: number }[];
}) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} className={`tab ${value === t.value ? 'active' : ''}`} onClick={() => onChange(t.value)}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count.toLocaleString()}</span>}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ pills

export function AvailabilityPill({ status, due }: { status: string; due?: string | null }) {
  switch (status) {
    case 'AVAILABLE':
      return <span className="pill green"><span className="dot" />Available</span>;
    case 'ON_LOAN':
      return <span className="pill amber"><span className="dot" />On loan{due ? ` · due ${due.slice(5).replace('-', '/')}` : ''}</span>;
    case 'MAINTENANCE':
      return <span className="pill blue">In repair</span>;
    case 'LOST':
      return <span className="pill red">Lost</span>;
    default:
      return <span className="pill">Withdrawn</span>;
  }
}

export function DuePill({ due, returned }: { due: string; returned?: string | null }) {
  if (returned) return <span className="pill">Returned</span>;
  const n = daysUntil(due);
  const cls = n < 0 ? 'red' : n <= 2 ? 'amber' : 'green';
  return <span className={`pill ${cls}`}>{dueLabel(due)}</span>;
}

export function FineStatusPill({ status, outstanding }: { status: string; outstanding?: number }) {
  if (status === 'OPEN') return <span className="pill red">Owes {money(outstanding)}</span>;
  if (status === 'WAIVED') return <span className="pill blue">Waived</span>;
  return <span className="pill green">Paid</span>;
}

// ------------------------------------------------------------------ export

export function ExportMenu({ path, query = {}, label = 'Export' }: { path: string; query?: Record<string, string | number | boolean | undefined | null>; label?: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss(open, close);
  const formats = [
    { f: 'csv', label: 'CSV spreadsheet', hint: 'Opens in Excel' },
    { f: 'json', label: 'JSON', hint: 'For other programs' },
    { f: 'xml', label: 'XML', hint: 'Structured document' },
  ];
  return (
    <div className="dropdown" ref={ref}>
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name="download" /> {label}
      </button>
      {open && (
        <div className="menu">
          <div className="menu-section">Download as</div>
          {formats.map(({ f, label: l, hint }) => (
            <a key={f} className="menu-item" href={exportUrl(path, { ...query, format: f })} onClick={close} download>
              <span className="mono" style={{ width: 34 }}>.{f}</span>
              <span>
                {l}
                <div className="small muted">{hint}</div>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
