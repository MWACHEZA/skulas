import React from 'react';
import { Link } from 'react-router-dom';

export interface PolicyConsentCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  required?: boolean;
  disabled?: boolean;
  isMinor?: boolean;
  parentalConsentChecked?: boolean;
  onParentalConsentChange?: (checked: boolean) => void;
  parentName?: string;
  onParentNameChange?: (name: string) => void;
  customTermsText?: React.ReactNode;
  error?: string;
  style?: React.CSSProperties;
}

export const PolicyConsentCheckbox: React.FC<PolicyConsentCheckboxProps> = ({
  checked,
  onChange,
  required = true,
  disabled = false,
  isMinor = false,
  parentalConsentChecked = false,
  onParentalConsentChange,
  parentName = '',
  onParentNameChange,
  customTermsText,
  error,
  style
}) => {
  return (
    <div
      style={{
        marginTop: '1.25rem',
        marginBottom: '1.25rem',
        padding: '16px',
        backgroundColor: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '10px',
        ...style
      }}
    >
      {/* Minor / Parental Consent Section */}
      {isMinor && (
        <div
          style={{
            marginBottom: '14px',
            paddingBottom: '14px',
            borderBottom: '1px solid #e2e8f0'
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.85rem',
              fontWeight: 700,
              color: '#d97706',
              marginBottom: '8px'
            }}
          >
            <i className="fas fa-user-shield" />
            <span>Parental / Legal Guardian Consent Required (Applicant under 18)</span>
          </div>

          {onParentNameChange && (
            <div style={{ marginBottom: '10px' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#475569',
                  marginBottom: '4px'
                }}
              >
                Parent / Legal Guardian Full Name *
              </label>
              <input
                type="text"
                value={parentName}
                onChange={(e) => onParentNameChange(e.target.value)}
                placeholder="e.g. Tendai Moyo"
                disabled={disabled}
                required={isMinor}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.875rem'
                }}
              />
            </div>
          )}

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              cursor: disabled ? 'not-allowed' : 'pointer',
              fontSize: '0.85rem',
              color: '#334155',
              lineHeight: 1.45
            }}
          >
            <input
              type="checkbox"
              checked={parentalConsentChecked}
              onChange={(e) => onParentalConsentChange && onParentalConsentChange(e.target.checked)}
              disabled={disabled}
              required={isMinor}
              style={{
                marginTop: '3px',
                width: '16px',
                height: '16px',
                accentColor: '#2563eb',
                cursor: disabled ? 'not-allowed' : 'pointer'
              }}
            />
            <span>
              <strong>Parental Authorization:</strong> I confirm that my parent or legal guardian has reviewed and consented to this registration, school records processing, and account creation in accordance with child data protection regulations.
            </span>
          </label>
        </div>
      )}

      {/* Primary Terms & Privacy Acceptance */}
      <label
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '10px',
          cursor: disabled ? 'not-allowed' : 'pointer',
          fontSize: '0.875rem',
          color: '#334155',
          lineHeight: 1.45
        }}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          disabled={disabled}
          required={required}
          style={{
            marginTop: '3px',
            width: '16px',
            height: '16px',
            accentColor: '#2563eb',
            cursor: disabled ? 'not-allowed' : 'pointer'
          }}
        />
        <span>
          {customTermsText || (
            <>
              I confirm that I have read, understood, and agree to the{' '}
              <Link
                to="/terms"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#2563eb', textDecoration: 'underline', fontWeight: 600 }}
              >
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link
                to="/privacy-policy"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#2563eb', textDecoration: 'underline', fontWeight: 600 }}
              >
                Privacy Policy
              </Link>
              , including statutory educational data processing and system access rules.
            </>
          )}
        </span>
      </label>

      {error && (
        <div
          style={{
            marginTop: '8px',
            fontSize: '0.8rem',
            color: '#dc2626',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <i className="fas fa-exclamation-circle" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

export default PolicyConsentCheckbox;

