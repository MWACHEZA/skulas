import React, { useId } from 'react';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  helperText?: string;
  children: React.ReactNode;
  className?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  htmlFor,
  required = false,
  error,
  helperText,
  children,
  className = '',
}) => {
  const autoId = useId();
  const fieldId = htmlFor || autoId;
  const errorId = `${fieldId}-error`;
  const helperId = `${fieldId}-helper`;

  return (
    <div className={`ax-field ${className}`.trim()}>
      <label className="ax-label" htmlFor={fieldId}>
        {label}
        {required && (
          <span className="ax-required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <span id={errorId} role="alert" className="ax-error-text">
          {error}
        </span>
      ) : helperText ? (
        <span id={helperId} className="ax-helper">
          {helperText}
        </span>
      ) : null}
    </div>
  );
};

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ hasError = false, className = '', maxLength = 255, ...rest }, ref) => (
    <input
      ref={ref}
      maxLength={maxLength}
      aria-invalid={hasError || undefined}
      className={`ax-control ${className}`.trim()}
      {...rest}
    />
  )
);
Input.displayName = 'Input';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ hasError = false, className = '', children, ...rest }, ref) => (
    <select
      ref={ref}
      aria-invalid={hasError || undefined}
      className={`ax-control ${className}`.trim()}
      {...rest}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ hasError = false, className = '', maxLength = 2000, ...rest }, ref) => (
    <textarea
      ref={ref}
      maxLength={maxLength}
      aria-invalid={hasError || undefined}
      className={`ax-control ax-textarea ${className}`.trim()}
      {...rest}
    />
  )
);
Textarea.displayName = 'Textarea';

