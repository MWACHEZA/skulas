import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingText?: string;
  disabledReason?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingText,
  disabled,
  disabledReason,
  leftIcon,
  rightIcon,
  type = 'button',
  className = '',
  title,
  children,
  ...rest
}) => {
  const isDisabled = Boolean(disabled || loading);
  const variantClass = variant === 'icon' ? 'ax-btn-ghost ax-btn-icon' : `ax-btn-${variant}`;
  const computedTitle = isDisabled && disabledReason ? disabledReason : title;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      title={computedTitle}
      className={`ax-btn ${variantClass} ax-btn-${size} ${className}`.trim()}
      {...rest}
    >
      {loading ? (
        <Loader2 size={15} strokeWidth={1.75} className="ax-spin" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {loading && loadingText ? loadingText : children}
      {!loading && rightIcon}
    </button>
  );
};

export default Button;

