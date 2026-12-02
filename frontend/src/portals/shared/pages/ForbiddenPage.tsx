import { Link, useNavigate } from 'react-router-dom';

export default function ForbiddenPage() {
  const navigate = useNavigate();

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--surface-page, #f8fafc)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        fontFamily: 'var(--font-sans, Inter, system-ui, sans-serif)',
      }}
    >
      <div
        style={{
          maxWidth: 460,
          width: '100%',
          background: 'var(--surface-card, #ffffff)',
          border: '1px solid var(--border-subtle, #e2e8f0)',
          borderRadius: 'var(--radius-lg, 8px)',
          padding: 32,
          textAlign: 'center',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 48,
            height: 48,
            borderRadius: 6,
            background: 'var(--status-danger-bg, #fef2f2)',
            color: 'var(--status-danger, #b91c1c)',
            fontSize: 20,
            marginBottom: 16,
          }}
        >
          <i className="fas fa-lock" aria-hidden="true" />
        </div>
        <h1 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 600, color: '#0f172a' }}>
          Access restricted
        </h1>
        <p style={{ margin: '0 0 24px', fontSize: 14, color: '#475569', lineHeight: 1.5 }}>
          Your account role does not have permission to view this page. If you believe this is an error, contact your school administrator.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          <button
            type="button"
            onClick={() => navigate(-1)}
            style={{
              height: 36,
              padding: '0 16px',
              borderRadius: 4,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              fontSize: 14,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Go back
          </button>
          <Link
            to="/"
            style={{
              height: 36,
              padding: '0 16px',
              borderRadius: 4,
              background: 'var(--brand, #1d4ed8)',
              color: 'var(--on-brand, #ffffff)',
              fontSize: 14,
              fontWeight: 500,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}

