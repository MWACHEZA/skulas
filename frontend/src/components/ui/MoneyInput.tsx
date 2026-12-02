import React, { useId } from 'react';
import { FormField } from './FormField';

export interface MoneyInputProps {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  currencyCode?: string;
  min?: number;
  max?: number;
  step?: number;
  allowNegative?: boolean;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  placeholder?: string;
  id?: string;
}

export const MoneyInput: React.FC<MoneyInputProps> = ({
  label,
  value,
  onChange,
  currencyCode = 'USD',
  min = 0,
  max,
  step = 0.01,
  allowNegative = false,
  required = false,
  disabled = false,
  error,
  helperText,
  placeholder = '0.00',
  id,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  const handleChange = (raw: string) => {
    if (!allowNegative && raw.startsWith('-')) return;
    onChange(raw);
  };

  return (
    <FormField label={label} htmlFor={fieldId} required={required} error={error} helperText={helperText}>
      <div className="ax-input-group">
        <span className="ax-input-addon">{currencyCode}</span>
        <input
          id={fieldId}
          type="number"
          inputMode="decimal"
          className="ax-control tabular-nums"
          value={value}
          min={allowNegative ? min : Math.max(0, min)}
          max={max}
          step={step}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          onChange={(e) => handleChange(e.target.value)}
        />
      </div>
    </FormField>
  );
};

export interface PhoneInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  countryCode?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  placeholder?: string;
  id?: string;
}

export const PhoneInput: React.FC<PhoneInputProps> = ({
  label,
  value,
  onChange,
  countryCode = '+263',
  required = false,
  disabled = false,
  error,
  helperText,
  placeholder = '77 123 4567',
  id,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <FormField label={label} htmlFor={fieldId} required={required} error={error} helperText={helperText}>
      <div className="ax-input-group">
        <span className="ax-input-addon">{countryCode}</span>
        <input
          id={fieldId}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          maxLength={20}
          className="ax-control"
          value={value}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9\s-]/g, ''))}
        />
      </div>
    </FormField>
  );
};

