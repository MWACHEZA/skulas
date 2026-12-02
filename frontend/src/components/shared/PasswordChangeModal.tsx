import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Info, Shield } from 'lucide-react';
import api, { getFriendlyApiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Button, FormField, Input, Modal } from '../ui';
import { changePasswordSchema, type ChangePasswordFormValues } from '../../schemas/forms';

interface PasswordChangeModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onCancel: () => void;
  userEmail: string;
  token?: string; // Optional token for pre-login password changes
}

const PasswordChangeModal: React.FC<PasswordChangeModalProps> = ({
  isOpen,
  onSuccess,
  onCancel,
  userEmail,
  token,
}) => {
  const [loading, setLoading] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const { showToast } = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      oldPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    if (!isOpen) {
      reset();
      setShowOld(false);
      setShowNew(false);
      setShowConfirm(false);
    }
  }, [isOpen, reset]);

  const onSubmit = async (values: ChangePasswordFormValues) => {
    setLoading(true);
    try {
      await api.post(
        '/api/auth/change-password',
        {
          oldPassword: values.oldPassword,
          newPassword: values.newPassword,
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      reset();
      onSuccess();
    } catch (err: unknown) {
      showToast(getFriendlyApiError(err, 'Unable to update password.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleBtnStyle: React.CSSProperties = {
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
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title="Update your password"
      description="Mandatory password change required before continuing"
      maxWidth={460}
      closeOnBackdrop={false}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="acadex-password-change-form"
            variant="primary"
            loading={loading}
            loadingText="Updating..."
          >
            Save password
          </Button>
        </>
      }
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 12px',
          background: 'var(--bg-subtle, #F8FAFC)',
          border: '1px solid var(--border-default, #E2E8F0)',
          borderRadius: 'var(--radius-md, 6px)',
          marginBottom: 14,
          fontSize: '0.85rem',
        }}
      >
        <Shield size={16} strokeWidth={1.75} style={{ color: 'var(--brand, #0056B3)', flexShrink: 0 }} aria-hidden="true" />
        <div style={{ minWidth: 0 }}>
          <span style={{ color: 'var(--text-secondary, #475569)' }}>Account: </span>
          <strong style={{ color: 'var(--text-primary, #0F172A)', wordBreak: 'break-all' }}>
            {userEmail}
          </strong>
        </div>
      </div>

      <p style={{ margin: '0 0 16px', fontSize: '0.85rem', color: 'var(--text-secondary, #475569)', lineHeight: 1.5 }}>
        Your account requires a new password because you are using a temporary password or your password has expired.
      </p>

      <form
        id="acadex-password-change-form"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <FormField
          label="Current password"
          htmlFor="oldPassword"
          required
          error={errors.oldPassword?.message}
        >
          <div style={{ position: 'relative' }}>
            <Input
              id="oldPassword"
              type={showOld ? 'text' : 'password'}
              autoComplete="current-password"
              maxLength={128}
              placeholder="Enter current password"
              hasError={Boolean(errors.oldPassword)}
              style={{ paddingRight: 40 }}
              {...register('oldPassword')}
            />
            <button
              type="button"
              onClick={() => setShowOld((p) => !p)}
              aria-label={showOld ? 'Hide current password' : 'Show current password'}
              style={toggleBtnStyle}
            >
              {showOld ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
            </button>
          </div>
        </FormField>

        <FormField
          label="New password"
          htmlFor="newPassword"
          required
          error={errors.newPassword?.message}
        >
          <div style={{ position: 'relative' }}>
            <Input
              id="newPassword"
              type={showNew ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={128}
              placeholder="At least 8 characters with letters, numbers & symbol"
              hasError={Boolean(errors.newPassword)}
              aria-describedby="pwd-requirements-info"
              style={{ paddingRight: 40 }}
              {...register('newPassword')}
            />
            <button
              type="button"
              onClick={() => setShowNew((p) => !p)}
              aria-label={showNew ? 'Hide new password' : 'Show new password'}
              style={toggleBtnStyle}
            >
              {showNew ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
            </button>
          </div>
        </FormField>

        <FormField
          label="Confirm new password"
          htmlFor="confirmPassword"
          required
          error={errors.confirmPassword?.message}
        >
          <div style={{ position: 'relative' }}>
            <Input
              id="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={128}
              placeholder="Re-enter new password"
              hasError={Boolean(errors.confirmPassword)}
              style={{ paddingRight: 40 }}
              {...register('confirmPassword')}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((p) => !p)}
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              style={toggleBtnStyle}
            >
              {showConfirm ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
            </button>
          </div>
        </FormField>

        <div
          id="pwd-requirements-info"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            background: 'var(--status-info-bg, #EFF6FF)',
            color: 'var(--status-info-fg, #1D4ED8)',
            border: '1px solid var(--status-info-border, #BFDBFE)',
            padding: '10px 12px',
            borderRadius: 'var(--radius-md, 6px)',
            fontSize: '0.78rem',
            lineHeight: 1.45,
          }}
        >
          <Info size={14} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>
            Must be at least 8 characters and include uppercase, lowercase, a number, and a symbol.
          </span>
        </div>
      </form>
    </Modal>
  );
};

export default PasswordChangeModal;
