import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import api, { BASE_URL } from '../../../lib/api';
import { exportToPdf } from '../../../utils/exportService';
import { formatCurrency } from '../../../utils/currency';
import { formatDate } from '../../../utils/dateFormat';
import axios from 'axios';
import TabbedPage, { type TabItem } from '../../../components/portals/shared/TabbedPage';
import EmptyState from '../../../components/shared/EmptyState';
import { Pagination, usePagination, PaginatedTable, PaynowCheckoutModal, ReceiptModal } from '../../../components/shared';

// ── TYPES ──

interface InvoiceLineItem {
  id?: string;
  name: string;
  description?: string;
  amount: number;
  paid?: number;
  balance?: number;
}

interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  description: string;
  amount: number;
  paid: number;
  balance: number;
  dueDate: string;
  status: 'paid' | 'partial' | 'unpaid' | 'overdue';
  term?: string;
  year?: number;
  createdAt: string;
  items?: InvoiceLineItem[];
}

interface ReceiptItem {
  id: string;
  receiptNumber: string;
  date: string;
  amount: number;
  paymentMode: string;
  description: string;
  status: 'Verified' | 'Pending Verification';
  isPending: boolean;
  createdAt: string;
}

interface StatementEntry {
  id: string;
  date: string;
  invoiceNumber?: string;
  description: string;
  items?: Array<{ id?: string; name: string; amount: number }>;
  debit: number;
  credit: number;
  runningBalance: number;
}

interface MilestoneItem {
  id: string;
  title: string;
  amount: number;
  dueDate: string;
  status: 'PAID' | 'DUE' | 'OVERDUE';
  paidDate?: string | null;
}

interface ActivePaymentPlan {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAID' | 'OVERDUE';
  amount: number;
  dueDate: string;
  notes: string;
  createdAt: string;
  progressPct: number;
  totalPaidOnPlan: number;
  milestones: MilestoneItem[];
}

interface FeeCategoryItem {
  name: string;
  billed: number;
  paid: number;
  balance: number;
}

interface FeeSummaryData {
  student: {
    id: string;
    name: string;
    studentId: string;
    className: string;
    schoolName: string;
    schoolCode?: string;
    schoolLogo?: string | null;
    schoolAddress?: string;
    schoolPhone?: string;
    schoolEmail?: string;
    schoolMotto?: string;
    primaryColor?: string;
    bursarName?: string;
  };
  currency: string;
  currencySymbol: string;
  altCurrency: string;
  altCurrencySymbol: string;
  exchangeRate: number;
  bankingDetails: {
    bankName: string;
    accountName: string;
    accountNumberUsd: string;
    accountNumberZig: string;
    branchCode: string;
    ecocashMerchantCode: string;
  };
  totals: {
    totalBilled: number;
    totalPaid: number;
    totalBalanceDue: number;
    zigBalanceDue: number;
  };
  dueDateWarning: {
    severity: 'green' | 'amber' | 'red';
    text: string;
    earliestDueDate: string | null;
    daysRemaining: number | null;
  };
  categories: FeeCategoryItem[];
  invoices: InvoiceItem[];
  receipts: ReceiptItem[];
  statement: StatementEntry[];
  activePaymentPlan: ActivePaymentPlan | null;
}

export default function ParentFees() {
  const { user, activeEntity } = useAuth();
  const currentChild = activeEntity || user?.linkedEntities?.[0];
  const { showToast } = useToast();
  const [, setSearchParams] = useSearchParams();

  const [data, setData] = useState<FeeSummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  // Sub-toggle for Tab 2
  const [tab2View, setTab2View] = useState<'invoices' | 'receipts'>('invoices');

  // Modals state
  const [showPayModal, setShowPayModal] = useState(false);
  const [payTargetAmount, setPayTargetAmount] = useState<string>('');

  const [showZigModal, setShowZigModal] = useState(false);
  const [zigRefNumber, setZigRefNumber] = useState('');
  const [isSubmittingZigRef, setIsSubmittingZigRef] = useState(false);

  const [showProofModal, setShowProofModal] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofAmount, setProofAmount] = useState('');
  const [proofMethod, setProofMethod] = useState('Instant Bank Transfer');
  const [proofRef, setProofRef] = useState('');
  const [proofNotes, setProofNotes] = useState('');
  const [isUploadingProof, setIsUploadingProof] = useState(false);

  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptItem | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const invoiceDocRef = useRef<HTMLDivElement | null>(null);

  const handleDownloadInvoicePdf = async () => {
    if (!selectedInvoice) return;
    setIsDownloadingPdf(true);
    try {
      const safeStudentName = (data?.student.name || 'Student').replace(/[^a-zA-Z0-9_-]/g, '_');
      const lineItems = (selectedInvoice.items && selectedInvoice.items.length > 0)
        ? selectedInvoice.items
        : [{ name: selectedInvoice.description || 'School Fees', amount: selectedInvoice.amount, paid: selectedInvoice.paid, balance: selectedInvoice.balance }];

      await exportToPdf({
        filename: `Invoice_${selectedInvoice.invoiceNumber}_${safeStudentName}`,
        title: `Official Fee Invoice — ${selectedInvoice.invoiceNumber}`,
        subtitle: `Student: ${data?.student.name || 'Student'} (${data?.student.studentId || ''}) | Due: ${formatDate(selectedInvoice.dueDate)} | Status: ${selectedInvoice.status.toUpperCase()}`,
        schoolName: data?.student.schoolName || user?.schoolName || 'School Institution',
        columns: [
          { header: 'Fee Item', key: 'name' },
          { header: 'Description', key: 'description' },
          { header: 'Billed', key: 'amount', formatter: (v) => formatCurrency(Number(v || 0)) },
          { header: 'Paid', key: 'paid', formatter: (v) => formatCurrency(Number(v || 0)) },
          { header: 'Balance', key: 'balance', formatter: (v) => formatCurrency(Number(v || 0)) },
        ],
        data: [
          ...lineItems,
          {
            name: 'TOTAL',
            description: `Invoice ${selectedInvoice.invoiceNumber}`,
            amount: selectedInvoice.amount,
            paid: selectedInvoice.paid,
            balance: selectedInvoice.balance,
          },
        ],
      });
      showToast(`Downloaded official invoice ${selectedInvoice.invoiceNumber}`, 'success');
    } catch (err) {
      console.error('Error generating invoice PDF:', err);
      showToast('Unable to generate PDF directly, opening print dialog instead.', 'warning');
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // Apply Plan Modal
  const [showApplyPlanModal, setShowApplyPlanModal] = useState(false);
  const [planAmount, setPlanAmount] = useState('');
  const [planDueDate, setPlanDueDate] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false);

  // Fetch summary
  const fetchSummary = useCallback(async () => {
    const studentId = currentChild?.id;
    if (!studentId) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/fees/parent-summary?studentId=${studentId}`);
      setData(res.data);
    } catch (err) {
      console.error('Error fetching parent fees summary:', err);
      showToast('Unable to load fees summary. Please check your connection.', 'error');
    } finally {
      setLoading(false);
    }
  }, [currentChild?.id, showToast]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  // Handlers
  const handleOpenPayModal = (amount?: number) => {
    const defaultAmt = amount ?? data?.totals.totalBalanceDue ?? 100;
    setPayTargetAmount(defaultAmt > 0 ? defaultAmt.toFixed(2) : '100.00');
    setShowPayModal(true);
  };


  const handleSubmitZigTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!zigRefNumber.trim()) {
      return showToast('Please enter your ZiG bank transfer reference number', 'warning');
    }
    setIsSubmittingZigRef(true);
    setTimeout(async () => {
      try {
        await api.post('/api/fees/upload-proof', {
          studentId: activeEntity?.id,
          amount: data?.totals.totalBalanceDue || 0,
          paymentMode: 'ZiG Bank Transfer',
          reference: zigRefNumber,
          notes: `ZiG transfer at rate ${data?.exchangeRate} ZiG/USD`
        });
        showToast('ZiG transfer reference submitted for Bursar reconciliation! Balance will update upon verification.', 'success');
        setShowZigModal(false);
        setZigRefNumber('');
        fetchSummary();
      } catch {
        showToast('Failed to submit ZiG transfer reference', 'error');
      } finally {
        setIsSubmittingZigRef(false);
      }
    }, 1000);
  };

  const handleUploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofAmount || parseFloat(proofAmount) <= 0) {
      return showToast('Please enter a valid amount paid', 'warning');
    }
    if (!proofRef.trim()) {
      return showToast('Please enter the bank/mobile transaction reference', 'warning');
    }

    setIsUploadingProof(true);
    try {
      const formData = new FormData();
      formData.append('studentId', activeEntity?.id || '');
      formData.append('amount', proofAmount);
      formData.append('paymentMode', proofMethod);
      formData.append('reference', proofRef);
      formData.append('notes', proofNotes);
      if (proofFile) {
        formData.append('document', proofFile);
      }

      await api.post('/api/fees/upload-proof', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      showToast('Proof of payment submitted! The Bursar will verify and update your balance.', 'success');
      setShowProofModal(false);
      setProofFile(null);
      setProofAmount('');
      setProofRef('');
      setProofNotes('');
      fetchSummary();
    } catch (err) {
      const errorMsg = axios.isAxiosError(err) ? err.response?.data?.error : undefined;
      showToast(errorMsg || 'Failed to upload proof of payment', 'error');
    } finally {
      setIsUploadingProof(false);
    }
  };

  const handleApplyPaymentPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planAmount || !planDueDate) {
      return showToast('Please enter the plan amount and proposed completion date', 'warning');
    }
    setIsSubmittingPlan(true);
    try {
      await api.post('/api/payment-plans', {
        studentId: activeEntity?.id,
        amount: parseFloat(planAmount),
        dueDate: planDueDate,
        notes: planNotes
      });
      showToast('Payment plan request submitted! The administration will review your schedule.', 'success');
      setShowApplyPlanModal(false);
      setPlanAmount('');
      setPlanDueDate('');
      setPlanNotes('');
      fetchSummary();
    } catch (err) {
      const errorMsg = axios.isAxiosError(err) ? err.response?.data?.error : undefined;
      showToast(errorMsg || 'Failed to submit payment plan request', 'error');
    } finally {
      setIsSubmittingPlan(false);
    }
  };

  const invoicesPage = usePagination(data?.invoices || [], 10);
  const receiptsPage = usePagination(data?.receipts || [], 10);
  const statementPage = usePagination(data?.statement || [], 12);

  if (!currentChild) {
    return (
      <div className="portal-container" style={{ padding: 40, textAlign: 'center' }}>
        <EmptyState
          icon="fas fa-user-graduate"
          title="No Student Selected"
          description="Please select a student from your parent dashboard to view their fee accounts."
        />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="portal-container" style={{ padding: 60, textAlign: 'center' }}>
        <i className="fas fa-spinner fa-spin" style={{ fontSize: 32, color: 'var(--school-primary, #2563eb)' }}></i>
        <p style={{ marginTop: 16, color: '#64748b', fontWeight: 600 }}>Loading fee accounts & statements...</p>
      </div>
    );
  }

  // Helper colors for due date severity
  const getSeverityBg = (sev: 'green' | 'amber' | 'red') => {
    switch (sev) {
      case 'red': return '#fef2f2';
      case 'amber': return '#fffbeb';
      case 'green': return '#f0fdf4';
    }
  };

  const getSeverityBorder = (sev: 'green' | 'amber' | 'red') => {
    switch (sev) {
      case 'red': return '#f87171';
      case 'amber': return '#fcd34d';
      case 'green': return '#86efac';
    }
  };

  const getSeverityColor = (sev: 'green' | 'amber' | 'red') => {
    switch (sev) {
      case 'red': return '#dc2626';
      case 'amber': return '#d97706';
      case 'green': return '#16a34a';
    }
  };

  // ══════════════════════════════════════════════════════════
  // TAB 1: OVERVIEW
  // ══════════════════════════════════════════════════════════
  const renderOverviewTab = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Total Balance Due Card */}
      <div
        className="portal-card"
        style={{
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
          borderRadius: 16,
          padding: 24
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Total Balance Outstanding
            </span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 4 }}>
              <h1 style={{ fontSize: '2.5rem', fontWeight: 900, color: data?.totals.totalBalanceDue === 0 ? '#16a34a' : '#0f172a', margin: 0 }}>
                {data?.currencySymbol}
                {(data?.totals.totalBalanceDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </h1>
              <span style={{ fontSize: '1rem', fontWeight: 700, color: '#64748b' }}>{data?.currency}</span>
            </div>

            {/* Live ZiG Conversion Display */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                marginTop: 8,
                padding: '6px 12px',
                background: '#f1f5f9',
                borderRadius: 8,
                fontSize: '0.9rem',
                color: '#334155'
              }}
            >
              <i className="fas fa-coins" style={{ color: '#d97706' }}></i>
              <span>
                ZiG Equivalent:{' '}
                <strong>
                  {data?.altCurrencySymbol} {(data?.totals.zigBalanceDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </strong>{' '}
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>(@ {data?.exchangeRate.toFixed(2)} ZiG/USD)</span>
              </span>
            </div>
          </div>

          {/* Due date warning badge */}
          {data?.dueDateWarning && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 16px',
                borderRadius: 12,
                background: getSeverityBg(data.dueDateWarning.severity),
                border: `1px solid ${getSeverityBorder(data.dueDateWarning.severity)}`,
                color: getSeverityColor(data.dueDateWarning.severity),
                fontWeight: 700,
                fontSize: '0.9rem'
              }}
            >
              <i
                className={`fas ${
                  data.dueDateWarning.severity === 'red'
                    ? 'fa-exclamation-triangle'
                    : data.dueDateWarning.severity === 'amber'
                    ? 'fa-clock'
                    : 'fa-check-circle'
                }`}
              ></i>
              <span>{data.dueDateWarning.text}</span>
            </div>
          )}
        </div>

        {/* Quick Actions Strip */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 24, paddingTop: 20, borderTop: '1px solid #e2e8f0' }}>
          <button
            className="portal-btn-primary"
            style={{ padding: '12px 24px', fontSize: '0.95rem', fontWeight: 700, gap: 8 }}
            onClick={() => handleOpenPayModal()}
          >
            <i className="fas fa-credit-card"></i> Pay Now (USD)
          </button>

          <button
            className="portal-btn-secondary"
            style={{
              padding: '12px 20px',
              fontSize: '0.95rem',
              fontWeight: 700,
              background: '#fef3c7',
              borderColor: '#fde68a',
              color: '#92400e',
              gap: 8
            }}
            onClick={() => setShowZigModal(true)}
          >
            <i className="fas fa-university"></i> Pay in ZiG
          </button>

          <button
            className="portal-btn-secondary"
            style={{ padding: '12px 20px', fontSize: '0.95rem', fontWeight: 700, gap: 8 }}
            onClick={() => setShowProofModal(true)}
          >
            <i className="fas fa-file-upload"></i> Upload Proof of Payment
          </button>
        </div>
      </div>

      {/* Fee Category Breakdown */}
      <div className="portal-card">
        <div className="portal-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ margin: 0 }}>
            <i className="fas fa-layer-group" style={{ marginRight: 8, color: 'var(--school-primary, #2563eb)' }}></i>
            Fee Category Breakdown
          </h2>
          <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 600 }}>
            System Fee Structure ({data?.categories.length || 0} {data?.categories.length === 1 ? 'Item' : 'Items'})
          </span>
        </div>
        <div className="portal-card-body" style={{ padding: 0 }}>
          {!data?.categories || data.categories.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: '0.9rem' }}>
              No fee breakdown items billed for this student in the current session.
            </div>
          ) : (
            <>
              <PaginatedTable className="portal-table" defaultPageSize={10}>
                <thead>
                  <tr>
                    <th>Fee Item / Category</th>
                    <th style={{ textAlign: 'right' }}>Total Billed</th>
                    <th style={{ textAlign: 'right' }}>Amount Paid</th>
                    <th style={{ textAlign: 'right' }}>Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {data.categories.map((cat, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 700, color: '#1e293b' }}>{cat.name}</td>
                      <td style={{ textAlign: 'right', color: '#475569', fontWeight: 600 }}>
                        {data.currencySymbol}{cat.billed.toFixed(2)}
                      </td>
                      <td style={{ textAlign: 'right', color: '#16a34a', fontWeight: 600 }}>
                        {data.currencySymbol}{cat.paid.toFixed(2)}
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          color: cat.balance > 0 ? '#dc2626' : '#16a34a'
                        }}
                      >
                        {data.currencySymbol}{cat.balance.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PaginatedTable>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                  padding: '14px 20px',
                  background: '#f8fafc',
                  borderTop: '2px solid #e2e8f0',
                  fontSize: '0.88rem'
                }}
              >
                <span style={{ fontWeight: 800, color: '#0f172a' }}>Total System Breakdown</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                  <span style={{ color: '#475569', fontWeight: 600 }}>
                    Billed: <strong>{data.currencySymbol}{data.totals.totalBilled.toFixed(2)}</strong>
                  </span>
                  <span style={{ color: '#16a34a', fontWeight: 600 }}>
                    Paid: <strong>{data.currencySymbol}{data.totals.totalPaid.toFixed(2)}</strong>
                  </span>
                  <span style={{ color: data.totals.totalBalanceDue > 0 ? '#dc2626' : '#16a34a', fontWeight: 800 }}>
                    Outstanding: {data.currencySymbol}{data.totals.totalBalanceDue.toFixed(2)}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Active Payment Plan Summary Jumper */}
      {data?.activePaymentPlan ? (
        <div
          className="portal-card"
          style={{
            background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
            border: '1px solid #bfdbfe',
            borderRadius: 14,
            padding: 20
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: '#2563eb',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.25rem'
                }}
              >
                <i className="fas fa-calendar-check"></i>
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e3a8a' }}>
                  Active Fee Payment Plan in Place
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#1e40af' }}>
                  Total Agreed: <strong>${data.activePaymentPlan.amount.toFixed(2)}</strong> | Completed: <strong>{data.activePaymentPlan.progressPct}%</strong>.
                  Check installment milestones and upcoming settlement dates.
                </p>
              </div>
            </div>

            <button
              className="portal-btn-primary"
              style={{ background: '#1d4ed8', borderColor: '#1e40af', gap: 8 }}
              onClick={() => {
                setSearchParams({ tab: 'payment-plan' }, { replace: true });
              }}
            >
              <span>View Payment Plan Schedule</span>
              <i className="fas fa-chevron-right"></i>
            </button>
          </div>
        </div>
      ) : data?.totals.totalBalanceDue && data.totals.totalBalanceDue > 0 ? (
        <div
          className="portal-card"
          style={{
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            borderRadius: 14,
            padding: 20
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#334155' }}>
                <i className="fas fa-hand-holding-usd" style={{ marginRight: 8, color: '#2563eb' }}></i>
                Need to pay in installments?
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                You can submit a formal payment plan agreement for review and approval by the school administration.
              </p>
            </div>
            <button
              className="portal-btn-secondary"
              style={{ fontSize: '0.85rem', fontWeight: 700 }}
              onClick={() => setShowApplyPlanModal(true)}
            >
              Apply for Payment Plan
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );

  // ══════════════════════════════════════════════════════════
  // TAB 2: INVOICES & RECEIPTS
  // ══════════════════════════════════════════════════════════
  const renderInvoicesTab = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Sub-toggle selector */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', background: '#f1f5f9', padding: 4, borderRadius: 10 }}>
          <button
            style={{
              border: 'none',
              background: tab2View === 'invoices' ? '#ffffff' : 'transparent',
              color: tab2View === 'invoices' ? '#1e293b' : '#64748b',
              fontWeight: 700,
              padding: '8px 20px',
              borderRadius: 8,
              cursor: 'pointer',
              boxShadow: tab2View === 'invoices' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
            onClick={() => setTab2View('invoices')}
          >
            <i className="fas fa-file-invoice"></i> Invoices ({data?.invoices.length || 0})
          </button>
          <button
            style={{
              border: 'none',
              background: tab2View === 'receipts' ? '#ffffff' : 'transparent',
              color: tab2View === 'receipts' ? '#1e293b' : '#64748b',
              fontWeight: 700,
              padding: '8px 20px',
              borderRadius: 8,
              cursor: 'pointer',
              boxShadow: tab2View === 'receipts' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}
            onClick={() => setTab2View('receipts')}
          >
            <i className="fas fa-receipt"></i> Receipts ({data?.receipts.length || 0})
          </button>
        </div>

        <button className="portal-btn-secondary" onClick={() => setShowProofModal(true)}>
          <i className="fas fa-upload"></i> Submit Proof of Payment
        </button>
      </div>

      {tab2View === 'invoices' ? (
        <div className="portal-card" style={{ padding: 0 }}>
          {data?.invoices.length === 0 ? (
            <div style={{ padding: 40 }}>
              <EmptyState icon="fas fa-file-invoice" title="No Invoices Yet" description="There are no fee invoices billed to this student account yet." />
            </div>
          ) : (
            <>
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Description</th>
                  <th>Total Amount</th>
                  <th>Balance Due</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoicesPage.paginatedItems.map(inv => (
                  <tr key={inv.id}>
                    <td style={{ fontWeight: 700, color: '#2563eb' }}>{inv.invoiceNumber}</td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{inv.description}</div>
                      {inv.items && inv.items.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          {inv.items.map((item, idx) => (
                            <span
                              key={item.id || idx}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: '0.73rem',
                                fontWeight: 600,
                                padding: '2px 8px',
                                borderRadius: 6,
                                background: '#f1f5f9',
                                color: '#334155',
                                border: '1px solid #e2e8f0'
                              }}
                            >
                              <span>{item.name}:</span>
                              <strong style={{ color: '#0f172a' }}>{data?.currencySymbol}{item.amount.toFixed(2)}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>
                        Issued: {new Date(inv.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      {data?.currencySymbol}{inv.amount.toFixed(2)}
                    </td>
                    <td style={{ fontWeight: 700, color: inv.balance > 0 ? '#dc2626' : '#16a34a' }}>
                      {data?.currencySymbol}{inv.balance.toFixed(2)}
                    </td>
                    <td>{new Date(inv.dueDate).toLocaleDateString()}</td>
                    <td>
                      <span
                        className={`portal-badge ${
                          inv.status === 'paid'
                            ? 'success'
                            : inv.status === 'partial'
                            ? 'warning'
                            : inv.status === 'overdue'
                            ? 'danger'
                            : 'neutral'
                        }`}
                      >
                        {inv.status.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          className="portal-btn-secondary"
                          style={{ padding: '6px 12px', fontSize: '0.75rem', fontWeight: 700, gap: 6 }}
                          onClick={() => {
                            setLogoLoadFailed(false);
                            setSelectedInvoice(inv);
                          }}
                        >
                          <i className="fas fa-list-ul"></i> View Breakdown
                        </button>
                        {inv.balance > 0 && (
                          <button
                            className="portal-btn-primary"
                            style={{ padding: '6px 14px', fontSize: '0.75rem' }}
                            onClick={() => handleOpenPayModal(inv.balance)}
                          >
                            Pay
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              currentPage={invoicesPage.currentPage}
              totalItems={invoicesPage.totalItems}
              pageSize={invoicesPage.pageSize}
              onPageChange={invoicesPage.setCurrentPage}
              onPageSizeChange={invoicesPage.setPageSize}
              itemLabel="invoices"
            />
            </>
          )}
        </div>
      ) : (
        <div className="portal-card" style={{ padding: 0 }}>
          {data?.receipts.length === 0 ? (
            <div style={{ padding: 40 }}>
              <EmptyState icon="fas fa-receipt" title="No Receipts Yet" description="No verified or pending payment receipts found on this account." />
            </div>
          ) : (
            <>
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Receipt #</th>
                  <th>Date</th>
                  <th>Payment Method</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {receiptsPage.paginatedItems.map(rcp => (
                  <tr key={rcp.id}>
                    <td style={{ fontWeight: 700, color: '#1e293b' }}>{rcp.receiptNumber}</td>
                    <td>{new Date(rcp.date).toLocaleDateString()}</td>
                    <td>
                      <span style={{ fontWeight: 600, color: '#334155' }}>{rcp.paymentMode}</span>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{rcp.description}</div>
                    </td>
                    <td style={{ fontWeight: 700, color: '#16a34a' }}>
                      {data?.currencySymbol}{rcp.amount.toFixed(2)}
                    </td>
                    <td>
                      <span className={`portal-badge ${rcp.isPending ? 'warning' : 'success'}`}>
                        {rcp.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="portal-btn-secondary"
                        style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                        onClick={() => setSelectedReceipt(rcp)}
                      >
                        <i className="fas fa-download"></i> View Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              currentPage={receiptsPage.currentPage}
              totalItems={receiptsPage.totalItems}
              pageSize={receiptsPage.pageSize}
              onPageChange={receiptsPage.setCurrentPage}
              onPageSizeChange={receiptsPage.setPageSize}
              itemLabel="receipts"
            />
            </>
          )}
        </div>
      )}
    </div>
  );

  // ══════════════════════════════════════════════════════════
  // TAB 3: FULL STATEMENT (STUDENT LEDGER - READ ONLY)
  // ══════════════════════════════════════════════════════════
  const renderStatementTab = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Statement Header Card */}
      <div
        className="portal-card"
        style={{
          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
          color: '#ffffff',
          borderRadius: 16,
          padding: 24
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ fontSize: '0.85rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 1 }}>
              Official Student Ledger Statement
            </div>
            <h2 style={{ color: '#ffffff', margin: '6px 0 0', fontSize: '1.5rem', fontWeight: 800 }}>
              {data?.student.name}
            </h2>
            <div style={{ fontSize: '0.9rem', color: '#cbd5e1', marginTop: 4 }}>
              Student ID: <strong>{data?.student.studentId}</strong> | {data?.student.className}
            </div>
          </div>

          <button
            className="portal-btn-secondary"
            style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
            onClick={() => window.print()}
          >
            <i className="fas fa-print"></i> Print Official Statement
          </button>
        </div>

        {/* Ledger Summary Bar */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 16,
            marginTop: 24,
            paddingTop: 20,
            borderTop: '1px solid rgba(255,255,255,0.1)'
          }}
        >
          <div>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Total Billed</span>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc', marginTop: 2 }}>
              {data?.currencySymbol}{(data?.totals.totalBilled || 0).toFixed(2)}
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Total Payments</span>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#4ade80', marginTop: 2 }}>
              {data?.currencySymbol}{(data?.totals.totalPaid || 0).toFixed(2)}
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase' }}>Net Balance Due</span>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#f87171', marginTop: 2 }}>
              {data?.currencySymbol}{(data?.totals.totalBalanceDue || 0).toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      {/* Statement Table */}
      <div className="portal-card" style={{ padding: 0 }}>
        {data?.statement.length === 0 ? (
          <div style={{ padding: 40 }}>
            <EmptyState icon="fas fa-book-open" title="No Ledger Entries" description="No financial transactions recorded on this student's ledger yet." />
          </div>
        ) : (
          <>
          <table className="portal-table">
            <thead>
              <tr>
                <th style={{ width: '15%' }}>Date</th>
                <th style={{ width: '45%' }}>Description</th>
                <th style={{ width: '13%', textAlign: 'right' }}>Debit (Billed)</th>
                <th style={{ width: '13%', textAlign: 'right' }}>Credit (Paid)</th>
                <th style={{ width: '14%', textAlign: 'right' }}>Running Balance</th>
              </tr>
            </thead>
            <tbody>
              {statementPage.paginatedItems.map(st => (
                <tr key={st.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{new Date(st.date).toLocaleDateString()}</td>
                  <td>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{st.description}</div>
                    {st.items && st.items.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        {st.items.map((item, idx) => (
                          <span
                            key={item.id || idx}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: 6,
                              background: '#f1f5f9',
                              color: '#334155',
                              border: '1px solid #e2e8f0'
                            }}
                          >
                            <span>{item.name}:</span>
                            <strong style={{ color: '#0f172a' }}>{data?.currencySymbol}{item.amount.toFixed(2)}</strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', color: st.debit > 0 ? '#1e293b' : '#94a3b8' }}>
                    {st.debit > 0 ? `${data?.currencySymbol}${st.debit.toFixed(2)}` : '—'}
                  </td>
                  <td style={{ textAlign: 'right', color: st.credit > 0 ? '#16a34a' : '#94a3b8', fontWeight: 600 }}>
                    {st.credit > 0 ? `${data?.currencySymbol}${st.credit.toFixed(2)}` : '—'}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontWeight: 700,
                      color: st.runningBalance > 0 ? '#dc2626' : '#16a34a'
                    }}
                  >
                    {data?.currencySymbol}{st.runningBalance.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            currentPage={statementPage.currentPage}
            totalItems={statementPage.totalItems}
            pageSize={statementPage.pageSize}
            onPageChange={statementPage.setCurrentPage}
            onPageSizeChange={statementPage.setPageSize}
            itemLabel="statement lines"
          />
          </>
        )}
      </div>
    </div>
  );

  // ══════════════════════════════════════════════════════════
  // TAB 4: PAYMENT PLAN (CONDITIONAL)
  // ══════════════════════════════════════════════════════════
  const renderPaymentPlanTab = () => {
    const plan = data?.activePaymentPlan;
    if (!plan) return null;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Plan Header Card */}
        <div
          className="portal-card"
          style={{
            background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)',
            color: '#fff',
            borderRadius: 16,
            padding: 24
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    padding: '4px 12px',
                    borderRadius: 20,
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    background: plan.status === 'APPROVED' ? '#dcfce7' : '#fef3c7',
                    color: plan.status === 'APPROVED' ? '#15803d' : '#b45309'
                  }}
                >
                  <i className="fas fa-check-circle" style={{ marginRight: 6 }}></i>
                  {plan.status}
                </span>
                <span style={{ fontSize: '0.85rem', color: '#bfdbfe' }}>
                  Agreed on {new Date(plan.createdAt).toLocaleDateString()}
                </span>
              </div>
              <h2 style={{ color: '#fff', margin: '8px 0 0', fontSize: '1.75rem', fontWeight: 800 }}>
                Total Plan Amount: ${plan.amount.toFixed(2)}
              </h2>
              {plan.notes && (
                <p style={{ margin: '6px 0 0', color: '#e0e7ff', fontSize: '0.9rem' }}>
                  Terms & Notes: {plan.notes}
                </p>
              )}
            </div>

            <button
              className="portal-btn-secondary"
              style={{ background: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)', color: '#fff' }}
              onClick={() => setShowApplyPlanModal(true)}
            >
              Request Adjustment
            </button>
          </div>

          {/* Completion Progress Bar */}
          <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid rgba(255,255,255,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: 6 }}>
              <span>Settlement Progress</span>
              <strong>{plan.progressPct}% Complete</strong>
            </div>
            <div style={{ width: '100%', height: 12, borderRadius: 6, background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${plan.progressPct}%`,
                  height: '100%',
                  background: '#22c55e',
                  borderRadius: 6,
                  transition: 'width 0.5s ease'
                }}
              ></div>
            </div>
          </div>
        </div>

        {/* Milestones / Installments List */}
        <div className="portal-card">
          <div className="portal-card-header">
            <h2>
              <i className="fas fa-tasks" style={{ marginRight: 8, color: '#2563eb' }}></i>
              Payment Plan Milestones & Installments
            </h2>
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
              Final Target Date: {new Date(plan.dueDate).toLocaleDateString()}
            </span>
          </div>
          <div className="portal-card-body" style={{ padding: 0 }}>
            <PaginatedTable className="portal-table">
              <thead>
                <tr>
                  <th>Installment</th>
                  <th>Promised Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {plan.milestones.map((m, idx) => (
                  <tr key={m.id || idx}>
                    <td style={{ fontWeight: 700, color: '#1e293b' }}>{m.title}</td>
                    <td>{new Date(m.dueDate).toLocaleDateString()}</td>
                    <td style={{ fontWeight: 700 }}>${m.amount.toFixed(2)}</td>
                    <td>
                      {m.status === 'PAID' ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 12px',
                            borderRadius: 20,
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            background: '#dcfce7',
                            color: '#15803d'
                          }}
                        >
                          <i className="fas fa-check"></i> Paid ✓
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 12px',
                            borderRadius: 20,
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            background: m.status === 'OVERDUE' ? '#fee2e2' : '#fef3c7',
                            color: m.status === 'OVERDUE' ? '#dc2626' : '#d97706'
                          }}
                        >
                          <i className={`fas ${m.status === 'OVERDUE' ? 'fa-exclamation-triangle' : 'fa-clock'}`}></i>
                          Due {new Date(m.dueDate).toLocaleDateString()}
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {m.status !== 'PAID' ? (
                        <button
                          className="portal-btn-primary"
                          style={{ padding: '6px 14px', fontSize: '0.8rem' }}
                          onClick={() => handleOpenPayModal(m.amount)}
                        >
                          Pay Now
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: 600 }}>Settled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </PaginatedTable>
          </div>
        </div>

        {/* School Policy Notice */}
        <div
          style={{
            padding: '16px 20px',
            borderRadius: 12,
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12
          }}
        >
          <i className="fas fa-shield-alt" style={{ color: '#2563eb', marginTop: 2, flexShrink: 0 }}></i>
          <div style={{ fontSize: '0.85rem', color: '#1e40af' }}>
            <strong>Payment Plan Compliance Notice:</strong> Timely fulfillment of each installment ensures continuous entry and uninterrupted academic participation for your child. If you anticipate any delay, please contact the Bursar's office before the milestone due date.
          </div>
        </div>
      </div>
    );
  };

  // ══════════════════════════════════════════════════════════
  // TAB DEFINITIONS
  // ══════════════════════════════════════════════════════════
  const tabs: TabItem[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: 'fas fa-chart-pie',
      content: renderOverviewTab()
    },
    {
      id: 'invoices',
      label: 'Invoices & Receipts',
      icon: 'fas fa-file-invoice-dollar',
      badge: (data?.invoices.filter(i => i.balance > 0).length || 0) > 0 ? data?.invoices.filter(i => i.balance > 0).length : undefined,
      content: renderInvoicesTab()
    },
    {
      id: 'statement',
      label: 'Full Statement',
      icon: 'fas fa-book',
      content: renderStatementTab()
    }
  ];

  // Tab 4 is CONDITIONAL: only rendered if activePaymentPlan exists!
  if (data?.activePaymentPlan) {
    tabs.push({
      id: 'payment-plan',
      label: 'Payment Plan',
      icon: 'fas fa-calendar-check',
      badge: 'Active',
      content: renderPaymentPlanTab()
    });
  }

  return (
    <>
      <TabbedPage
        title="Fees & Finances"
        subtitle={`Review statements, invoices, and settle school fees for ${data?.student.name || currentChild?.name}`}
        tabs={tabs}
        defaultTab="overview"
        paramName="tab"
        headerAction={
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="portal-btn-secondary" onClick={() => fetchSummary()}>
              <i className="fas fa-sync-alt"></i> Refresh
            </button>
            <button className="portal-btn-primary" onClick={() => handleOpenPayModal()}>
              <i className="fas fa-credit-card"></i> Pay Now
            </button>
          </div>
        }
      />

      {/* ── MODAL 1: PAY NOW (PAYNOW GATEWAY) ── */}
      <PaynowCheckoutModal
        isOpen={showPayModal}
        onClose={() => setShowPayModal(false)}
        studentId={currentChild?.id || ''}
        studentName={currentChild?.name}
        purpose="FEES"
        defaultAmount={parseFloat(payTargetAmount) || data?.totals.totalBalanceDue || 50}
        balanceDue={data?.totals.totalBalanceDue}
        currency={data?.currency || 'USD'}
        userPhone={user?.phone}
        userEmail={user?.email}
        onSuccess={() => {
          fetchSummary();
        }}
      />

      {/* ── MODAL 2: PAY IN ZIG ── */}
      {showZigModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 540 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-university" style={{ marginRight: 8, color: '#d97706' }}></i>Pay School Fees in ZiG</h2>
              <button onClick={() => setShowZigModal(false)} className="portal-btn-ghost">&times;</button>
            </div>
            <div className="portal-modal-body">
              {/* ZiG Conversion Banner */}
              <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 12, padding: 16, marginBottom: 16 }}>
                <div style={{ fontSize: '0.85rem', color: '#92400e', fontWeight: 600 }}>Official ZiG Conversion</div>
                <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#78350f', marginTop: 4 }}>
                  {data?.altCurrencySymbol} {(data?.totals.zigBalanceDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#92400e', marginTop: 2 }}>
                  Based on current school exchange rate: <strong>1 USD = {data?.exchangeRate.toFixed(2)} ZiG</strong>
                </div>
              </div>

              {/* School ZiG Bank Account Details */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, marginBottom: 16 }}>
                <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem', color: '#334155' }}>Official School ZiG Banking Details</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Bank Name:</span>
                    <div style={{ fontWeight: 700 }}>{data?.bankingDetails.bankName}</div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Account Name:</span>
                    <div style={{ fontWeight: 700 }}>{data?.bankingDetails.accountName}</div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>ZiG Account #:</span>
                    <div style={{ fontWeight: 700, color: '#2563eb' }}>{data?.bankingDetails.accountNumberZig}</div>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Branch Code:</span>
                    <div style={{ fontWeight: 700 }}>{data?.bankingDetails.branchCode}</div>
                  </div>
                </div>
              </div>

              {/* Submit Transfer Reference */}
              <form onSubmit={handleSubmitZigTransfer}>
                <div className="portal-form-group">
                  <label>Your Bank Transfer / ZIPIT Reference Number *</label>
                  <input
                    type="text"
                    className="portal-input"
                    placeholder="e.g. ZIG-9910283 or Bank Auth Code"
                    value={zigRefNumber}
                    onChange={e => setZigRefNumber(e.target.value)}
                    required
                  />
                  <small style={{ color: '#64748b', marginTop: 4, display: 'block' }}>
                    Always include your child's student ID (<strong>{data?.student.studentId}</strong>) in your bank reference.
                  </small>
                </div>
                <div className="portal-modal-footer" style={{ padding: 0, marginTop: 20 }}>
                  <button type="button" className="portal-btn-secondary" onClick={() => setShowZigModal(false)}>
                    Close
                  </button>
                  <button type="submit" className="portal-btn-primary" disabled={isSubmittingZigRef}>
                    {isSubmittingZigRef ? 'Submitting...' : 'Submit ZiG Transfer Reference'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 3: UPLOAD PROOF OF PAYMENT ── */}
      {showProofModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 520 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-file-upload" style={{ marginRight: 8, color: '#2563eb' }}></i>Submit Proof of Payment</h2>
              <button onClick={() => setShowProofModal(false)} className="portal-btn-ghost">&times;</button>
            </div>
            <div className="portal-modal-body">
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: 12, marginBottom: 16, fontSize: '0.85rem', color: '#1e40af' }}>
                <i className="fas fa-info-circle" style={{ marginRight: 6 }}></i>
                Uploaded proofs are reviewed and reconciled by the Bursar. Your fee balance will update once approved.
              </div>

              <form onSubmit={handleUploadProof}>
                <div className="portal-form-group">
                  <label>Amount Paid ({data?.currency || 'USD'}) *</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="portal-input"
                    placeholder="e.g. 500.00"
                    value={proofAmount}
                    onChange={e => setProofAmount(e.target.value)}
                    required
                  />
                </div>

                <div className="portal-form-group">
                  <label>Payment Method *</label>
                  <select
                    className="portal-input"
                    value={proofMethod}
                    onChange={e => setProofMethod(e.target.value)}
                  >
                    <option value="Instant Bank Transfer">Instant Bank Transfer</option>
                    <option value="EcoCash">EcoCash</option>
                    <option value="ZIPIT">ZIPIT</option>
                    <option value="InnBucks">InnBucks</option>
                    <option value="Direct Bank Deposit">Direct Bank Deposit</option>
                    <option value="Cash at Bursar">Cash at Bursar Office</option>
                  </select>
                </div>

                <div className="portal-form-group">
                  <label>Transaction / Reference Number *</label>
                  <input
                    type="text"
                    className="portal-input"
                    placeholder="e.g. EBX-9920192"
                    value={proofRef}
                    onChange={e => setProofRef(e.target.value)}
                    required
                  />
                </div>

                <div className="portal-form-group">
                  <label>Receipt Document / Bank POP (PDF or Image)</label>
                  <input
                    type="file"
                    className="portal-input"
                    accept="image/*,application/pdf"
                    onChange={e => setProofFile(e.target.files?.[0] || null)}
                  />
                </div>

                <div className="portal-form-group">
                  <label>Additional Notes (Optional)</label>
                  <input
                    type="text"
                    className="portal-input"
                    placeholder="Any reference for the bursar..."
                    value={proofNotes}
                    onChange={e => setProofNotes(e.target.value)}
                  />
                </div>

                <div className="portal-modal-footer" style={{ padding: 0, marginTop: 20 }}>
                  <button type="button" className="portal-btn-secondary" onClick={() => setShowProofModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="portal-btn-primary" disabled={isUploadingProof}>
                    {isUploadingProof ? 'Uploading...' : 'Submit for Verification'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 4: OFFICIAL INVOICE BREAKDOWN & PDF DOWNLOADER ── */}
      {selectedInvoice && (() => {
        const schoolCode = data?.student.schoolCode || currentChild?.schoolCode || user?.schoolCode || 'global';
        const rawLogo = data?.student.schoolLogo || currentChild?.schoolLogo || user?.schoolBranding?.logo;
        const resolvedLogoUrl = rawLogo
          ? (rawLogo.startsWith('http') || rawLogo.startsWith('/')
              ? rawLogo
              : `${BASE_URL}/api/storage/media/${schoolCode}/images/${rawLogo}`)
          : null;
        const primaryBrandColor = data?.student.primaryColor || '#1e3a8a';
        const schoolName = data?.student.schoolName || currentChild?.schoolName || 'Lobengula Primary';
        const schoolMotto = data?.student.schoolMotto || 'Nurturing minds, building character, and inspiring excellence.';
        const schoolAddress = data?.student.schoolAddress || 'P.O. Box 42, Bulawayo, Zimbabwe';
        const schoolPhone = data?.student.schoolPhone || '+263 292 123456';
        const schoolEmail = data?.student.schoolEmail || 'bursar@school.ac.zw';
        const bursarTitle = data?.student.bursarName || 'Office of the School Bursar';
        const zigEquiv = Math.round(selectedInvoice.balance * (data?.exchangeRate || 26.5) * 100) / 100;

        return (
          <div
            className="portal-modal-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedInvoice(null);
            }}
          >
            <div
              className="portal-modal-card"
              style={{
                maxWidth: 760,
                width: '100%',
                maxHeight: '92vh',
                display: 'flex',
                flexDirection: 'column',
                padding: 0,
                overflow: 'hidden',
                borderRadius: 16
              }}
            >
              {/* Top Modal Header */}
              <div
                className="portal-modal-header"
                style={{
                  padding: '16px 24px',
                  borderBottom: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: primaryBrandColor,
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1rem'
                    }}
                  >
                    <i className="fas fa-file-invoice-dollar"></i>
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                      Invoice Breakdown: {selectedInvoice.invoiceNumber}
                    </h2>
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                      Official School Fee Assessment & Itemized Breakdown
                    </span>
                  </div>
                </div>
                <button onClick={() => setSelectedInvoice(null)} className="portal-btn-ghost" style={{ fontSize: '1.4rem' }}>
                  &times;
                </button>
              </div>

              {/* Scrollable Printable/Downloadable Invoice Sheet */}
              <div style={{ flex: 1, overflowY: 'auto', padding: 20, background: '#e2e8f0' }}>
                <div
                  id="official-invoice-document-area"
                  ref={invoiceDocRef}
                  style={{
                    background: '#ffffff',
                    borderRadius: 12,
                    border: '1px solid #cbd5e1',
                    padding: '28px 32px',
                    boxShadow: '0 4px 20px rgba(15, 23, 42, 0.08)',
                    color: '#0f172a',
                    fontFamily: 'inherit'
                  }}
                >
                  {/* 1. Official School Letterhead with Logo */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      flexWrap: 'wrap',
                      gap: 16,
                      paddingBottom: 20,
                      borderBottom: `3px solid ${primaryBrandColor}`
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      {resolvedLogoUrl && !logoLoadFailed ? (
                        <img
                          src={resolvedLogoUrl}
                          alt={schoolName}
                          crossOrigin="anonymous"
                          onError={() => setLogoLoadFailed(true)}
                          style={{
                            width: 68,
                            height: 68,
                            objectFit: 'contain',
                            borderRadius: 12,
                            border: '1px solid #e2e8f0',
                            padding: 4,
                            background: '#ffffff'
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 64,
                            height: 64,
                            borderRadius: 14,
                            background: primaryBrandColor,
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '1.5rem',
                            fontWeight: 900,
                            flexShrink: 0
                          }}
                        >
                          <i className="fas fa-graduation-cap"></i>
                        </div>
                      )}
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900, color: primaryBrandColor, letterSpacing: '-0.01em' }}>
                          {schoolName}
                        </h3>
                        <div style={{ fontSize: '0.8rem', fontStyle: 'italic', color: '#475569', marginTop: 2 }}>
                          "{schoolMotto}"
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>
                          {schoolAddress} • Tel: {schoolPhone} • {schoolEmail}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div
                        style={{
                          fontSize: '1.55rem',
                          fontWeight: 900,
                          color: primaryBrandColor,
                          letterSpacing: '0.06em'
                        }}
                      >
                        FEE INVOICE
                      </div>
                      <div style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '0.95rem', color: '#0f172a', marginTop: 2 }}>
                        #{selectedInvoice.invoiceNumber}
                      </div>
                      <div style={{ marginTop: 6 }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 10px',
                            borderRadius: 999,
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            background:
                              selectedInvoice.status === 'paid'
                                ? '#dcfce7'
                                : selectedInvoice.status === 'partial'
                                ? '#fef3c7'
                                : '#fee2e2',
                            color:
                              selectedInvoice.status === 'paid'
                                ? '#15803d'
                                : selectedInvoice.status === 'partial'
                                ? '#b45309'
                                : '#dc2626',
                            border: `1px solid ${
                              selectedInvoice.status === 'paid'
                                ? '#86efac'
                                : selectedInvoice.status === 'partial'
                                ? '#fde68a'
                                : '#fca5a5'
                            }`
                          }}
                        >
                          {selectedInvoice.status.toUpperCase()}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Student & Billing Metadata Strip */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 16,
                      padding: '16px 20px',
                      marginTop: 18,
                      background: '#f8fafc',
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                      fontSize: '0.85rem'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Billed Student Account
                      </div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', marginTop: 3 }}>
                        {data?.student.name}
                      </div>
                      <div style={{ color: '#475569', marginTop: 2 }}>
                        Student ID: <strong style={{ fontFamily: 'monospace' }}>{data?.student.studentId}</strong> • Class: <strong>{data?.student.className}</strong>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ color: '#475569', marginBottom: 3 }}>
                        <span style={{ color: '#64748b' }}>Academic Session: </span>
                        <strong>{selectedInvoice.term || 'Termly'} {selectedInvoice.year || new Date(selectedInvoice.createdAt).getFullYear()}</strong>
                      </div>
                      <div style={{ color: '#475569', marginBottom: 3 }}>
                        <span style={{ color: '#64748b' }}>Issue Date: </span>
                        <strong>{new Date(selectedInvoice.createdAt).toLocaleDateString()}</strong>
                      </div>
                      <div style={{ color: '#475569' }}>
                        <span style={{ color: '#64748b' }}>Payment Due Date: </span>
                        <strong style={{ color: selectedInvoice.balance > 0 ? '#dc2626' : '#16a34a' }}>
                          {new Date(selectedInvoice.dueDate).toLocaleDateString()}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* 3. Itemized Fee Group Breakdown Table */}
                  <div style={{ marginTop: 20 }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                      Itemized Fee Group Breakdown ({selectedInvoice.items?.length || 1} {(selectedInvoice.items?.length || 1) === 1 ? 'Item' : 'Items'})
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                      <thead>
                        <tr style={{ background: primaryBrandColor, color: '#ffffff', textAlign: 'left' }}>
                          <th style={{ padding: '10px 12px', width: 42, borderTopLeftRadius: 8 }}>#</th>
                          <th style={{ padding: '10px 12px' }}>Fee Group / Assessment Item</th>
                          <th style={{ padding: '10px 12px', textAlign: 'right' }}>Billed</th>
                          <th style={{ padding: '10px 12px', textAlign: 'right' }}>Paid</th>
                          <th style={{ padding: '10px 12px', textAlign: 'right', borderTopRightRadius: 8 }}>Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedInvoice.items && selectedInvoice.items.length > 0 ? (
                          selectedInvoice.items.map((item, idx) => {
                            const itemPaid = item.paid ?? 0;
                            const itemBal = item.balance ?? Math.max(0, item.amount - itemPaid);
                            return (
                              <tr key={item.id || idx} style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                                <td style={{ padding: '10px 12px', color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                                <td style={{ padding: '10px 12px', fontWeight: 700, color: '#1e293b' }}>{item.name}</td>
                                <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#334155', fontFamily: 'monospace' }}>
                                  {data?.currencySymbol}{item.amount.toFixed(2)}
                                </td>
                                <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#16a34a', fontFamily: 'monospace' }}>
                                  {data?.currencySymbol}{itemPaid.toFixed(2)}
                                </td>
                                <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: itemBal > 0 ? '#dc2626' : '#16a34a', fontFamily: 'monospace' }}>
                                  {data?.currencySymbol}{itemBal.toFixed(2)}
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                            <td style={{ padding: '10px 12px', color: '#64748b' }}>1</td>
                            <td style={{ padding: '10px 12px', fontWeight: 700 }}>{selectedInvoice.description}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, fontFamily: 'monospace' }}>
                              {data?.currencySymbol}{selectedInvoice.amount.toFixed(2)}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, color: '#16a34a', fontFamily: 'monospace' }}>
                              {data?.currencySymbol}{selectedInvoice.paid.toFixed(2)}
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#dc2626', fontFamily: 'monospace' }}>
                              {data?.currencySymbol}{selectedInvoice.balance.toFixed(2)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* 4. Banking Instructions & Totals Summary */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
                      gap: 20,
                      marginTop: 22,
                      paddingTop: 18,
                      borderTop: '2px solid #e2e8f0',
                      alignItems: 'start'
                    }}
                  >
                    {/* School Banking Details */}
                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 10,
                        padding: '12px 14px',
                        fontSize: '0.78rem',
                        color: '#334155'
                      }}
                    >
                      <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: 6, textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.04em' }}>
                        <i className="fas fa-university" style={{ marginRight: 6, color: primaryBrandColor }}></i>
                        Official School Banking Details
                      </div>
                      <div><strong>Bank:</strong> {data?.bankingDetails.bankName} (Branch: {data?.bankingDetails.branchCode})</div>
                      <div><strong>Account Name:</strong> {data?.bankingDetails.accountName}</div>
                      <div><strong>USD Account:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{data?.bankingDetails.accountNumberUsd}</span></div>
                      <div><strong>ZiG Account:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{data?.bankingDetails.accountNumberZig}</span></div>
                      <div style={{ marginTop: 4, color: '#64748b', fontSize: '0.72rem' }}>
                        Please quote Student ID <strong>{data?.student.studentId}</strong> or Invoice <strong>{selectedInvoice.invoiceNumber}</strong> as reference.
                      </div>
                    </div>

                    {/* Totals Box */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', color: '#475569', padding: '0 4px' }}>
                        <span>Total Billed ({data?.currency}):</span>
                        <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>{data?.currencySymbol}{selectedInvoice.amount.toFixed(2)}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', color: '#16a34a', padding: '0 4px' }}>
                        <span>Total Paid to Date:</span>
                        <strong style={{ fontFamily: 'monospace' }}>-{data?.currencySymbol}{selectedInvoice.paid.toFixed(2)}</strong>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '12px 14px',
                          borderRadius: 8,
                          background: primaryBrandColor,
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '1.05rem'
                        }}
                      >
                        <span>BALANCE DUE:</span>
                        <span style={{ fontFamily: 'monospace', fontSize: '1.2rem' }}>
                          {data?.currencySymbol}{selectedInvoice.balance.toFixed(2)} {data?.currency}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right', fontSize: '0.76rem', color: '#64748b' }}>
                        ZiG Equivalent: <strong>{data?.altCurrencySymbol} {zigEquiv.toLocaleString(undefined, { minimumFractionDigits: 2 })}</strong> (@ {data?.exchangeRate.toFixed(2)} ZiG/USD)
                      </div>
                    </div>
                  </div>

                  {/* 5. Official Signature, School Stamp & Verification Footer */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-end',
                      flexWrap: 'wrap',
                      gap: 20,
                      marginTop: 28,
                      paddingTop: 20,
                      borderTop: '1px dashed #cbd5e1'
                    }}
                  >
                    {/* Authorized Signature */}
                    <div style={{ minWidth: 180 }}>
                      <div
                        style={{
                          fontFamily: "'Brush Script MT', 'Segoe Script', cursive",
                          fontSize: '1.45rem',
                          color: primaryBrandColor,
                          marginBottom: 2,
                          paddingLeft: 8
                        }}
                      >
                        {schoolName.split(' ')[0]} Bursar
                      </div>
                      <div style={{ width: 190, height: 1.5, background: '#334155', marginBottom: 6 }} />
                      <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>
                        {bursarTitle}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        Authorized Institutional Signatory
                      </div>
                    </div>

                    {/* Official School Stamp / Seal */}
                    <div
                      style={{
                        width: 96,
                        height: 96,
                        border: `3px double ${primaryBrandColor}`,
                        borderRadius: '50%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: primaryBrandColor,
                        transform: 'rotate(-8deg)',
                        opacity: 0.88,
                        textAlign: 'center',
                        padding: 6,
                        userSelect: 'none'
                      }}
                    >
                      <span style={{ fontSize: '0.46rem', fontWeight: 900, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                        {schoolName.slice(0, 22)}
                      </span>
                      <span style={{ fontSize: '0.62rem', fontWeight: 900, margin: '2px 0', borderTop: `1px solid ${primaryBrandColor}`, borderBottom: `1px solid ${primaryBrandColor}`, padding: '1px 4px' }}>
                        BURSAR OFFICE
                      </span>
                      <span style={{ fontSize: '0.46rem', fontWeight: 800 }}>
                        {new Date(selectedInvoice.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    {/* Verification Block */}
                    <div style={{ textAlign: 'right', fontSize: '0.72rem', color: '#64748b' }}>
                      <div style={{ fontWeight: 800, color: '#334155' }}>
                        <i className="fas fa-shield-alt" style={{ color: primaryBrandColor, marginRight: 4 }}></i>
                        VERIFIED SCHOOL DOCUMENT
                      </div>
                      <div>Ref: {selectedInvoice.invoiceNumber}</div>
                      <div>Generated: {new Date().toLocaleDateString()}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div
                className="portal-modal-footer"
                style={{
                  padding: '14px 24px',
                  borderTop: '1px solid #e2e8f0',
                  background: '#ffffff',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12
                }}
              >
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Includes official school letterhead, fee breakdown, and bursar seal.
                </span>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="portal-btn-secondary" onClick={() => setSelectedInvoice(null)}>
                    Close
                  </button>
                  <button
                    className="portal-btn-primary"
                    onClick={handleDownloadInvoicePdf}
                    disabled={isDownloadingPdf}
                    style={{ gap: 8, fontWeight: 800 }}
                  >
                    <i className={`fas ${isDownloadingPdf ? 'fa-spinner fa-spin' : 'fa-file-download'}`}></i>
                    {isDownloadingPdf ? 'Generating PDF...' : 'Download Invoice'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── MODAL 5: RECEIPT VIEWER ── */}
      {selectedReceipt && (
        <ReceiptModal
          isOpen={!!selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
          data={{
            receiptNo: selectedReceipt.receiptNumber,
            date: selectedReceipt.date,
            studentName: data?.student.name || 'Student',
            className: data?.student.className,
            paymentMode: selectedReceipt.paymentMode,
            amountPaid: selectedReceipt.amount,
            currencySymbol: data?.currencySymbol || '$',
            status: selectedReceipt.status,
            feeItems: [{
              desc: selectedReceipt.description || 'School Tuition Fee Payment',
              amount: selectedReceipt.amount
            }]
          }}
        />
      )}

      {/* ── MODAL 6: APPLY FOR PAYMENT PLAN ── */}
      {showApplyPlanModal && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 520 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-hand-holding-usd" style={{ marginRight: 8, color: '#2563eb' }}></i>Apply for Payment Plan</h2>
              <button onClick={() => setShowApplyPlanModal(false)} className="portal-btn-ghost">&times;</button>
            </div>
            <div className="portal-modal-body">
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: 12, marginBottom: 16, fontSize: '0.85rem', color: '#1e40af' }}>
                Submit a structured installment proposal. Once approved by the Bursar, your plan and milestones will appear under Tab 4.
              </div>

              <form onSubmit={handleApplyPaymentPlan}>
                <div className="portal-form-group">
                  <label>Total Plan Amount ($) *</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="portal-input"
                    placeholder="e.g. 500.00"
                    value={planAmount}
                    onChange={e => setPlanAmount(e.target.value)}
                    required
                  />
                </div>

                <div className="portal-form-group">
                  <label>Proposed Completion / Final Due Date *</label>
                  <input
                    type="date"
                    className="portal-input"
                    value={planDueDate}
                    onChange={e => setPlanDueDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    required
                  />
                </div>

                <div className="portal-form-group">
                  <label>Reason / Notes for Administration</label>
                  <textarea
                    className="portal-input"
                    rows={3}
                    placeholder="Briefly state your installment settlement proposal..."
                    value={planNotes}
                    onChange={e => setPlanNotes(e.target.value)}
                  />
                </div>

                <div className="portal-modal-footer" style={{ padding: 0, marginTop: 20 }}>
                  <button type="button" className="portal-btn-secondary" onClick={() => setShowApplyPlanModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="portal-btn-primary" disabled={isSubmittingPlan}>
                    {isSubmittingPlan ? 'Submitting Application...' : 'Submit Application'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
