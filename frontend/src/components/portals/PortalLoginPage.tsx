import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock, LogIn } from 'lucide-react';
import api, { getFriendlyApiError } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Button, FormField, Input } from '../ui';
import { createLoginSchema, type LoginFormValues } from '../../schemas/forms';
import PasswordChangeModal from '../shared/PasswordChangeModal';
import TurnstileWidget from '../shared/TurnstileWidget';
import './portal.css';

interface PortalLoginProps {
  portalName: string;
  portalIcon: string;
  roleBadge: string;
  allowedRole: string | string[];
  dashboardPath: string;
  emailPlaceholder?: string;
  registrationPath?: string;
  requireSchoolCode?: boolean;
}

export default function PortalLoginPage({
  portalName,
  portalIcon,
  roleBadge,
  allowedRole,
  dashboardPath,
  emailPlaceholder,
  registrationPath,
  requireSchoolCode,
}: PortalLoginProps) {
  const needsSchoolCode =
    requireSchoolCode ??
    (allowedRole !== 'SUPER_ADMIN' && allowedRole !== 'PARENT' && allowedRole !== 'SUPPLIER');

  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [isSchoolLocked, setIsSchoolLocked] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pendingAuth, setPendingAuth] = useState<{
    token: string;
    user: Record<string, unknown>;
  } | null>(null);
  const [requiresTurnstile, setRequiresTurnstile] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const schema = useMemo(() => createLoginSchema(needsSchoolCode), [needsSchoolCode]);

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      schoolCode: '',
      email: '',
      password: '',
    },
  });

  const watchedSchoolCode = useWatch({ control, name: 'schoolCode' }) || '';
  const watchedEmail = useWatch({ control, name: 'email' }) || '';

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlSchoolCode = params.get('schoolCode') || params.get('school') || params.get('code');
    if (urlSchoolCode) {
      const codeUpper = urlSchoolCode.trim().toUpperCase();
      setValue('schoolCode', codeUpper, { shouldValidate: false });
      setIsSchoolLocked(true);
      localStorage.setItem('last_school_code', codeUpper);
    } else {
      const stored = localStorage.getItem('last_school_code');
      if (stored) {
        setValue('schoolCode', stored.trim().toUpperCase(), { shouldValidate: false });
        setIsSchoolLocked(true);
      }
    }
  }, [setValue]);

  const backCode = (
    watchedSchoolCode ||
    localStorage.getItem('last_school_code') ||
    ''
  )
    .trim()
    .toUpperCase();
  const backPath = backCode ? `/school/${backCode}` : '/';

  const finalizeLogin = (data: { token: string; user: Record<string, unknown> }) => {
    login(data.token, { ...data.user } as never);
    showToast('Signed in.', 'success');
    navigate(dashboardPath);
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerError('');
    if (requiresTurnstile && !turnstileToken) {
      const msg = 'Complete the security verification challenge before signing in.';
      setServerError(msg);
      showToast(msg, 'warning');
      return;
    }

    const normalizedCode = (values.schoolCode ?? '').trim().toUpperCase();
    if (needsSchoolCode && normalizedCode && !isSchoolLocked) {
      localStorage.setItem('last_school_code', normalizedCode);
    }

    setLoading(true);
    try {
      const { data } = await api.post('/api/auth/login', {
        email: values.email.trim().toLowerCase(),
        password: values.password,
        ...(needsSchoolCode ? { schoolCode: normalizedCode } : {}),
        ...(requiresTurnstile ? { turnstileToken } : {}),
      });

      const roles = Array.isArray(allowedRole) ? allowedRole : [allowedRole];
      if (!roles.includes(data.user.role)) {
        // Revoke the HttpOnly cookie just issued by /api/auth/login so wrong-portal login leaves no active session
        await api.post('/api/auth/logout').catch(() => {});
        const msg = `This portal is for ${roleBadge} accounts only.`;
        setServerError(msg);
        showToast(msg, 'warning');
        return;
      }

      if (data.user.mustChangePassword) {
        setPendingAuth(data);
        setShowPasswordModal(true);
        return;
      }

      finalizeLogin(data);
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { data?: { error?: string; requiresTurnstile?: boolean } };
      };
      if (axiosErr.response?.data?.requiresTurnstile) {
        setRequiresTurnstile(true);
        setTurnstileToken('');
        setTurnstileResetKey((k) => k + 1);
      } else if (requiresTurnstile) {
        setTurnstileToken('');
        setTurnstileResetKey((k) => k + 1);
      }
      const msg = getFriendlyApiError(
        err,
        'Sign-in failed. Check your credentials and connection.'
      );
      setServerError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const schoolCodeField = register('schoolCode', {
    onChange: (e) => {
      if (isSchoolLocked) return;
      const val = String(e.target.value || '');
      if (val.trim()) {
        localStorage.setItem('last_school_code', val.trim().toUpperCase());
      }
    },
  });

  return (
    <div className="portal-login-bg">
      <div className="portal-login-card">
        <div className="portal-login-header">
          <div className="portal-login-header-icon">
            <i className={portalIcon} aria-hidden="true"></i>
          </div>
          <h1>{portalName}</h1>
          <p>Sign in to access your portal</p>
          <div className="portal-login-badge">
            <i className={portalIcon} aria-hidden="true"></i> {roleBadge} access
          </div>
        </div>

        <div className="portal-login-body">
          {serverError && (
            <div className="portal-alert error" role="alert" aria-live="assertive">
              <AlertCircle size={16} strokeWidth={1.75} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            {needsSchoolCode && (
              <div style={{ marginBottom: 14 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 4,
                  }}
                >
                  <label className="ax-label" htmlFor="schoolCode" style={{ margin: 0 }}>
                    School access code
                    <span className="ax-required" aria-hidden="true">
                      *
                    </span>
                  </label>
                  {isSchoolLocked && (
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: 'var(--status-success-fg, #047857)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Lock size={12} strokeWidth={2} aria-hidden="true" />
                      Verified link
                    </span>
                  )}
                </div>
                <Input
                  id="schoolCode"
                  type="text"
                  placeholder="e.g. AX-EMBAKWE"
                  maxLength={32}
                  autoComplete="organization"
                  readOnly={isSchoolLocked}
                  disabled={isSchoolLocked}
                  hasError={Boolean(errors.schoolCode)}
                  style={{
                    textTransform: 'uppercase',
                    ...(isSchoolLocked
                      ? {
                          background: 'var(--bg-subtle, #F8FAFC)',
                          color: 'var(--text-secondary, #475569)',
                          cursor: 'not-allowed',
                          fontWeight: 600,
                        }
                      : {}),
                  }}
                  {...schoolCodeField}
                />
                {errors.schoolCode?.message && (
                  <span role="alert" className="ax-error-text" style={{ display: 'block', marginTop: 4 }}>
                    {errors.schoolCode.message}
                  </span>
                )}
              </div>
            )}

            <div style={{ marginBottom: 14 }}>
              <FormField
                label="Email address"
                htmlFor="email"
                required
                error={errors.email?.message}
              >
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder={emailPlaceholder || 'name@school.ac.zw'}
                  hasError={Boolean(errors.email)}
                  {...register('email')}
                />
              </FormField>
            </div>

            <div style={{ marginBottom: 16 }}>
              <FormField
                label="Password"
                htmlFor="password"
                required
                error={errors.password?.message}
              >
                <div style={{ position: 'relative' }}>
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    maxLength={128}
                    placeholder="Enter your password"
                    hasError={Boolean(errors.password)}
                    style={{ paddingRight: 40 }}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 6,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      padding: 6,
                      cursor: 'pointer',
                      color: 'var(--text-muted, #64748B)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 4,
                    }}
                  >
                    {showPassword ? (
                      <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </FormField>
            </div>

            {requiresTurnstile && (
              <div style={{ marginBottom: 14 }}>
                <TurnstileWidget
                  onVerify={setTurnstileToken}
                  resetKey={turnstileResetKey}
                />
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              loadingText="Signing in..."
              leftIcon={<LogIn size={16} strokeWidth={1.75} aria-hidden="true" />}
              style={{ width: '100%' }}
            >
              Sign in
            </Button>
          </form>
        </div>

        <div className="portal-login-footer">
          {registrationPath && (
            <p style={{ marginBottom: 12, fontSize: '0.85rem' }}>
              Need an account?{' '}
              <Link
                to={`${registrationPath}${backCode ? `?school=${backCode}` : ''}`}
                style={{
                  color: 'var(--brand, var(--portal-primary))',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                Register
              </Link>
            </p>
          )}
          <Link
            to={backPath}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            Back to school website
          </Link>
        </div>
      </div>

      <PasswordChangeModal
        isOpen={showPasswordModal}
        userEmail={watchedEmail}
        token={pendingAuth?.token}
        onCancel={() => {
          setShowPasswordModal(false);
          setPendingAuth(null);
        }}
        onSuccess={() => {
          setShowPasswordModal(false);
          setPendingAuth(null);
          setValue('password', '');
          setServerError('');
          showToast('Password updated. Sign in with your new password.', 'success');
        }}
      />
    </div>
  );
}
