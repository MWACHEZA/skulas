import React, { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import api, { createIdempotencyKey, getFriendlyApiError } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import FiscalReceiptModal, { type FiscalReceiptData } from './FiscalReceiptModal';
import { useToast } from '../../context/ToastContext';
import { Button, FormField, Modal, Select, Textarea } from '../ui';
import { formatCurrency } from '../../utils/currency';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  journalEntryId: string;
  entryNumber?: string;
  originalAmount?: number;
  currency?: string;
  onSuccess?: () => void;
}

const CREDIT_NOTE_REASONS = [
  'Customer return / refund',
  'Billing / pricing error',
  'Duplicate transaction',
  'Incorrect student account debited',
  'Damaged / defective goods',
  'Other',
] as const;

export default function CreditNoteModal({
  isOpen,
  onClose,
  journalEntryId,
  entryNumber,
  originalAmount,
  currency = 'USD',
  onSuccess,
}: Props) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [reason, setReason] = useState<string>(CREDIT_NOTE_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [customReasonError, setCustomReasonError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [receiptData, setReceiptData] = useState<FiscalReceiptData | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIdempotencyKey(createIdempotencyKey());
      setReason(CREDIT_NOTE_REASONS[0]);
      setCustomReason('');
      setCustomReasonError('');
    }
  }, [isOpen, journalEntryId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const finalReason = reason === 'Other' ? customReason.trim() : reason;
    if (reason === 'Other' && finalReason.length < 5) {
      setCustomReasonError('Enter a detailed audit reason (at least 5 characters).');
      return;
    }
    setCustomReasonError('');
    setSubmitting(true);

    try {
      const res = await api.post(
        '/credit-notes',
        {
          originalJournalEntryId: journalEntryId,
          reason: finalReason,
        },
        {
          headers: {
            'X-Idempotency-Key': idempotencyKey,
          },
        }
      );

      const { creditNote, fiscalCreditNote } = res.data;

      setReceiptData({
        schoolName:
          fiscalCreditNote?.schoolName ||
          user?.schoolName ||
          'School Account',
        vatNumber: fiscalCreditNote?.vatNumber || 'N/A',
        receiptNo: creditNote.creditNoteNumber,
        fiscalCode: fiscalCreditNote?.fiscalCode,
        fiscalDayNo: fiscalCreditNote?.fiscalDayNo ?? 1,
        qrCode: fiscalCreditNote?.qrCode,
        deviceSerial: fiscalCreditNote?.deviceSerial || 'VFD-01',
        date: new Date().toLocaleString(),
        paymentMethod: 'REVERSAL / CREDIT NOTE',
        currency: creditNote.currency || currency,
        items: [
          {
            name: `Reversal of ${entryNumber || 'Transaction'}: ${finalReason}`,
            quantity: 1,
            unitPrice: creditNote.totalAmount,
            totalAmount: creditNote.totalAmount,
            taxCode: creditNote.totalVat > 0 ? 'A' : 'E',
          },
        ],
        grossTotal: creditNote.totalAmount,
        vatTotal: creditNote.totalVat,
        isCreditNote: true,
        originalFiscalCode: fiscalCreditNote?.originalFiscalCode,
      });

      showToast('Credit note issued.', 'success');
      setShowReceipt(true);
      if (onSuccess) onSuccess();
    } catch (err: unknown) {
      showToast(getFriendlyApiError(err, 'Failed to issue credit note.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen && !showReceipt}
        onClose={onClose}
        title="Issue credit note reversal"
        description="Immutable GL reversal with optional ZIMRA fiscal credit note"
        maxWidth={480}
        closeOnBackdrop={!submitting}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="acadex-credit-note-form"
              variant="danger"
              loading={submitting}
              loadingText="Posting..."
              leftIcon={<RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />}
            >
              Confirm and post credit note
            </Button>
          </>
        }
      >
        <div
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'flex-start',
            background: 'var(--status-danger-bg, #FEF2F2)',
            border: '1px solid var(--status-danger-border, #FECACA)',
            borderRadius: 'var(--radius-md, 6px)',
            padding: '10px 12px',
            marginBottom: 14,
            fontSize: '0.82rem',
            color: 'var(--status-danger-fg, #B91C1C)',
            lineHeight: 1.45,
          }}
        >
          <AlertTriangle size={16} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <div>
            <strong>Immutable reversal policy:</strong> Posted transactions cannot be deleted.
            Issuing this credit note atomically posts exact opposite GL lines and emits a ZIMRA
            FiscalCreditNote where configured.
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            gap: '6px 12px',
            padding: '10px 12px',
            background: 'var(--bg-subtle, #F8FAFC)',
            border: '1px solid var(--border-default, #E2E8F0)',
            borderRadius: 'var(--radius-md, 6px)',
            marginBottom: 16,
            fontSize: '0.85rem',
          }}
        >
          <span style={{ color: 'var(--text-secondary, #475569)' }}>Original transaction</span>
          <strong style={{ color: 'var(--text-primary, #0F172A)', fontVariantNumeric: 'tabular-nums' }}>
            {entryNumber || journalEntryId}
          </strong>
          {originalAmount !== undefined && (
            <>
              <span style={{ color: 'var(--text-secondary, #475569)' }}>Reversal amount</span>
              <strong style={{ color: 'var(--status-danger-fg, #B91C1C)', fontVariantNumeric: 'tabular-nums' }}>
                {formatCurrency(originalAmount, currency)}
              </strong>
            </>
          )}
        </div>

        <form
          id="acadex-credit-note-form"
          onSubmit={handleSubmit}
          noValidate
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <FormField label="Reason for reversal" htmlFor="credit-note-reason" required>
            <Select
              id="credit-note-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setCustomReasonError('');
              }}
              disabled={submitting}
            >
              {CREDIT_NOTE_REASONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === 'Other' ? 'Other (specify below)' : opt}
                </option>
              ))}
            </Select>
          </FormField>

          {reason === 'Other' && (
            <FormField
              label="Specify audit reason"
              htmlFor="credit-note-custom-reason"
              required
              error={customReasonError}
            >
              <Textarea
                id="credit-note-custom-reason"
                rows={3}
                maxLength={500}
                placeholder="Enter detailed reason for auditor review..."
                value={customReason}
                onChange={(e) => {
                  setCustomReason(e.target.value);
                  if (customReasonError) setCustomReasonError('');
                }}
                hasError={Boolean(customReasonError)}
                disabled={submitting}
              />
            </FormField>
          )}
        </form>
      </Modal>

      {showReceipt && (
        <FiscalReceiptModal
          isOpen={showReceipt}
          onClose={() => {
            setShowReceipt(false);
            onClose();
          }}
          data={receiptData}
        />
      )}
    </>
  );
}
