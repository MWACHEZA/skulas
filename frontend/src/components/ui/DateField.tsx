import React, { useId } from 'react';
import { FormField } from './FormField';

export interface DateFieldProps {
  label: string;
  value: string;
  onChange: (isoValue: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  name?: string;
  id?: string;
}

export const DateField: React.FC<DateFieldProps> = ({
  label,
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  error,
  helperText,
  name,
  id,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <FormField label={label} htmlFor={fieldId} required={required} error={error} helperText={helperText}>
      <input
        id={fieldId}
        name={name}
        type="date"
        className="ax-control"
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  );
};

export const DateTimeField: React.FC<DateFieldProps> = ({
  label,
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  error,
  helperText,
  name,
  id,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <FormField label={label} htmlFor={fieldId} required={required} error={error} helperText={helperText}>
      <input
        id={fieldId}
        name={name}
        type="datetime-local"
        className="ax-control"
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  );
};

export const TimeField: React.FC<DateFieldProps> = ({
  label,
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  error,
  helperText,
  name,
  id,
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <FormField label={label} htmlFor={fieldId} required={required} error={error} helperText={helperText}>
      <input
        id={fieldId}
        name={name}
        type="time"
        className="ax-control"
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  );
};

