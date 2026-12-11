import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, errorText } from '../api';
import { Spinner } from '../components/ui';
import { PATHS } from '../paths';
import { useAuth, type CompanyRef } from '../session';

/** Whole screen (outside the app layout): sign-in form on the left, orange aside on the right. */
export default function SignIn() {
  const { status, signIn, enterCompany } = useAuth();
  /** set after the password was right for someone who works in several companies */
  const [choose, setChoose] = useState<CompanyRef[] | null>(null);
  const [entering, setEntering] = useState<string | null>(null);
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
      const several = await signIn(username, password);
      if (several) setChoose(several); else navigate(backTo, { replace: true });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  async function enter(code: string) {
    setError(null);
    setEntering(code);
    try {
      await enterCompany(code);
      // a page of one company may not exist in the other, so start from the Dashboard
      navigate(PATHS.Main, { replace: true });
    } catch (err) {
      setError(errorText(err));
      setEntering(null);
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap', background: '#fff' }}>
      <main style={{ flex: '1 1 480px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', boxSizing: 'border-box' }}>
        {choose ? (
          <div style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>Choose a company</h1>
              <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>You work in {choose.length} companies. You can switch later from the top bar.</p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {choose.map((c, i) => (
                <button key={c.code} type="button" className="btn2" autoFocus={i === 0} disabled={!!entering} onClick={() => void enter(c.code)}
                  style={{ height: 56, justifyContent: 'space-between', padding: '0 16px', fontSize: 15, fontWeight: 600 }}>
                  <span>{c.name}</span>
                  <span style={{ color: 'var(--muted)', fontWeight: 500, fontSize: 13 }}>{entering === c.code ? <Spinner size={16} /> : c.code}</span>
                </button>
              ))}
            </div>
            {error && <div role="alert" style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: 'var(--danger-ink)', borderRadius: 8, padding: '10px 12px', fontSize: 13 }}>{error}</div>}
          </div>
        ) : (
        <form onSubmit={submit} noValidate style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--primary)', color: '#fff', fontWeight: 700, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>M</div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 16 }}>Manna ERP</div>
              {config?.company && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{config.company}</div>}
            </div>
          </div>
          <div>
            <h1 style={{ margin: '8px 0 0', fontSize: 22, fontWeight: 600 }}>Sign in to Manna ERP</h1>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted)' }}>Use the user name your administrator gave you.</p>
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
          <button type="submit" className="btn" disabled={busy || status === 'loading'} style={{ justifyContent: 'center', minHeight: 36 }}>
            {busy ? <><Spinner size={16} /> Signing in…</> : 'Sign in'}
          </button>
          {config?.demo && (
            <div style={{ fontSize: 13, color: 'var(--label)', background: 'var(--ground)', borderRadius: 8, padding: '10px 12px', lineHeight: 1.5 }}>
              Demo data: sign in as <b>superadmin</b>, <b>admin</b> or <b>user</b> with the password set as <code>SEED_PASSWORD</code> in <code>backend/.env</code>. superadmin adds companies; admin adds users and sets each one&apos;s screen access on the user&apos;s form.
            </div>
          )}
        </form>
        )}
      </main>
      <aside style={{ flex: '1 1 420px', background: 'var(--ground)', borderLeft: '1px solid var(--line)', color: 'var(--ink)', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 48, boxSizing: 'border-box', gap: 18 }}>
        <h2 style={{ margin: 0, fontSize: 28, lineHeight: 1.25, fontWeight: 600, maxWidth: 440 }}>Retreading, orders, invoices and payments for every company and branch in one place.</h2>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14, color: 'var(--text-2)', maxWidth: 440 }}>
          <li>Order Form → Collection → Job Card → Curing → Delivery → Invoice</li>
          <li>Sales Order → A/R Invoice → Incoming Payment</li>
          <li>Credit-limit and below-cost approvals</li>
          <li>Each company in its own database, one sign-in for all</li>
          <li>Every change kept in the audit trail</li>
        </ul>
      </aside>
    </div>
  );
}
