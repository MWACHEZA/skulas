import React, { useEffect, useState } from 'react';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  loading?: boolean;
  onClear?: () => void;
  width?: string | number;
  className?: string;
  style?: React.CSSProperties;
  autoFocus?: boolean;
  debounceMs?: number;
  maxLength?: number;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder = 'Search records...',
  loading = false,
  onClear,
  width,
  className = '',
  style = {},
  autoFocus = false,
  debounceMs = 300,
  maxLength = 120,
}) => {
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    if (localValue === value) return;
    if (debounceMs <= 0) {
      onChange(localValue);
      return;
    }
    const timer = window.setTimeout(() => {
      onChange(localValue);
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [localValue, value, debounceMs, onChange]);

  const handleClear = () => {
    setLocalValue('');
    onChange('');
    if (onClear) onClear();
  };

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        width: width || '100%',
        minWidth: '220px',
        ...style,
      }}
      className={className}
    >
      <input
        type="search"
        className="portal-input"
        placeholder={placeholder}
        value={localValue}
        maxLength={maxLength}
        aria-label={placeholder}
        onChange={(e) => setLocalValue(e.target.value)}
        autoFocus={autoFocus}
        style={{
          width: '100%',
          paddingLeft: '36px',
          paddingRight: localValue ? '34px' : '12px',
          height: 'var(--control-md, 36px)',
          borderRadius: 'var(--radius-sm, 4px)',
          border: '1px solid var(--border-strong, #cbd5e1)',
          fontSize: 'var(--text-sm, 14px)',
          color: 'var(--ink-primary, #0f172a)',
          backgroundColor: 'var(--surface-card, #ffffff)',
          transition: 'border-color 0.15s ease',
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 12,
          top: '50%',
          transform: 'translateY(-50%)',
          color: 'var(--ink-muted, #64748b)',
          display: 'flex',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        {loading ? (
          <i className="fas fa-spinner fa-spin" style={{ color: 'var(--brand, #1d4ed8)', fontSize: '13px' }} />
        ) : (
          <i className="fas fa-search" style={{ fontSize: '13px' }} />
        )}
      </div>

      {localValue && (
        <button
          type="button"
          onClick={handleClear}
          title="Clear search"
          aria-label="Clear search"
          style={{
            position: 'absolute',
            right: 8,
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'none',
            border: 'none',
            color: 'var(--ink-muted, #64748b)',
            fontSize: '13px',
            cursor: 'pointer',
            padding: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '4px',
          }}
        >
          <i className="fas fa-times" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export default SearchInput;
