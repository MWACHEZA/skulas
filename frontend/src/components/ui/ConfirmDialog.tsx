import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { FormField, Textarea } from './FormField';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void | Promise<void>;
  title: string;
  recordName: string;
  consequence: string;
  confirmLabel?: string;
  cancelLabel?: string;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  loading?: boolean;
  variant?: 'danger' | 'primary';
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  recordName,
  consequence,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  requireReason = false,
  reasonLabel = 'Reason for this action',
  reasonPlaceholder = 'Enter a brief audit reason...',
  loading = false,
  variant = 'danger',
}) => {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  const handleClose = () => {
    setReason('');
    setReasonError('');
    onClose();
  };

  const handleConfirm = async () => {
    if (requireReason && reason.trim().length < 5) {
      setReasonError('Please enter a reason (at least 5 characters) for the audit log.');
      return;
    }
    setReasonError('');
    await onConfirm(requireReason ? reason.trim() : undefined);
    setReason('');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      maxWidth={460}
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            onClick={handleConfirm}
            loading={loading}
            disabled={requireReason && reason.trim().length < 5}
            disabledReason={requireReason ? 'Enter a reason before confirming' : undefined}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 6,
            background: variant === 'danger' ? 'var(--status-danger-bg)' : 'var(--brand-subtle)',
            color: variant === 'danger' ? 'var(--status-danger)' : 'var(--brand)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <AlertTriangle size={18} strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div style={{ flex: 1 }}>
          <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--ink-primary)', fontWeight: 500 }}>
            Record: <strong>{recordName}</strong>
          </p>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
            {consequence}
          </p>
        </div>
      </div>

      {requireReason && (
        <div style={{ marginTop: 16 }}>
          <FormField label={reasonLabel} required error={reasonError || undefined}>
            <Textarea
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError) setReasonError('');
              }}
              placeholder={reasonPlaceholder}
              rows={3}
              maxLength={500}
              hasError={Boolean(reasonError)}
            />
          </FormField>
        </div>
      )}
    </Modal>
  );
};

export default ConfirmDialog;

