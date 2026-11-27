import React, { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';

interface PlanItem {
  id: string;
  name: string;
  priceMonthly: number;
  maxStudents: number;
  maxTeachers: number;
}

interface InvoiceItem {
  id: string;
  invoiceNumber: string;
  amount: number;
  status: string;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  dueDate: string;
}

interface ProofItem {
  id: string;
  amount: number;
  paymentMethod: string;
  transactionCode: string;
  status: string;
  rejectionReason?: string | null;
  createdAt: string;
  invoice?: { invoiceNumber: string };
}

export default function SchoolBillingUpgradePage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  // Security rule: Teacher / Student / Parent opening Billing page is redirected to their dashboard
  const role = (user?.role || '').toUpperCase();
  const isUnauthorizedRole = Boolean(role && !['SCHOOL_ADMIN', 'BURSAR', 'SUPER_ADMIN'].includes(role));

  const [loading, setLoading] = useState(true);
  const [school, setSchool] = useState<{ name: string; code: string; status: string; plan?: { name: string } } | null>(null);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [proofs, setProofs] = useState<ProofItem[]>([]);

  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [billingPeriod, setBillingPeriod] = useState<'Monthly' | 'Termly' | 'Yearly'>('Monthly');
  const [paymentMethod, setPaymentMethod] = useState<'EcoCash' | 'Bank Transfer' | 'Cash'>('EcoCash');
  const [couponCode, setCouponCode] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [busy, setBusy] = useState(false);

  const [activeInvoice, setActiveInvoice] = useState<InvoiceItem | null>(null);
  const [txCode, setTxCode] = useState('');
  const [proofUrl, setProofUrl] = useState('');

  const fetchBilling = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/saas-billing/my-school');
      setSchool(data.school || null);
      setPlans(data.plans || []);
      setInvoices(data.invoices || []);
      setProofs(data.paymentProofs || []);
      if (data.plans?.length > 0 && !selectedPlanId) {
        setSelectedPlanId(data.plans[0].id);
      }
    } catch {
      showToast('Failed to load billing details', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedPlanId, showToast]);

  useEffect(() => {
    if (!isUnauthorizedRole) fetchBilling();
  }, [fetchBilling, isUnauthorizedRole]);

  if (isUnauthorizedRole) {
    const dest = role === 'TEACHER' ? '/teacher/dashboard' : role === 'PARENT' ? '/parent/dashboard' : '/student/dashboard';
    return <Navigate to={dest} replace />;
  }

  const selectedPlan = plans.find(p => p.id === selectedPlanId) || plans[0];
  const multiplier = billingPeriod === 'Yearly' ? 10 : billingPeriod === 'Termly' ? 3 : 1;
  const subtotal = (selectedPlan?.priceMonthly || 0) * multiplier;
  const totalToPay = Math.round(subtotal * (1 - discountPercent / 100) * 100) / 100;

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    try {
      const { data } = await api.post('/api/saas-billing/validate-coupon', { code: couponCode });
      setDiscountPercent(data.discountPercent || 0);
      showToast(`Coupon applied: ${data.discountPercent}% off!`, 'success');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setDiscountPercent(0);
      showToast(apiErr.response?.data?.error || 'Invalid coupon', 'error');
    }
  };

  const handleGenerateInvoice = async () => {
    if (!selectedPlan || busy) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/saas-billing/checkout', {
        planId: selectedPlan.id,
        billingPeriod,
        couponCode: discountPercent > 0 ? couponCode : undefined,
        paymentMethod
      });
      setActiveInvoice(data.invoice);
      showToast('Invoice generated! Follow payment instructions below and click "I Have Paid".', 'success');
      fetchBilling();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to generate invoice', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice || !txCode.trim() || busy) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/saas-billing/payment-proofs', {
        invoiceId: activeInvoice.id,
        paymentMethod,
        transactionCode: txCode,
        proofImageUrl: proofUrl || undefined,
        amount: activeInvoice.amount
      });
      showToast(data.message || 'Payment proof submitted!', 'success');
      setTxCode('');
      setProofUrl('');
      setActiveInvoice(null);
      fetchBilling();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to submit proof', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>Loading subscription &amp; billing...</div>;

  return (
    <div style={{ maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', borderRadius: 16, padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>Subscription &amp; Billing Upgrade</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#94a3b8' }}>
            {school?.name} &bull; Current Plan: <strong>{school?.plan?.name || 'Trial'}</strong> &bull; Status: <strong>{school?.status}</strong>
          </p>
        </div>
      </div>

      {/* Plan Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        {plans.map(p => {
          const selected = p.id === selectedPlan?.id;
          return (
            <div
              key={p.id}
              onClick={() => setSelectedPlanId(p.id)}
              style={{
                cursor: 'pointer',
                border: selected ? '2px solid #2563eb' : '1px solid #e2e8f0',
                background: selected ? '#eff6ff' : '#fff',
                borderRadius: 14,
                padding: 18
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '1.02rem', color: '#0f172a' }}>{p.name}</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#2563eb', margin: '6px 0' }}>${p.priceMonthly}<span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>/mo</span></div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>Up to {p.maxStudents} students &bull; {p.maxTeachers} teachers</div>
            </div>
          );
        })}
      </div>

      {/* Period + Coupon + Payment Method */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Billing Period</label>
          <select className="portal-input" value={billingPeriod} onChange={e => setBillingPeriod(e.target.value as 'Monthly' | 'Termly' | 'Yearly')}>
            <option value="Monthly">Monthly (1x)</option>
            <option value="Termly">Termly (3 months)</option>
            <option value="Yearly">Yearly (2 months free!)</option>
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Payment Method</label>
          <select className="portal-input" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as 'EcoCash' | 'Bank Transfer' | 'Cash')}>
            <option value="EcoCash">EcoCash (Manual Proof)</option>
            <option value="Bank Transfer">Bank Transfer (Manual Proof)</option>
            <option value="Cash">Cash at ACADEX Office</option>
          </select>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Coupon Code</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="portal-input" value={couponCode} onChange={e => setCouponCode(e.target.value.toUpperCase())} placeholder="e.g. HARARE50" />
            <button type="button" onClick={handleApplyCoupon} className="portal-btn-secondary" style={{ padding: '0 12px' }}>Apply</button>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ fontSize: '0.82rem', color: '#64748b' }}>Total To Pay {discountPercent > 0 ? `(${discountPercent}% off)` : ''}</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#059669' }}>${totalToPay.toFixed(2)}</div>
          <button type="button" disabled={busy} onClick={handleGenerateInvoice} className="portal-btn-primary" style={{ padding: '9px 14px', borderRadius: 10, marginTop: 6 }}>
            {busy ? 'Generating...' : 'Generate Invoice & Pay'}
          </button>
        </div>
      </div>

      {/* Payment Instructions + "I Have Paid" Form */}
      {activeInvoice && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 14, padding: 20 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800, color: '#92400e' }}>
            Payment Instructions — Reference: {activeInvoice.paymentReference || activeInvoice.invoiceNumber}
          </h3>
          <p style={{ margin: '0 0 12px', fontSize: '0.86rem', color: '#78350f' }}>
            Pay <strong>${activeInvoice.amount.toFixed(2)}</strong> via <strong>{paymentMethod}</strong> using reference <strong>{activeInvoice.paymentReference}</strong>.
            {paymentMethod === 'EcoCash' && ' EcoCash Merchant Code: 418290 (ACADEX Zimbabwe).'}
            {paymentMethod === 'Bank Transfer' && ' CBZ Bank Acc: 01123456780019 (ACADEX Solutions).'}
          </p>
          <form onSubmit={handleSubmitProof} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Transaction Code *</label>
              <input required className="portal-input" value={txCode} onChange={e => setTxCode(e.target.value)} placeholder="e.g. MP261124.1130.A12345" />
            </div>
            <div>
              <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Proof Screenshot URL (Optional)</label>
              <input className="portal-input" value={proofUrl} onChange={e => setProofUrl(e.target.value)} placeholder="https://..." />
            </div>
            <button type="submit" disabled={busy} className="portal-btn-primary" style={{ padding: '10px 16px', borderRadius: 10 }}>
              I Have Paid
            </button>
          </form>
        </div>
      )}

      {/* Invoices & Submitted Proofs */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: '0.95rem', fontWeight: 800 }}>Invoices</h4>
          {invoices.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>No invoices yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {invoices.map(inv => (
                <div key={inv.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, background: '#f8fafc', borderRadius: 10, fontSize: '0.82rem' }}>
                  <div>
                    <strong>{inv.invoiceNumber}</strong> &bull; ${inv.amount.toFixed(2)}
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Ref: {inv.paymentReference || '—'}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, color: inv.status === 'Paid' ? '#059669' : '#d97706' }}>{inv.status}</span>
                    {inv.status !== 'Paid' && (
                      <button type="button" onClick={() => setActiveInvoice(inv)} className="portal-btn-secondary" style={{ padding: '3px 8px', fontSize: '0.74rem' }}>
                        I Have Paid
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: '0.95rem', fontWeight: 800 }}>Submitted Payment Proofs</h4>
          {proofs.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>No payment proofs submitted yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {proofs.map(p => (
                <div key={p.id} style={{ padding: 10, background: '#f8fafc', borderRadius: 10, fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{p.transactionCode}</strong>
                    <span style={{ fontWeight: 700, color: p.status === 'Approved' ? '#059669' : p.status === 'Rejected' ? '#dc2626' : '#2563eb' }}>{p.status}</span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{p.paymentMethod} &bull; ${p.amount.toFixed(2)}</div>
                  {p.rejectionReason && <div style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: 2 }}>Reason: {p.rejectionReason}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
