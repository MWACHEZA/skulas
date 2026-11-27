import React, { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';

interface GovtStaff {
  id: string;
  name: string;
  email: string;
  role: string;
  employmentType: string;
  ecNumber: string | null;
  salaryDisplay: string;
}

interface SchoolPaidStaff {
  id: string;
  name: string;
  email: string;
  role: string;
  employmentType: string;
  salaryAmount: number;
  isIntern: boolean;
}

interface PayslipRow {
  id: string;
  periodLabel: string;
  basicSalary: number;
  nssaDeduction: number;
  payeDeduction: number;
  netPay: number;
  paymentMethod: string;
  status: string;
  isInternAllowance: boolean;
  createdAt: string;
  staff: { id: string; name: string; role: string; employmentType: string | null };
}

export default function PayrollModePage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const role = (user?.role || '').toUpperCase();
  const isBlockedRole = Boolean(role && !['SCHOOL_ADMIN', 'BURSAR', 'SUPER_ADMIN'].includes(role));

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [payrollMode, setPayrollMode] = useState('Mixed');
  const [readOnly, setReadOnly] = useState(false);
  const [tab, setTab] = useState<'school_paid' | 'govt_paid' | 'history'>('school_paid');

  const [govtStaff, setGovtStaff] = useState<GovtStaff[]>([]);
  const [schoolStaff, setSchoolStaff] = useState<SchoolPaidStaff[]>([]);
  const [payslips, setPayslips] = useState<PayslipRow[]>([]);

  const [showPayslipModal, setShowPayslipModal] = useState(false);
  const [form, setForm] = useState({
    staffId: '',
    periodLabel: new Date().toISOString().slice(0, 7),
    basicSalary: '350',
    transportAllowance: '0',
    overtimeAllowance: '0',
    loanDeduction: '0',
    advanceDeduction: '0',
    calculateNssaPaye: false,
    paymentMethod: 'EcoCash'
  });

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/payroll-mode/overview');
      setPayrollMode(data.school?.payrollMode || 'Mixed');
      setReadOnly(Boolean(data.readOnly));
      setGovtStaff(data.govtPaidStaff || []);
      setSchoolStaff(data.schoolPaidStaff || []);
      setPayslips(data.payslips || []);
    } catch {
      showToast('Failed to load payroll data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!isBlockedRole) loadOverview();
  }, [loadOverview, isBlockedRole]);

  // Security Test #5: Teacher cannot open Payslips page -> redirected to dashboard
  if (isBlockedRole) {
    const dest = role === 'TEACHER' ? '/teacher/dashboard' : role === 'PARENT' ? '/parent/dashboard' : '/student/dashboard';
    return <Navigate to={dest} replace />;
  }

  const openGenerateFor = (s: SchoolPaidStaff) => {
    setForm(f => ({ ...f, staffId: s.id, basicSalary: String(s.salaryAmount || 0) }));
    setShowPayslipModal(true);
  };

  const grossPreview = (Number(form.basicSalary) || 0) + (Number(form.transportAllowance) || 0) + (Number(form.overtimeAllowance) || 0);
  const nssaPreview = form.calculateNssaPaye ? Math.round(grossPreview * 0.045 * 100) / 100 : 0;
  const netPreview = Math.max(0, Math.round((grossPreview - (Number(form.loanDeduction) || 0) - (Number(form.advanceDeduction) || 0) - nssaPreview) * 100) / 100);

  const handleGeneratePayslip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || readOnly) return;
    setBusy(true);
    try {
      await api.post('/api/payroll-mode/payslips', {
        staffId: form.staffId,
        periodLabel: form.periodLabel,
        basicSalary: Number(form.basicSalary) || 0,
        allowances: { transport: Number(form.transportAllowance) || 0, overtime: Number(form.overtimeAllowance) || 0 },
        deductions: { loan: Number(form.loanDeduction) || 0, advance: Number(form.advanceDeduction) || 0 },
        calculateNssaPaye: form.calculateNssaPaye,
        paymentMethod: form.paymentMethod,
        status: 'Paid'
      });
      showToast('Payslip generated & marked Paid!', 'success');
      setShowPayslipModal(false);
      loadOverview();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to generate payslip', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkGenerate = async () => {
    if (busy || readOnly) return;
    if (!window.confirm(`Generate payslips for all ${schoolStaff.length} school-paid staff for ${form.periodLabel}?`)) return;
    setBusy(true);
    try {
      const { data } = await api.post('/api/payroll-mode/payslips/bulk', {
        periodLabel: form.periodLabel,
        calculateNssaPaye: form.calculateNssaPaye,
        paymentMethod: 'Bank'
      });
      showToast(`Generated ${data.count} school-paid payslips!`, 'success');
      loadOverview();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Bulk generation failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>Loading Payroll &amp; Payslips...</div>;

  if (payrollMode === 'Govt Only') {
    return (
      <div style={{ maxWidth: 680, margin: '30px auto', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 32, textAlign: 'center' }}>
        <h2 style={{ margin: '0 0 8px' }}>Payroll Mode: Government Only</h2>
        <p style={{ color: '#64748b' }}>All staff salaries at this school are managed and paid directly by the Government. School payslips are disabled.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900, color: '#0f172a' }}>Payroll &amp; Payslips ({payrollMode})</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Government-paid staff are strictly separated from school-paid staff. Payslips are generated only for school-paid staff &amp; interns.
          </p>
        </div>
        {!readOnly && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy} onClick={handleBulkGenerate} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 10 }}>
              Bulk Generate Month
            </button>
            <button type="button" onClick={() => setShowPayslipModal(true)} className="portal-btn-primary" style={{ padding: '8px 14px', borderRadius: 10 }}>
              + Generate Payslip
            </button>
          </div>
        )}
      </div>

      <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12, alignSelf: 'flex-start' }}>
        <button type="button" onClick={() => setTab('school_paid')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'school_paid' ? '#0f172a' : 'transparent', color: tab === 'school_paid' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          School Paid Staff ({schoolStaff.length})
        </button>
        {payrollMode === 'Mixed' && (
          <button type="button" onClick={() => setTab('govt_paid')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'govt_paid' ? '#0f172a' : 'transparent', color: tab === 'govt_paid' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
            Government Paid Staff ({govtStaff.length})
          </button>
        )}
        <button type="button" onClick={() => setTab('history')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'history' ? '#0f172a' : 'transparent', color: tab === 'history' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
          Payslip History ({payslips.length})
        </button>
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
        {tab === 'govt_paid' ? (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Staff Member</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Employment Type</th>
                <th style={{ padding: 12, textAlign: 'left' }}>EC Number</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Payroll Source</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Salary</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {govtStaff.map(s => (
                <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontWeight: 700 }}>{s.name} ({s.role})</td>
                  <td style={{ padding: 12 }}>{s.employmentType}</td>
                  <td style={{ padding: 12 }}>{s.ecNumber || '—'}</td>
                  <td style={{ padding: 12 }}>
                    <span style={{ background: '#fef3c7', color: '#92400e', padding: '3px 9px', borderRadius: 999, fontSize: '0.74rem', fontWeight: 800 }}>
                      Paid By Government
                    </span>
                  </td>
                  <td style={{ padding: 12, color: '#64748b', fontStyle: 'italic' }}>{s.salaryDisplay}</td>
                  <td style={{ padding: 12 }}>
                    <button type="button" disabled title="Government-paid staff cannot receive school payslips" className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem', opacity: 0.5, cursor: 'not-allowed' }}>
                      Generate Payslip
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'school_paid' ? (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Staff Member</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Employment Type</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Basic Salary / Allowance</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {schoolStaff.map(s => (
                <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontWeight: 700 }}>{s.name} ({s.role})</td>
                  <td style={{ padding: 12 }}>{s.employmentType}{s.isIntern ? ' (Allowance Slip)' : ''}</td>
                  <td style={{ padding: 12, fontWeight: 700 }}>${s.salaryAmount.toFixed(2)}</td>
                  <td style={{ padding: 12 }}>
                    {!readOnly && (
                      <button type="button" onClick={() => openGenerateFor(s)} className="portal-btn-primary" style={{ padding: '4px 10px', fontSize: '0.76rem' }}>
                        Generate Payslip
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Staff</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Period</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Basic</th>
                <th style={{ padding: 12, textAlign: 'left' }}>NSSA / PAYE</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Net Pay</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Method</th>
              </tr>
            </thead>
            <tbody>
              {payslips.map(p => (
                <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontWeight: 700 }}>{p.staff.name}{p.isInternAllowance ? ' (Allowance)' : ''}</td>
                  <td style={{ padding: 12 }}>{p.periodLabel}</td>
                  <td style={{ padding: 12 }}>${p.basicSalary.toFixed(2)}</td>
                  <td style={{ padding: 12 }}>${(p.nssaDeduction + p.payeDeduction).toFixed(2)}</td>
                  <td style={{ padding: 12, fontWeight: 800, color: '#059669' }}>${p.netPay.toFixed(2)}</td>
                  <td style={{ padding: 12 }}>{p.paymentMethod} ({p.status})</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showPayslipModal && !readOnly && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 500, width: '100%', padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.08rem', fontWeight: 800 }}>Generate School-Paid Payslip</h3>
            <form onSubmit={handleGeneratePayslip} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>School-Paid Staff Member *</label>
                <select required className="portal-input" value={form.staffId} onChange={e => setForm(f => ({ ...f, staffId: e.target.value }))}>
                  <option value="">-- Select staff --</option>
                  {schoolStaff.map(s => <option key={s.id} value={s.id}>{s.name} ({s.employmentType})</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Period *</label>
                <input required className="portal-input" value={form.periodLabel} onChange={e => setForm(f => ({ ...f, periodLabel: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Basic Salary ($)</label>
                <input required type="number" step="0.01" className="portal-input" value={form.basicSalary} onChange={e => setForm(f => ({ ...f, basicSalary: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Transport Allowance ($)</label>
                <input type="number" step="0.01" className="portal-input" value={form.transportAllowance} onChange={e => setForm(f => ({ ...f, transportAllowance: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Overtime ($)</label>
                <input type="number" step="0.01" className="portal-input" value={form.overtimeAllowance} onChange={e => setForm(f => ({ ...f, overtimeAllowance: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Loan / Advance Deduction ($)</label>
                <input type="number" step="0.01" className="portal-input" value={form.loanDeduction} onChange={e => setForm(f => ({ ...f, loanDeduction: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Payment Method</label>
                <select className="portal-input" value={form.paymentMethod} onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))}>
                  <option value="EcoCash">EcoCash</option>
                  <option value="Bank">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>
              <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
                <input type="checkbox" checked={form.calculateNssaPaye} onChange={e => setForm(f => ({ ...f, calculateNssaPaye: e.target.checked }))} />
                Calculate NSSA 4.5% + PAYE automatically
              </label>
              <div style={{ gridColumn: '1 / -1', background: '#f8fafc', padding: 10, borderRadius: 10, fontSize: '0.86rem', fontWeight: 800, color: '#059669' }}>
                Estimated Net Pay: ${netPreview.toFixed(2)}
              </div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" onClick={() => setShowPayslipModal(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                <button type="submit" disabled={busy} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>
                  {busy ? 'Generating...' : 'Generate PDF + Mark As Paid'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

