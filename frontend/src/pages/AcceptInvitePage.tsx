import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import api from '../lib/api';

interface VerifiedInvite {
  email: string;
  role: string;
  schoolName: string;
  schoolCode: string | null;
  subdomain: string | null;
  expiresAt: string;
}

interface AcceptSuccess {
  role: string;
  schoolName: string;
  schoolCode: string | null;
  subdomain: string | null;
  loginPath: string;
  showOnboarding: boolean;
}

export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const subdomain = searchParams.get('subdomain') || '';

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<VerifiedInvite | null>(null);
  const [errorCode, setErrorCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [fallbackLoginPath, setFallbackLoginPath] = useState('/admin/login');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [activated, setActivated] = useState<AcceptSuccess | null>(null);

  useEffect(() => {
    if (!token) {
      setErrorMsg('No invite token provided.');
      setErrorCode('MISSING_TOKEN');
      setLoading(false);
      return;
    }
    const verify = async () => {
      try {
        const qs = new URLSearchParams({ token });
        if (subdomain) qs.set('subdomain', subdomain);
        const { data } = await api.get(`/api/invites/verify?${qs.toString()}`);
        setInvite(data);
      } catch (err: unknown) {
        const apiErr = err as { response?: { data?: { error?: string; code?: string; loginPath?: string } } };
        setErrorMsg(apiErr.response?.data?.error || 'Invalid or expired invite link.');
        setErrorCode(apiErr.response?.data?.code || 'INVALID_TOKEN');
        if (apiErr.response?.data?.loginPath) setFallbackLoginPath(apiErr.response.data.loginPath);
      } finally {
        setLoading(false);
      }
    };
    verify();
  }, [token, subdomain]);

  const hasMinLen = password.length >= 8;
  const hasCapital = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');
    if (!hasMinLen || !hasCapital || !hasNumber) {
      setFormError('Password must be at least 8 characters with 1 uppercase letter and 1 number.');
      return;
    }
    if (!passwordsMatch) {
      setFormError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const { data } = await api.post('/api/invites/accept', {
        token,
        password,
        subdomain: subdomain || undefined
      });
      setActivated(data);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setFormError(apiErr.response?.data?.error || 'Failed to activate account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', padding: '40px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 500, background: '#ffffff', borderRadius: 20, padding: '32px 28px', boxShadow: '0 20px 50px rgba(0,0,0,0.28)' }}>
        <div style={{ marginBottom: 20 }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#2563eb' }}>
            ACADEX Account Activation
          </span>
          <h1 style={{ margin: '4px 0 0', fontSize: '1.45rem', fontWeight: 900, color: '#0f172a' }}>
            {activated ? 'Welcome to ACADEX!' : 'Accept Your Invite'}
          </h1>
        </div>

        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Verifying invite link...</div>
        ) : activated ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 12, padding: 16, color: '#065f46' }}>
              <strong>Account activated for {activated.schoolName}!</strong>
              {activated.schoolCode && (
                <div style={{ marginTop: 6, fontSize: '0.88rem' }}>
                  Your School Access Code: <strong>{activated.schoolCode}</strong>
                </div>
              )}
            </div>

            {activated.showOnboarding && (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
                <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a', marginBottom: 8 }}>
                  School Admin Onboarding Checklist
                </div>
                <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.86rem', color: '#334155', lineHeight: 1.7 }}>
                  <li>Upload your school logo &amp; branding</li>
                  <li>Add your first teacher / bursar</li>
                  <li>Create classes &amp; grades</li>
                  <li>Add students &amp; invite parents</li>
                  <li>Set up the current academic term</li>
                </ul>
              </div>
            )}

            <Link
              to={activated.schoolCode ? `${activated.loginPath}?schoolCode=${encodeURIComponent(activated.schoolCode)}` : activated.loginPath}
              onClick={() => {
                if (activated.schoolCode) {
                  localStorage.setItem('last_school_code', activated.schoolCode.toUpperCase());
                }
              }}
              style={{ display: 'block', textAlign: 'center', padding: '12px 20px', borderRadius: 12, background: '#2563eb', color: '#ffffff', textDecoration: 'none', fontWeight: 800 }}
            >
              Proceed to Login &rarr;
            </Link>
          </div>
        ) : errorMsg ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: 16, color: '#991b1b', fontWeight: 600 }}>
              {errorMsg}
            </div>
            {errorCode === 'INVITE_ALREADY_USED' && (
              <Link
                to={fallbackLoginPath}
                style={{ display: 'block', textAlign: 'center', padding: '11px 18px', borderRadius: 10, background: '#0f172a', color: '#ffffff', textDecoration: 'none', fontWeight: 700 }}
              >
                Login Here
              </Link>
            )}
            <Link to="/" style={{ textAlign: 'center', fontSize: '0.85rem', color: '#2563eb', textDecoration: 'none', fontWeight: 600 }}>
              Back to ACADEX Home
            </Link>
          </div>
        ) : invite ? (
          <form onSubmit={handleActivate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, fontSize: '0.86rem', color: '#334155' }}>
              <div><strong>School:</strong> {invite.schoolName}</div>
              <div><strong>Email:</strong> {invite.email}</div>
              <div><strong>Role:</strong> {invite.role}</div>
            </div>

            {formError && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', padding: '10px 14px', borderRadius: 10, fontSize: '0.84rem', fontWeight: 600 }}>
                {formError}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Set Password *</label>
              <input
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Min 8 chars, 1 capital, 1 number"
                style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.92rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>Confirm Password *</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.92rem' }}
              />
            </div>

            <div style={{ fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: 3, color: '#475569' }}>
              <span style={{ color: hasMinLen ? '#059669' : '#64748b' }}>{hasMinLen ? '✓' : '○'} At least 8 characters</span>
              <span style={{ color: hasCapital ? '#059669' : '#64748b' }}>{hasCapital ? '✓' : '○'} At least 1 uppercase letter</span>
              <span style={{ color: hasNumber ? '#059669' : '#64748b' }}>{hasNumber ? '✓' : '○'} At least 1 number</span>
              <span style={{ color: passwordsMatch ? '#059669' : '#64748b' }}>{passwordsMatch ? '✓' : '○'} Passwords match</span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{ marginTop: 6, padding: '12px 20px', borderRadius: 12, border: 'none', background: '#2563eb', color: '#ffffff', fontWeight: 800, fontSize: '0.95rem', cursor: submitting ? 'not-allowed' : 'pointer' }}
            >
              {submitting ? 'Activating...' : 'Set Password & Activate Account'}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}

