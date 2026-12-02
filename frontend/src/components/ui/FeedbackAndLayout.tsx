import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ChevronRight, Eye, EyeOff, Inbox, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import type { BadgeTone } from './statusTone';

/* --- Badge (Fixed Semantic Colours) --- */
export interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', children, className = '' }) => (
  <span className={`ax-badge ax-badge-${tone} ${className}`.trim()}>{children}</span>
);

/* --- Card --- */
export interface CardProps {
  title?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({ title, actions, children, className = '', bodyPadding = true }) => (
  <section className={`ax-card ${className}`.trim()}>
    {(title || actions) && (
      <div className="ax-card-header">
        {title && <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: 'var(--ink-primary)' }}>{title}</h2>}
        {actions && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{actions}</div>}
      </div>
    )}
    <div className={bodyPadding ? 'ax-card-body' : undefined}>{children}</div>
  </section>
);

/* --- PageHeader --- */
export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  breadcrumbs,
  primaryAction,
  secondaryActions,
}) => (
  <header className="ax-page-header">
    <div>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="ax-breadcrumbs no-print">
          {breadcrumbs.map((bc, idx) => (
            <React.Fragment key={`${bc.label}-${idx}`}>
              {idx > 0 && <ChevronRight size={12} strokeWidth={1.75} aria-hidden="true" />}
              {bc.to ? (
                <Link to={bc.to} style={{ color: 'var(--ink-muted)', textDecoration: 'none' }}>
                  {bc.label}
                </Link>
              ) : (
                <span style={{ color: 'var(--ink-secondary)', fontWeight: 500 }}>{bc.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}
      <h1 className="ax-page-title">{title}</h1>
      {subtitle && <p className="ax-page-subtitle">{subtitle}</p>}
    </div>
    {(secondaryActions || primaryAction) && (
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {secondaryActions}
        {primaryAction}
      </div>
    )}
  </header>
);

/* --- EmptyState --- */
export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, action, icon }) => (
  <div className="ax-state-box" role="status">
    <div style={{ color: 'var(--ink-muted)' }}>
      {icon || <Inbox size={28} strokeWidth={1.5} aria-hidden="true" />}
    </div>
    <div>
      <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>{title}</h3>
      {description && (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)', maxWidth: 420 }}>{description}</p>
      )}
    </div>
    {action && <div style={{ marginTop: 4 }}>{action}</div>}
  </div>
);

/* --- ErrorState (with Retry) --- */
export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Unable to load records',
  message = 'Check your connection and try again.',
  onRetry,
}) => (
  <div className="ax-state-box" role="alert">
    <div style={{ color: 'var(--status-danger)' }}>
      <AlertCircle size={28} strokeWidth={1.75} aria-hidden="true" />
    </div>
    <div>
      <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>{title}</h3>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)', maxWidth: 440 }}>{message}</p>
    </div>
    {onRetry && (
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
        onClick={onRetry}
      >
        Retry
      </Button>
    )}
  </div>
);

/* --- SensitiveField (Privacy Masking for Minors' IDs / Medical Notes / Balances) --- */
export interface SensitiveFieldProps {
  value?: string | null;
  label?: string;
  maskPreviewLength?: number;
  emptyFallback?: string;
  onReveal?: () => void;
}

export const SensitiveField: React.FC<SensitiveFieldProps> = ({
  value,
  label = 'sensitive value',
  maskPreviewLength = 3,
  emptyFallback = '—',
  onReveal,
}) => {
  const [revealed, setRevealed] = useState(false);

  if (!value) return <span style={{ color: 'var(--ink-muted)' }}>{emptyFallback}</span>;

  const masked =
    value.length <= maskPreviewLength
      ? '••••••'
      : `${'•'.repeat(Math.min(8, Math.max(4, value.length - maskPreviewLength)))}${value.slice(-maskPreviewLength)}`;

  const toggle = () => {
    const next = !revealed;
    setRevealed(next);
    if (next && onReveal) onReveal();
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontVariantNumeric: 'tabular-nums' }}>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}>{revealed ? value : masked}</span>
      <button
        type="button"
        className="ax-btn ax-btn-ghost ax-btn-icon ax-btn-sm no-print"
        aria-label={revealed ? `Hide ${label}` : `Reveal ${label}`}
        title={revealed ? `Hide ${label}` : `Reveal ${label}`}
        onClick={toggle}
      >
        {revealed ? (
          <EyeOff size={14} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>
    </span>
  );
};
