import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import PasswordChangeModal from '../../../components/shared/PasswordChangeModal';
import TurnstileWidget from '../../../components/shared/TurnstileWidget';
import '../../../components/portals/portal.css';

export default function StudentLogin() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ schoolCode: '', email: '', password: '' });
  const [isSchoolLocked, setIsSchoolLocked] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlSchoolCode = params.get('school') || params.get('code');
    if (urlSchoolCode) {
      const codeUpper = urlSchoolCode.trim().toUpperCase();
      setForm(f => ({ ...f, schoolCode: codeUpper }));
      setIsSchoolLocked(true);
      localStorage.setItem('last_school_code', codeUpper);
    } else {
      const stored = localStorage.getItem('last_school_code');
      if (stored) {
        setForm(f => ({ ...f, schoolCode: stored.trim().toUpperCase() }));
        setIsSchoolLocked(true);
      }
    }
  }, []);
  const [loading, setLoading] = useState(false);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pendingAuth, setPendingAuth] = useState<{ token: string; user: Record<string, unknown> } | null>(null);
  const [requiresTurnstile, setRequiresTurnstile] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (requiresTurnstile && !turnstileToken) {
      const msg = 'Please complete the security verification challenge.';
      setError(msg);
      showToast(msg, 'warning');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/api/auth/login', {
        email: form.email.trim().toLowerCase(),
        password: form.password,
        schoolCode: form.schoolCode.trim().toUpperCase(),
        ...(requiresTurnstile ? { turnstileToken } : {}),
      });

      if (data.user.role !== 'STUDENT') {
        const msg = 'This portal is for students only.';
        setError(msg);
        showToast(msg, 'warning');
        return;
      }

      if (data.user.mustChangePassword) {
        // Store auth data but don't finalize session yet
        setPendingAuth(data);
        setShowPasswordModal(true);
        return;
      }

      finalizeLogin(data);
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: string; requiresTurnstile?: boolean } } };
      if (axiosErr.response?.data?.requiresTurnstile) {
        setRequiresTurnstile(true);
        setTurnstileToken('');
        setTurnstileResetKey(k => k + 1);
      } else if (requiresTurnstile) {
        setTurnstileToken('');
        setTurnstileResetKey(k => k + 1);
      }
      const msg = axiosErr.response?.data?.error || "We couldn't reach the server. Please check your internet connection and try again.";
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const finalizeLogin = (data: { token: string; user: Record<string, unknown> }) => {
    login(data.token, { ...data.user } as never);
    showToast('Login successful! Welcome to your student dashboard.', 'success');
    navigate('/student/dashboard');
  };

  return (
    <div className="portal-login-bg">
      <div className="portal-login-card">
        <div className="portal-login-header">
          <div className="portal-login-header-icon">
            <i className="fas fa-graduation-cap"></i>
          </div>
          <h1>Student Portal</h1>
          <p>Sign in to access your academic dashboard</p>
          <div className="portal-login-badge">
            <i className="fas fa-graduation-cap"></i> Student Access
          </div>
        </div>

        <div className="portal-login-body">
          {error && (
            <div className="portal-alert error">
              <i className="fas fa-exclamation-circle"></i> {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="portal-form-group">
              <label htmlFor="schoolCode" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>School Access Code</span>
                {isSchoolLocked && (
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#059669', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <i className="fas fa-lock"></i> Verified Link
                  </span>
                )}
              </label>
              <div className="portal-input-wrap">
                <input
                  id="schoolCode"
                  type="text"
                  placeholder="e.g. AX-EMBAKWE"
                  value={form.schoolCode}
                  onChange={e => { if (!isSchoolLocked) setForm(f => ({ ...f, schoolCode: e.target.value })); }}
                  readOnly={isSchoolLocked}
                  disabled={isSchoolLocked}
                  required
                  style={{
                    textTransform: 'uppercase',
                    ...(isSchoolLocked ? { background: '#f1f5f9', color: '#475569', cursor: 'not-allowed', fontWeight: 700 } : {})
                  }}
                />
                <i className={`fas ${isSchoolLocked ? 'fa-lock' : 'fa-school'}`}></i>
              </div>
            </div>

            <div className="portal-form-group">
              <label htmlFor="email">Email Address</label>
              <div className="portal-input-wrap">
                <input
                  id="email"
                  type="email"
                  placeholder="your.email@student.embakwe.edu.zw"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  required
                />
                <i className="fas fa-envelope"></i>
              </div>
            </div>

            <div className="portal-form-group">
              <label htmlFor="password">Password</label>
              <div className="portal-input-wrap">
                <input
                  id="password"
                  type="password"
                  placeholder="••••••••"
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                  required
                />
                <i className="fas fa-lock"></i>
              </div>
            </div>

            {requiresTurnstile && (
              <TurnstileWidget
                onVerify={setTurnstileToken}
                resetKey={turnstileResetKey}
              />
            )}

            <button type="submit" className="portal-login-btn" disabled={loading}>
              {loading ? <><i className="fas fa-spinner fa-spin"></i> Signing in...</> : <><i className="fas fa-sign-in-alt"></i> Sign In</>}
            </button>
          </form>
        </div>

        <div className="portal-login-footer">
          <Link to="/"><i className="fas fa-arrow-left"></i> Back to School Website</Link>
        </div>
      </div>

      <PasswordChangeModal
        isOpen={showPasswordModal}
        userEmail={form.email}
        token={pendingAuth?.token}
        onCancel={() => {
          setShowPasswordModal(false);
          setPendingAuth(null);
        }}
        onSuccess={() => {
          setShowPasswordModal(false);
          setPendingAuth(null);
          setForm(f => ({ ...f, password: '' }));
          setError('');
          showToast('Password updated successfully. Please sign in with your new password.', 'success');
        }}
      />
    </div>
  );
}
