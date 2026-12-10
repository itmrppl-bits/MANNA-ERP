import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, errorText } from '../api';
import { Spinner } from '../components/ui';
import { PATHS } from '../paths';
import { useAuth } from '../session';

/** Whole screen (outside the app layout): sign-in form on the left, green aside on the right. */
export default function SignIn() {
  const { status, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<{ company: string; demo: boolean } | null>(null);
  const backTo = (location.state as { from?: string } | null)?.from || PATHS.Main;

  useEffect(() => {
    api.get<{ company: string; demo: boolean }>('/auth/config').then(setConfig).catch(() => setConfig(null));
  }, []);

  if (status === 'in') return <Navigate to={backTo} replace />;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const username = String(data.get('username') ?? '').trim();
    const password = String(data.get('password') ?? '');
    if (!username && !password) return setError('Enter your user name and password.');
    if (!username) return setError('Enter your user name.');
    if (!password) return setError('Enter your password.');
    setError(null);
    setBusy(true);
    try {
      await signIn(username, password);
      navigate(backTo, { replace: true });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap', background: '#fff' }}>
      <main style={{ flex: '1 1 480px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', boxSizing: 'border-box' }}>
        <form onSubmit={submit} noValidate style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 11, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 700, fontSize: 22, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>M</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 20 }}>Manna ERP</div>
              {config?.company && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{config.company}</div>}
            </div>
          </div>
          <div>
            <h1 style={{ margin: '8px 0 0', fontSize: 28, fontWeight: 700 }}>Sign in</h1>
            <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--label)' }}>Use the user name your administrator gave you.</p>
          </div>
          <div>
            <label className="lbl" htmlFor="u">User name</label>
            <input id="u" name="username" className="in" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="e.g. admin" autoFocus />
          </div>
          <div>
            <label className="lbl" htmlFor="p">Password</label>
            <input id="p" name="password" className="in" type="password" autoComplete="current-password" />
          </div>
          {error && (
            <div role="alert" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: '#FEF2F2', border: '1px solid #FECACA', color: 'var(--danger-ink)', borderRadius: 8, padding: '10px 12px', fontSize: 13 }}>
              {error}
            </div>
          )}
          <button type="submit" className="btn" disabled={busy || status === 'loading'} style={{ justifyContent: 'center', height: 44, fontSize: 15 }}>
            {busy ? <><Spinner size={16} /> Signing in…</> : 'Sign in'}
          </button>
          {config?.demo && (
            <div style={{ fontSize: 13, color: 'var(--label)', background: 'var(--ground)', borderRadius: 8, padding: '10px 12px', lineHeight: 1.5 }}>
              Demo data: sign in as <b>admin</b> with the password set as <code>SEED_PASSWORD</code> in <code>backend/.env</code>. Other users: anil, meera, ravi (sales), priya (accounts), deepa (approver), biju (shop floor).
            </div>
          )}
        </form>
      </main>
      <aside style={{ flex: '1 1 420px', background: 'var(--accent)', color: 'var(--on-accent)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 56, boxSizing: 'border-box', gap: 24 }}>
        <h2 style={{ margin: 0, fontSize: 40, lineHeight: 1.15, fontWeight: 700, maxWidth: 520 }}>Retreading, orders, invoices and payments for Kerala and Gujarat in one place.</h2>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12, fontSize: 16, fontWeight: 500 }}>
          <li>Order Form → Collection → Job Card → Curing → Delivery → Invoice</li>
          <li>Sales Order → A/R Invoice → Incoming Payment</li>
          <li>Credit-limit and below-cost approvals</li>
          <li>Every change kept in the audit trail</li>
        </ul>
      </aside>
    </div>
  );
}
