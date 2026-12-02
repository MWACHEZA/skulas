import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

interface TrialRequestItem {
  id: string;
  schoolName: string;
  city: string;
  province?: string | null;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  numberOfStudents: number;
  schoolType: string;
  message?: string | null;
  status: string;
  rejectionReason?: string | null;
  schoolIdCreated?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
}

interface PlanOption {
  id: string;
  name: string;
  priceMonthly: number;
}

interface TimelineEntry {
  label: string;
  timestamp: string;
  detail: string;
}

const REJECTION_REASONS = [
  'Fake School',
  'Duplicate Request',
  'Incomplete Info',
  'Not In Zimbabwe',
  'Spam'
];

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
}

export default function TrialRequestsPage() {
  const { id: detailId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<TrialRequestItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({ All: 0, Pending: 0, Approved: 0, Rejected: 0 });
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [detailReq, setDetailReq] = useState<TrialRequestItem | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);

  // Approve Modal
  const [approveTarget, setApproveTarget] = useState<TrialRequestItem | null>(null);
  const [approveForm, setApproveForm] = useState({
    schoolName: '',
    subdomain: '',
    city: '',
    planId: '',
    trialDays: 14,
    maxStudents: 50,
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    sendEmail: true,
    sendWhatsApp: true
  });
  const [subdomainAvailable, setSubdomainAvailable] = useState<boolean | null>(null);
  const [checkingSubdomain, setCheckingSubdomain] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approvedResult, setApprovedResult] = useState<{ inviteUrl: string; whatsappBody: string; portalUrl: string } | null>(null);

  // Reject Modal
  const [rejectTarget, setRejectTarget] = useState<TrialRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState('Incomplete Info');
  const [rejectNote, setRejectNote] = useState('');

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: statusFilter });
      if (search.trim()) qs.set('search', search.trim());
      const { data } = await api.get(`/api/trial-requests?${qs.toString()}`);
      setItems(data.items || []);
      setCounts(data.counts || {});
      setPlans(data.plans || []);
    } catch {
      showToast('Failed to load trial requests', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, showToast]);

  const fetchDetail = useCallback(async (reqId: string) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/api/trial-requests/${reqId}`);
      setDetailReq(data.request);
      setTimeline(data.timeline || []);
    } catch {
      showToast('Trial request not found', 'error');
      navigate('/acadex/trial-requests');
    } finally {
      setLoading(false);
    }
  }, [navigate, showToast]);

  useEffect(() => {
    if (detailId) fetchDetail(detailId);
    else fetchList();
  }, [detailId, fetchDetail, fetchList]);

  // Live subdomain uniqueness check
  useEffect(() => {
    if (!approveTarget || !approveForm.subdomain.trim()) return;
    const timer = setTimeout(async () => {
      setCheckingSubdomain(true);
      try {
        const { data } = await api.get(`/api/trial-requests/check-subdomain?subdomain=${encodeURIComponent(approveForm.subdomain)}`);
        setSubdomainAvailable(Boolean(data?.available));
      } catch {
        setSubdomainAvailable(null);
      } finally {
        setCheckingSubdomain(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [approveTarget, approveForm.subdomain]);

  const openApproveModal = (req: TrialRequestItem) => {
    const proPlan = plans.find(p => p.name.toLowerCase().includes('pro')) || plans[0];
    setApprovedResult(null);
    setApproveTarget(req);
    setApproveForm({
      schoolName: req.schoolName,
      subdomain: slugify(req.schoolName),
      city: req.city,
      planId: proPlan?.id || '',
      trialDays: 14,
      maxStudents: 50,
      adminName: req.contactName,
      adminEmail: req.contactEmail,
      adminPhone: req.contactPhone,
      sendEmail: true,
      sendWhatsApp: true
    });
  };

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget || saving) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/api/trial-requests/${approveTarget.id}/approve`, approveForm);
      showToast('Trial approved & school provisioned!', 'success');
      setApprovedResult({
        inviteUrl: data.invite?.inviteUrl || '',
        whatsappBody: data.messages?.whatsappBody || '',
        portalUrl: data.messages?.portalUrl || ''
      });
      if (detailId) fetchDetail(detailId);
      else fetchList();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to approve request', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || saving) return;
    setSaving(true);
    try {
      await api.post(`/api/trial-requests/${rejectTarget.id}/reject`, { reason: rejectReason, note: rejectNote });
      showToast('Trial request rejected', 'success');
      setRejectTarget(null);
      setRejectNote('');
      if (detailId) fetchDetail(detailId);
      else fetchList();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to reject request', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkSpam = async (reqId: string) => {
    if (!window.confirm('Mark this trial request as Spam?')) return;
    try {
      await api.post(`/api/trial-requests/${reqId}/spam`);
      showToast('Marked as Spam', 'warning');
      if (detailId) fetchDetail(detailId);
      else fetchList();
    } catch {
      showToast('Failed to mark as spam', 'error');
    }
  };

  const badgeStyle = (status: string): React.CSSProperties => {
    if (status === 'Approved' || status === 'Converted') return { background: '#dcfce7', color: '#166534' };
    if (status === 'Rejected') return { background: '#fee2e2', color: '#991b1b' };
    return { background: '#fef3c7', color: '#92400e' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>
            {detailId ? 'Trial Request Detail' : 'School Trial Requests'}
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Review incoming school trial requests, verify legitimacy, and provision trial portals in one atomic step.
          </p>
        </div>
        {detailId && (
          <button type="button" onClick={() => navigate('/acadex/trial-requests')} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 10 }}>
            &larr; Back to All Requests
          </button>
        )}
      </div>

      {detailId && detailReq ? (
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>{detailReq.schoolName}</h3>
              <span style={{ ...badgeStyle(detailReq.status), padding: '4px 10px', borderRadius: 999, fontSize: '0.78rem', fontWeight: 800 }}>
                {detailReq.status}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: '0.88rem', color: '#334155' }}>
              <div><strong>City / Province:</strong> {detailReq.city}{detailReq.province ? `, ${detailReq.province}` : ''}</div>
              <div><strong>School Type:</strong> {detailReq.schoolType}</div>
              <div><strong>Contact Name:</strong> {detailReq.contactName}</div>
              <div><strong>Students:</strong> {detailReq.numberOfStudents}</div>
              <div><strong>Email:</strong> {detailReq.contactEmail}</div>
              <div><strong>Phone:</strong> <a href={`tel:${detailReq.contactPhone}`}>{detailReq.contactPhone}</a></div>
            </div>
            {detailReq.message && (
              <div style={{ marginTop: 14, padding: 12, background: '#f8fafc', borderRadius: 10, fontSize: '0.85rem' }}>
                <strong>Message:</strong> {detailReq.message}
              </div>
            )}
            {detailReq.rejectionReason && (
              <div style={{ marginTop: 12, padding: 12, background: '#fef2f2', color: '#991b1b', borderRadius: 10, fontSize: '0.85rem' }}>
                <strong>Rejection Reason:</strong> {detailReq.rejectionReason}
              </div>
            )}
            {detailReq.status === 'Pending' && (
              <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => openApproveModal(detailReq)} className="portal-btn-primary" style={{ padding: '9px 16px', borderRadius: 10 }}>
                  Approve &amp; Provision Trial
                </button>
                <button type="button" onClick={() => setRejectTarget(detailReq)} className="portal-btn-secondary" style={{ padding: '9px 16px', borderRadius: 10, color: '#b91c1c' }}>
                  Reject
                </button>
                <button type="button" onClick={() => handleMarkSpam(detailReq.id)} className="portal-btn-secondary" style={{ padding: '9px 16px', borderRadius: 10 }}>
                  Mark as Spam
                </button>
              </div>
            )}
          </div>

          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 20 }}>
            <h4 style={{ margin: '0 0 12px', fontSize: '0.95rem', fontWeight: 800 }}>Timeline</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {timeline.map((t, idx) => (
                <div key={idx} style={{ borderLeft: '3px solid #2563eb', paddingLeft: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>{t.label}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{new Date(t.timestamp).toLocaleString()}</div>
                  <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: 2 }}>{t.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12 }}>
              {(['All', 'Pending', 'Approved', 'Rejected'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: statusFilter === tab ? '#0f172a' : 'transparent',
                    color: statusFilter === tab ? '#fff' : '#475569',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer'
                  }}
                >
                  {tab} ({counts[tab] || 0})
                </button>
              ))}
            </div>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search school, phone, or email..."
              className="portal-input"
              style={{ width: 280 }}
            />
          </div>

          <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
            {loading ? (
              <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>Loading trial requests...</div>
            ) : items.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>No trial requests found.</div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                      <th style={{ padding: 12, textAlign: 'left' }}>School</th>
                      <th style={{ padding: 12, textAlign: 'left' }}>Contact</th>
                      <th style={{ padding: 12, textAlign: 'left' }}>Students</th>
                      <th style={{ padding: 12, textAlign: 'left' }}>Status</th>
                      <th style={{ padding: 12, textAlign: 'left' }}>Submitted</th>
                      <th style={{ padding: 12, textAlign: 'left' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(r => (
                      <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: 12 }}>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{r.schoolName}</div>
                          <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{r.city} &bull; {r.schoolType}</div>
                        </td>
                        <td style={{ padding: 12 }}>
                          <div style={{ fontWeight: 600 }}>{r.contactName}</div>
                          <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{r.contactEmail} &bull; {r.contactPhone}</div>
                        </td>
                        <td style={{ padding: 12 }}>{r.numberOfStudents}</td>
                        <td style={{ padding: 12 }}>
                          <span style={{ ...badgeStyle(r.status), padding: '3px 10px', borderRadius: 999, fontSize: '0.75rem', fontWeight: 800 }}>
                            {r.status}
                          </span>
                        </td>
                        <td style={{ padding: 12, fontSize: '0.78rem', color: '#64748b' }}>{new Date(r.createdAt).toLocaleDateString()}</td>
                        <td style={{ padding: 12 }}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <button type="button" onClick={() => navigate(`/acadex/trial-requests/${r.id}`)} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.76rem' }}>
                              View
                            </button>
                            <a href={`tel:${r.contactPhone}`} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.76rem', textDecoration: 'none' }}>
                              Call
                            </a>
                            {r.status === 'Pending' && (
                              <>
                                <button type="button" onClick={() => openApproveModal(r)} className="portal-btn-primary" style={{ padding: '4px 10px', fontSize: '0.76rem' }}>
                                  Approve
                                </button>
                                <button type="button" onClick={() => setRejectTarget(r)} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.76rem', color: '#b91c1c' }}>
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Approve Popup */}
      {approveTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 560, width: '100%', padding: 24, maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.1rem', fontWeight: 800 }}>Approve Trial Request</h3>
            {approvedResult ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', padding: 14, borderRadius: 12, color: '#065f46', fontSize: '0.86rem' }}>
                  <strong>School provisioned!</strong> Invite expires in 24 hours.
                </div>
                <div style={{ fontSize: '0.82rem' }}>
                  <strong>Portal URL:</strong> {approvedResult.portalUrl}<br />
                  <strong>Invite Link:</strong> <code style={{ wordBreak: 'break-all' }}>{approvedResult.inviteUrl}</code>
                </div>
                <textarea readOnly rows={4} value={approvedResult.whatsappBody} className="portal-input" style={{ fontSize: '0.8rem' }} />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <a
                    href={`https://wa.me/${approveForm.adminPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(approvedResult.whatsappBody)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="portal-btn-primary"
                    style={{ padding: '8px 14px', textDecoration: 'none', borderRadius: 8 }}
                  >
                    Open WhatsApp Message
                  </a>
                  <button type="button" onClick={() => { setApproveTarget(null); setApprovedResult(null); }} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmApprove} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>School Name</label>
                    <input required className="portal-input" value={approveForm.schoolName} onChange={e => setApproveForm(f => ({ ...f, schoolName: e.target.value }))} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Subdomain (.acadex.co.zw)</label>
                    <input required className="portal-input" value={approveForm.subdomain} onChange={e => setApproveForm(f => ({ ...f, subdomain: slugify(e.target.value) }))} />
                    <div style={{ fontSize: '0.75rem', marginTop: 3, color: subdomainAvailable === false ? '#dc2626' : '#059669' }}>
                      {checkingSubdomain ? 'Checking availability...' : subdomainAvailable === true ? `Available: ${approveForm.subdomain}.acadex.co.zw` : subdomainAvailable === false ? 'Subdomain already taken' : ''}
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>City</label>
                    <input required className="portal-input" value={approveForm.city} onChange={e => setApproveForm(f => ({ ...f, city: e.target.value }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Plan</label>
                    <select className="portal-input" value={approveForm.planId} onChange={e => setApproveForm(f => ({ ...f, planId: e.target.value }))}>
                      {plans.map(p => <option key={p.id} value={p.id}>{p.name} (${p.priceMonthly}/mo)</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Trial Days</label>
                    <input type="number" min={1} max={60} className="portal-input" value={approveForm.trialDays} onChange={e => setApproveForm(f => ({ ...f, trialDays: Number(e.target.value) || 14 }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Max Students in Trial</label>
                    <input type="number" min={1} className="portal-input" value={approveForm.maxStudents} onChange={e => setApproveForm(f => ({ ...f, maxStudents: Number(e.target.value) || 50 }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Admin Name</label>
                    <input required className="portal-input" value={approveForm.adminName} onChange={e => setApproveForm(f => ({ ...f, adminName: e.target.value }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Admin Phone</label>
                    <input required className="portal-input" value={approveForm.adminPhone} onChange={e => setApproveForm(f => ({ ...f, adminPhone: e.target.value }))} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Admin Email</label>
                    <input required type="email" className="portal-input" value={approveForm.adminEmail} onChange={e => setApproveForm(f => ({ ...f, adminEmail: e.target.value }))} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 16, marginTop: 4, fontSize: '0.84rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input type="checkbox" checked={approveForm.sendEmail} onChange={e => setApproveForm(f => ({ ...f, sendEmail: e.target.checked }))} />
                    Send Invite via Email
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input type="checkbox" checked={approveForm.sendWhatsApp} onChange={e => setApproveForm(f => ({ ...f, sendWhatsApp: e.target.checked }))} />
                    Send Invite via WhatsApp
                  </label>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  <button type="button" onClick={() => setApproveTarget(null)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                  <button type="submit" disabled={saving || subdomainAvailable === false} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>
                    {saving ? 'Provisioning...' : 'Confirm & Approve'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Reject Popup */}
      {rejectTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 440, width: '100%', padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', fontWeight: 800 }}>Reject Trial Request — {rejectTarget.schoolName}</h3>
            <form onSubmit={handleConfirmReject} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Reason *</label>
                <select className="portal-input" value={rejectReason} onChange={e => setRejectReason(e.target.value)}>
                  {REJECTION_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700 }}>Optional Note</label>
                <textarea rows={3} className="portal-input" value={rejectNote} onChange={e => setRejectNote(e.target.value)} placeholder="Additional details for the applicant..." />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setRejectTarget(null)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8, background: '#dc2626' }}>
                  {saving ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

