import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Icon } from '../components/Icon';
import { BrandMark } from '../components/Layout';
import { Spinner } from '../components/ui';
import { errorMessage } from '../format';

const DEMO = [
  { email: 'librarian@library.example.edu', label: 'Librarian', who: 'Marcus Bell · circulation desk' },
  { email: 'admin@library.example.edu', label: 'Administrator', who: 'Grace Holloway · head librarian' },
  { email: 'patron@example.edu', label: 'Patron', who: 'Avery Johnson · graduate student' },
];
const DEMO_PASSWORD = 'Library#2026';
const SPINES = ['#d9d9d9', '#8c8c8c', '#f2f2f2', '#5e5e5e', '#bfbfbf', '#a6a6a6', '#ececec', '#737373', '#cccccc', '#4d4d4d', '#e0e0e0', '#999999', '#b3b3b3', '#666666'];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e?: FormEvent, override?: { email: string; password: string }) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(override?.email ?? email, override?.password ?? password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <section className="login-art">
        <div className="row" style={{ gap: 12 }}>
          <BrandMark size={40} />
          <div>
            <div className="brand-name">Campus Library</div>
            <div className="brand-sub">Management system</div>
          </div>
        </div>
        <div>
          <h1>Over 100,000 titles, one well-kept shelf.</h1>
          <p>
            Search the collection, run the circulation desk, and keep fines and patron records accurate, with
            every change checked by the database and written to an audit trail.
          </p>
          <div className="shelf" aria-hidden="true">
            {SPINES.map((c, i) => (
              <span key={i} style={{ background: c, height: `${62 + ((i * 37) % 38)}%`, width: 18 + ((i * 13) % 14) }} />
            ))}
          </div>
        </div>
        <div className="login-foot">CSC 3800 semester project · React, TypeScript, Express, MySQL</div>
      </section>

      <section className="login-form">
        <div className="login-card stack">
          <div>
            <h2 style={{ fontSize: 28, letterSpacing: '-0.02em' }}>Sign in</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>Librarians and patrons use the same sign-in page.</p>
          </div>
          {error && (
            <div className="notice error">
              <Icon name="alert" size={18} /> {error}
            </div>
          )}
          <form className="stack" onSubmit={submit}>
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input id="email" className="input lg" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" className="input lg" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <button className="btn primary lg" disabled={busy}>
              {busy && <Spinner />} Sign in
            </button>
          </form>
          <div>
            <div className="label" style={{ marginBottom: 4 }}>Demo accounts</div>
            <div className="small muted">Password for all: <span className="mono">{DEMO_PASSWORD}</span></div>
            <div className="demo-accounts">
              {DEMO.map((d) => (
                <button
                  key={d.email}
                  type="button"
                  className="demo-btn"
                  disabled={busy}
                  onClick={() => {
                    setEmail(d.email);
                    setPassword(DEMO_PASSWORD);
                    void submit(undefined, { email: d.email, password: DEMO_PASSWORD });
                  }}
                >
                  <Icon name={d.label === 'Patron' ? 'account' : 'shield'} size={18} />
                  <span style={{ flex: 1 }}>
                    <b>{d.label}</b>
                    <div className="small muted">{d.who}</div>
                  </span>
                  <Icon name="chevronRight" size={16} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
