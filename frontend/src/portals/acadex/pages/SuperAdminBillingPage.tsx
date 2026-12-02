import React, { useState, useEffect, useCallback } from 'react';
import api, { getFriendlyApiError } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { ConfirmDialog } from '../../../components/ui';

interface AdminProof {
  id: string;
  amount: number;
  paymentMethod: string;
  transactionCode: string;
  status: string;
  rejectionReason?: string | null;
  createdAt: string;
  school: { name: string; code: string; status: string };
  invoice: { invoiceNumber: string };
}

interface AdminCoupon {
  id: string;
  code: string;
  discountPercent: number;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
}

export default function SuperAdminBillingPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'proofs' | 'coupons'>('proofs');
  const [loading, setLoading] = useState(true);
  const [proofs, setProofs] = useState<AdminProof[]>([]);
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [stats, setStats] = useState({ pendingProofsCount: 0, overdueInvoicesCount: 0, totalPaidRevenue: 0 });
  const [busy, setBusy] = useState(false);

  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState('50');

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/saas-billing/admin/overview');
      setProofs(data.paymentProofs || []);
      setCoupons(data.coupons || []);
      setStats(data.stats || { pendingProofsCount: 0, overdueInvoicesCount: 0, totalPaidRevenue: 0 });
    } catch {
      showToast('Failed to load billing overview', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const [proofAction, setProofAction] = useState<{ type: 'approve' | 'reject'; proofId: string } | null>(null);

  const handleApproveProof = (proofId: string) => {
    setProofAction({ type: 'approve', proofId });
  };

  const handleRejectProof = (proofId: string) => {
    setProofAction({ type: 'reject', proofId });
  };

  const executeProofAction = async (reason?: string) => {
    if (!proofAction) return;
    setBusy(true);
    try {
      if (proofAction.type === 'approve') {
        await api.post(`/api/saas-billing/admin/payment-proofs/${proofAction.proofId}/approve`, { durationDays: 30 });
        showToast('Payment approved and school activated.', 'success');
      } else {
        await api.post(`/api/saas-billing/admin/payment-proofs/${proofAction.proofId}/reject`, {
          reason: (reason || '').trim(),
        });
        showToast('Payment proof rejected.', 'warning');
      }
      setProofAction(null);
      fetchOverview();
    } catch (err: unknown) {
      showToast(
        getFriendlyApiError(
          err,
          proofAction.type === 'approve' ? 'Failed to approve payment.' : 'Failed to reject payment.'
        ),
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim() || busy) return;
    setBusy(true);
    try {
      await api.post('/api/saas-billing/admin/coupons', {
        code: couponCode.trim().toUpperCase(),
        discountPercent: Number(couponDiscount) || 10
      });
      showToast('Coupon created!', 'success');
      setCouponCode('');
      fetchOverview();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to create coupon', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>Billing &amp; Payments To Verify</h2>
        <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
          Verify manual EcoCash / Bank Transfer proofs, activate schools, and manage discount coupons.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>Pending Proofs</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#2563eb' }}>{stats.pendingProofsCount}</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>Overdue Invoices</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#dc2626' }}>{stats.overdueInvoicesCount}</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>Verified Revenue</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#059669' }}>${stats.totalPaidRevenue.toFixed(2)}</div>
        </div>
      </div>

      <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, alignSelf: 'flex-start' }}>
        <button type="button" onClick={() => setTab('proofs')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'proofs' ? '#0f172a' : 'transparent', color: tab === 'proofs' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          Payments To Verify ({stats.pendingProofsCount})
        </button>
        <button type="button" onClick={() => setTab('coupons')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'coupons' ? '#0f172a' : 'transparent', color: tab === 'coupons' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          Coupons ({coupons.length})
        </button>
      </div>

      {loading ? (
        <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8' }}>Loading billing data...</div>
      ) : tab === 'proofs' ? (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
          {proofs.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>No payment proofs submitted yet.</div>
          ) : (
            <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12, textAlign: 'left' }}>School</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Invoice</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Method &amp; Code</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Amount</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Status</th>
                  <th style={{ padding: 12, textAlign: 'left' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {proofs.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12 }}>
                      <strong>{p.school.name}</strong>
                      <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{p.school.code} ({p.school.status})</div>
                    </td>
                    <td style={{ padding: 12 }}>{p.invoice.invoiceNumber}</td>
                    <td style={{ padding: 12 }}>
                      <div>{p.paymentMethod}</div>
                      <code style={{ fontSize: '0.76rem' }}>{p.transactionCode}</code>
                    </td>
                    <td style={{ padding: 12, fontWeight: 700 }}>${p.amount.toFixed(2)}</td>
                    <td style={{ padding: 12, fontWeight: 700, color: p.status === 'Approved' ? '#059669' : p.status === 'Rejected' ? '#dc2626' : '#2563eb' }}>{p.status}</td>
                    <td style={{ padding: 12 }}>
                      {p.status === 'Pending' ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" disabled={busy} onClick={() => handleApproveProof(p.id)} className="portal-btn-primary" style={{ padding: '4px 10px', fontSize: '0.76rem' }}>
                            Approve
                          </button>
                          <button type="button" disabled={busy} onClick={() => handleRejectProof(p.id)} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.76rem', color: '#dc2626' }}>
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>{p.rejectionReason || 'Reviewed'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <form onSubmit={handleCreateCoupon} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700 }}>Coupon Code</label>
              <input required className="portal-input" value={couponCode} onChange={e => setCouponCode(e.target.value.toUpperCase())} placeholder="e.g. HARARE50" />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700 }}>Discount (%)</label>
              <input required type="number" min={1} max={100} className="portal-input" value={couponDiscount} onChange={e => setCouponDiscount(e.target.value)} style={{ width: 100 }} />
            </div>
            <button type="submit" disabled={busy} className="portal-btn-primary" style={{ padding: '9px 16px', borderRadius: 8 }}>Create Coupon</button>
          </form>

          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
            {coupons.length === 0 ? (
              <div style={{ color: '#94a3b8', fontSize: '0.84rem' }}>No coupons created yet.</div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {coupons.map(c => (
                  <div key={c.id} style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: '10px 14px', fontSize: '0.84rem' }}>
                    <strong>{c.code}</strong> &bull; {c.discountPercent}% off ({c.usedCount}/{c.maxUses} used)
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(proofAction)}
        onClose={() => setProofAction(null)}
        onConfirm={executeProofAction}
        title={proofAction?.type === 'approve' ? 'Approve payment proof' : 'Reject payment proof'}
        recordName={
          (() => {
            const p = proofs.find((x) => x.id === proofAction?.proofId);
            return p ? `${p.school.name} — ${p.invoice.invoiceNumber} ($${p.amount})` : 'Selected payment proof';
          })()
        }
        consequence={
          proofAction?.type === 'approve'
            ? 'Marks the invoice Paid, activates the school tenant for 30 days, and generates the next billing invoice.'
            : 'Marks this payment proof Rejected and emails your rejection reason to the school administrator.'
        }
        confirmLabel={proofAction?.type === 'approve' ? 'Approve & activate' : 'Reject proof'}
        variant={proofAction?.type === 'approve' ? 'primary' : 'danger'}
        requireReason={proofAction?.type === 'reject'}
        reasonLabel="Rejection reason (emailed to school)"
        reasonPlaceholder="e.g. Reference number not found on bank statement..."
        loading={busy}
      />
    </div>
  );
}

