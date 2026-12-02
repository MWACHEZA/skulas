import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { SkeletonLoader } from '../../../components/shared';
import '../../../styles/portal.css';

export default function SystemConfigCommunication() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'SCHOOL_ADMIN' || user?.role === 'SUPER_ADMIN';
  const isBursar = user?.role === 'BURSAR';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Password / Secret reset toggles
  const [resetSmtpPass, setResetSmtpPass] = useState(false);
  const [resetWaToken, setResetWaToken] = useState(false);
  const [resetPaynowKey, setResetPaynowKey] = useState(false);

  // Form State
  const [config, setConfig] = useState({
    // Email (SMTP)
    smtpEmail: '',
    smtpHost: '',
    smtpPort: 465,
    smtpPassword: '',
    smtpSsl: true,

    // SMS & WhatsApp
    countryPhoneCode: '263',
    smsGatewayProvider: 'BulkSMS_ZW',
    smsSenderId: '',
    smsApiKey: '',
    whatsappApiUrl: 'https://graph.facebook.com/v19.0',
    whatsappAccessToken: '',
    paynowMerchantId: '',
    paynowMerchantKey: '',

    // Optional Integrations
    liveChatEnabled: false,

    // Advanced / Canonical URL
    systemUrl: '',
    shortCode: user?.schoolCode || 'school'
  });

  // Request Custom Domain / Subdomain Modal State
  const [showDomainModal, setShowDomainModal] = useState(false);
  const [submittingDomainReq, setSubmittingDomainReq] = useState(false);
  const [domainReqForm, setDomainReqForm] = useState({
    requestType: 'Custom Domain',
    requestedDomain: '',
    notes: ''
  });

  // Cost-Saving Communication Ladder & Ready-to-Paste Templates Modal
  const [schoolDisplayName, setSchoolDisplayName] = useState(user?.schoolName || 'Your School');
  const [usage, setUsage] = useState({ smsSentThisMonth: 0, whatsappSentThisMonth: 0, emailSentThisMonth: 0 });
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);

  // Delivery Log & Retry Failed Popup Modal
  const [showDeliveryLogModal, setShowDeliveryLogModal] = useState(false);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [logChannelFilter, setLogChannelFilter] = useState<'ALL' | 'Email' | 'WhatsApp' | 'SMS'>('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<'ALL' | 'COMPLETED' | 'PENDING' | 'FAILED' | 'CAP_EXCEEDED'>('ALL');
  const [deliverySummary, setDeliverySummary] = useState({ completed: 0, pending: 0, failed: 0, capExceeded: 0 });
  const [deliveryItems, setDeliveryItems] = useState<Array<{
    id: string;
    type: string;
    recipientEmail?: string | null;
    recipientPhone?: string | null;
    template?: string | null;
    status: string;
    retries: number;
    errorDetails?: string | null;
    createdAt: string;
  }>>([]);
  const [ladder, setLadder] = useState({
    enabled: true,
    alwaysEmailAndPortal: true,
    whatsappPrimary: true,
    smsFallbackOnly: true,
    quietHoursEnabled: true,
    quietHoursStart: '19:00',
    quietHoursEnd: '08:00',
    batchDailyAt: '08:00',
    smsMonthlyCap: 500,
    whatsappMonthlyCap: 2000,
    whatsappPhoneNumberId: '',
    whatsappBusinessAccountId: ''
  });

  const fetchConfig = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/schools/settings');
      const data = res.data || {};
      const school = data.school || {};

      const host = window.location.hostname;
      const rootDomain = host.includes('.') && !host.includes('localhost')
        ? host.split('.').slice(-2).join('.')
        : 'acadex.co.zw';
      const sub = (school.subdomain || school.slug || school.code || user?.schoolCode || 'school').toLowerCase();
      const autoCanonical = `https://${sub}.${rootDomain}`;
      const resolvedSystemUrl =
        data.systemUrl && !String(data.systemUrl).includes('skulas.co.zw')
          ? data.systemUrl
          : autoCanonical;

      if (school.name) setSchoolDisplayName(school.name);
      if (data.communicationUsage) setUsage(data.communicationUsage);
      if (data.communicationLadder) {
        setLadder(prev => ({ ...prev, ...data.communicationLadder }));
      }

      setConfig({
        smtpEmail: data.smtpEmail || '',
        smtpHost: data.smtpHost || '',
        smtpPort: data.smtpPort || 465,
        smtpPassword: '',
        smtpSsl: data.smtpSsl !== undefined ? data.smtpSsl : true,

        countryPhoneCode: data.countryPhoneCode || '263',
        smsGatewayProvider: data.smsGatewayProvider || 'BulkSMS_ZW',
        smsSenderId: data.smsSenderId || school.code || '',
        smsApiKey: '',
        whatsappApiUrl: data.whatsappApiUrl || 'https://graph.facebook.com/v19.0',
        whatsappAccessToken: '',
        paynowMerchantId: data.paynowMerchantId || '',
        paynowMerchantKey: '',

        liveChatEnabled: !!data.liveChatEnabled,

        systemUrl: resolvedSystemUrl,
        shortCode: school.subdomain || school.code || user?.schoolCode || 'school'
      });
    } catch (err) {
      console.error('Failed to load communication configuration', err);
      showToast('Failed to load communication settings', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, user?.schoolCode]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showToast('Permission denied: Only School Administrators can modify institutional communication configuration.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        smtpEmail: config.smtpEmail,
        smtpHost: config.smtpHost,
        smtpPort: config.smtpPort,
        smtpSsl: config.smtpSsl,
        countryPhoneCode: config.countryPhoneCode,
        smsGatewayProvider: config.smsGatewayProvider,
        smsSenderId: config.smsSenderId,
        whatsappApiUrl: config.whatsappApiUrl,
        paynowMerchantId: config.paynowMerchantId,
        liveChatEnabled: config.liveChatEnabled,
        communicationLadder: ladder
      };

      if (resetSmtpPass && config.smtpPassword) {
        payload.smtpPassword = config.smtpPassword;
      }
      if (resetWaToken && config.whatsappAccessToken) {
        payload.whatsappAccessToken = config.whatsappAccessToken;
      }
      if (resetPaynowKey && config.paynowMerchantKey) {
        payload.paynowMerchantKey = config.paynowMerchantKey;
      }

      await api.patch('/api/schools/settings', payload);
      showToast('Communication gateways saved and audit-logged successfully!', 'success');
      setResetSmtpPass(false);
      setResetWaToken(false);
      setResetPaynowKey(false);
      fetchConfig();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to save communication configuration', 'error');
    } finally {
      setSaving(false);
    }
  };

  const fetchDeliveryLogs = async (type = logChannelFilter, status = logStatusFilter) => {
    setDeliveryLoading(true);
    try {
      const res = await api.get('/api/schools/notification-queue', { params: { type, status } });
      setDeliverySummary(res.data?.summary || { completed: 0, pending: 0, failed: 0, capExceeded: 0 });
      setDeliveryItems(res.data?.items || []);
    } catch {
      showToast('Failed to load delivery logs', 'error');
    } finally {
      setDeliveryLoading(false);
    }
  };

  const handleRetryNotification = async (jobId?: string) => {
    setRetryingId(jobId || 'ALL');
    try {
      const payload = jobId
        ? { jobId }
        : { retryAllFailed: true, type: logChannelFilter };
      const res = await api.post('/api/schools/notification-queue/retry', payload);
      showToast(res.data?.message || 'Queued for retry!', 'success');
      fetchDeliveryLogs();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Retry failed', 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const handleSendTestEmail = async () => {
    const target = window.prompt('Send test email to which address?', config.smtpEmail || '');
    if (!target || !target.trim()) return;
    setSendingTestEmail(true);
    try {
      const res = await api.post('/api/schools/test-email', { to: target.trim() });
      showToast(res.data?.message || `Test email sent to ${target}!`, 'success');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Test email failed', 'error');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleRequestDomainChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainReqForm.requestedDomain.trim()) {
      showToast('Please enter the requested domain or subdomain.', 'error');
      return;
    }
    setSubmittingDomainReq(true);
    try {
      await api.post('/api/support', {
        title: `${domainReqForm.requestType} Request: ${domainReqForm.requestedDomain.trim()}`,
        category: 'network',
        priority: 'high',
        description: `Current Canonical URL: ${config.systemUrl}\nRequest Type: ${domainReqForm.requestType}\nRequested Domain/Subdomain: ${domainReqForm.requestedDomain.trim()}\nDNS / Ownership Notes: ${domainReqForm.notes.trim() || 'None provided'}`
      });
      showToast('Domain change request submitted to ACADEX Super Admin!', 'success');
      setShowDomainModal(false);
      setDomainReqForm({ requestType: 'Custom Domain', requestedDomain: '', notes: '' });
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to submit domain request', 'error');
    } finally {
      setSubmittingDomainReq(false);
    }
  };

  if (!isAdmin && !isBursar) {
    return (
      <div className="portal-container" style={{ padding: 48, textAlign: 'center' }}>
        <i className="fas fa-lock fa-3x" style={{ color: '#ef4444', marginBottom: 16 }} />
        <h2 style={{ color: '#1e293b' }}>Access Restricted</h2>
        <p style={{ color: '#64748b' }}>Institutional system communications are strictly restricted to School Administrators.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ padding: 24 }}>
        <SkeletonLoader type="form" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {isBursar && (
        <div style={{ padding: '12px 16px', borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e40af', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 10 }}>
          <i className="fas fa-info-circle" />
          <span>Read-only overview for Bursar financial oversight. Modifications require School Administrator authorization.</span>
        </div>
      )}

      {/* Top Action Bar */}
      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 8, background: '#e0e7ff', color: '#4338ca', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}>
              <i className="fas fa-broadcast-tower" />
            </div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#1e293b' }}>
              SMS, Email &amp; Payment Gateway Configuration
            </h2>
          </div>
          <p style={{ margin: '6px 0 0', color: '#64748b', fontSize: '0.88rem' }}>
            Configure institutional dispatch credentials for automated report card delivery, parent SMS notifications, WhatsApp API, and online fee settlements.
          </p>
        </div>

        {isAdmin && (
          <button
            type="submit"
            disabled={saving}
            className="portal-btn-primary"
            style={{
              padding: '10px 24px',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: '0.9rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: '#4f46e5',
              borderColor: '#4f46e5',
              color: '#fff',
              cursor: saving ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 12px rgba(79, 70, 229, 0.2)'
            }}
          >
            <i className={`fas ${saving ? 'fa-spinner fa-spin' : 'fa-save'}`} />
            {saving ? 'Saving Gateways...' : 'Save All Gateways'}
          </button>
        )}
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* SECTION 1: SMTP EMAIL DELIVERY */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="portal-card" style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 16px', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="fas fa-at" style={{ color: '#4f46e5' }} /> SMTP Institutional Email Delivery
        </h3>
        <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: -8, marginBottom: 20 }}>
          Encrypted credentials used for automated report card dispatch, termly invoices, and password resets.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 16 }}>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Sender Email Address *</label>
            <input
              type="email"
              required
              disabled={isBursar}
              placeholder="notifications@school.ac.zw"
              className="portal-input"
              value={config.smtpEmail}
              onChange={e => setConfig({ ...config, smtpEmail: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>SMTP Host Server *</label>
            <input
              type="text"
              required
              disabled={isBursar}
              placeholder="smtp.office365.com or smtp.gmail.com"
              className="portal-input"
              value={config.smtpHost}
              onChange={e => setConfig({ ...config, smtpHost: e.target.value })}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Port</label>
            <input
              type="number"
              disabled={isBursar}
              className="portal-input"
              value={config.smtpPort}
              onChange={e => setConfig({ ...config, smtpPort: parseInt(e.target.value) || 465 })}
            />
          </div>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>SSL / TLS Encryption</label>
            <div style={{ display: 'flex', alignItems: 'center', height: 42 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: isBursar ? 'default' : 'pointer', fontSize: '0.9rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  disabled={isBursar}
                  checked={config.smtpSsl}
                  onChange={e => setConfig({ ...config, smtpSsl: e.target.checked })}
                />
                Enforce SSL/TLS
              </label>
            </div>
          </div>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>SMTP Password</label>
            {!resetSmtpPass ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="password"
                  disabled
                  value="••••••••••••••••"
                  className="portal-input"
                  style={{ background: '#f1f5f9', color: '#94a3b8' }}
                />
                {!isBursar && (
                  <button
                    type="button"
                    onClick={() => setResetSmtpPass(true)}
                    className="portal-btn"
                    style={{ padding: '8px 12px', fontSize: '0.8rem', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd' }}
                  >
                    Reset
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="password"
                  placeholder="Enter new password"
                  autoFocus
                  className="portal-input"
                  value={config.smtpPassword}
                  onChange={e => setConfig({ ...config, smtpPassword: e.target.value })}
                />
                <button
                  type="button"
                  onClick={() => { setResetSmtpPass(false); setConfig({ ...config, smtpPassword: '' }); }}
                  className="portal-btn"
                  style={{ padding: '8px 12px', fontSize: '0.8rem', background: '#f1f5f9', color: '#64748b' }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* SECTION 2: CELLULAR SMS & BULK MESSAGING GATEWAY */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="portal-card" style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="fas fa-sms" style={{ color: '#0284c7' }} /> Cellular SMS Gateway Configuration
        </h3>
        <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: -6, marginBottom: 16 }}>
          Automated SMS alerts dispatched to parents for daily attendance roll-call, disciplinary summons, and urgent school notices.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Default Country Dial Code</label>
            <input
              type="text"
              disabled={isBursar}
              placeholder="263"
              className="portal-input"
              value={config.countryPhoneCode}
              onChange={e => setConfig({ ...config, countryPhoneCode: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>SMS Gateway Provider</label>
            <select
              disabled={isBursar}
              className="portal-input"
              value={config.smsGatewayProvider}
              onChange={e => setConfig({ ...config, smsGatewayProvider: e.target.value })}
            >
              <option value="BulkSMS_ZW">BulkSMS Zimbabwe</option>
              <option value="Twilio">Twilio</option>
              <option value="AfricaTalking">Africa's Talking</option>
              <option value="EconetDirect">Econet SMS Direct</option>
            </select>
          </div>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Sender ID / Alpha Tag (Max 11 chars)</label>
            <input
              type="text"
              disabled={isBursar}
              maxLength={11}
              placeholder="ST_GEORGES"
              className="portal-input"
              value={config.smsSenderId}
              onChange={e => setConfig({ ...config, smsSenderId: e.target.value.toUpperCase() })}
            />
          </div>
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* SECTION 3: META WHATSAPP CLOUD API */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="portal-card" style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="fab fa-whatsapp" style={{ color: '#22c55e' }} /> Meta WhatsApp Cloud API
        </h3>
        <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: -6, marginBottom: 16 }}>
          Direct official WhatsApp messages dispatched to parent contact numbers with digital invoice links and fee balance reminders.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Graph API Endpoint</label>
            <input
              type="text"
              disabled={isBursar}
              className="portal-input"
              value={config.whatsappApiUrl}
              onChange={e => setConfig({ ...config, whatsappApiUrl: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Permanent Access Token</label>
            {!resetWaToken ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="password"
                  disabled
                  value="••••••••••••••••••••••••"
                  className="portal-input"
                  style={{ background: '#f1f5f9', color: '#94a3b8' }}
                />
                {!isBursar && (
                  <button
                    type="button"
                    onClick={() => setResetWaToken(true)}
                    className="portal-btn"
                    style={{ padding: '8px 12px', fontSize: '0.8rem', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd' }}
                  >
                    Reset Token
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="password"
                  placeholder="Paste new Meta access token"
                  autoFocus
                  className="portal-input"
                  value={config.whatsappAccessToken}
                  onChange={e => setConfig({ ...config, whatsappAccessToken: e.target.value })}
                />
                <button
                  type="button"
                  onClick={() => { setResetWaToken(false); setConfig({ ...config, whatsappAccessToken: '' }); }}
                  className="portal-btn"
                  style={{ padding: '8px 12px', fontSize: '0.8rem', background: '#f1f5f9', color: '#64748b' }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* SECTION 4: PAYNOW PAYMENT GATEWAY */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="portal-card" style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="fas fa-credit-card" style={{ color: '#059669' }} /> Paynow Payment Gateway (Fee Collections)
        </h3>
        <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: -6, marginBottom: 16 }}>
          For parent online fee settlement and wallet top-ups via EcoCash, OneMoney, Visa, and Mastercard. (Not used for staff payroll).
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Paynow Integration ID</label>
            <input
              type="text"
              disabled={isBursar}
              placeholder="e.g. 12948"
              className="portal-input"
              value={config.paynowMerchantId}
              onChange={e => setConfig({ ...config, paynowMerchantId: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Paynow Integration Key</label>
            {!resetPaynowKey ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="password"
                  disabled
                  value="••••••••••••••••"
                  className="portal-input"
                  style={{ background: '#f1f5f9', color: '#94a3b8' }}
                />
                {!isBursar && (
                  <button
                    type="button"
                    onClick={() => setResetPaynowKey(true)}
                    className="portal-btn"
                    style={{ padding: '8px 12px', fontSize: '0.8rem', background: '#e0f2fe', color: '#0369a1', border: '1px solid #bae6fd' }}
                  >
                    Reset Key
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  type="password"
                  placeholder="Paste new integration key"
                  autoFocus
                  className="portal-input"
                  value={config.paynowMerchantKey}
                  onChange={e => setConfig({ ...config, paynowMerchantKey: e.target.value })}
                />
                <button
                  type="button"
                  onClick={() => { setResetPaynowKey(false); setConfig({ ...config, paynowMerchantKey: '' }); }}
                  className="portal-btn"
                  style={{ padding: '8px 12px', fontSize: '0.8rem', background: '#f1f5f9', color: '#64748b' }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* SECTION 5: WEBHOOKS & API ACCESS */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="portal-card" style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 16px', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="fas fa-plug" style={{ color: '#4f46e5' }} /> Webhooks &amp; Institutional API Access
        </h3>
        <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: -8, marginBottom: 20 }}>
          Connect third-party accounting software, custom LMS, or biometric attendance turnstiles with tenant webhook dispatches.
        </p>

        <div style={{ padding: '20px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb', flexShrink: 0 }}>
              <i className="fas fa-network-wired fa-lg" />
            </div>
            <div>
              <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.95rem' }}>External Webhook Event Dispatcher</div>
              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 4 }}>
                Dispatches cryptographically signed JSON payloads upon attendance check-in, fee settlement, and grade submission events. Configured via custom tenant API integrations.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* SECTION 6: CANONICAL SUBDOMAIN & NETWORK ROUTING */}
      {/* ───────────────────────────────────────────────────────────── */}
      <div className="portal-card" style={{ background: '#fff', borderRadius: 12, padding: 24, border: '1px solid #e2e8f0' }}>
        <h3 style={{ margin: '0 0 16px', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="fas fa-link" style={{ color: '#0284c7' }} /> Advanced Network &amp; Canonical Subdomain
        </h3>

        <div style={{ marginBottom: 20 }}>
          <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Canonical Institutional URL</label>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              disabled
              value={config.systemUrl}
              className="portal-input"
              style={{ background: '#f8fafc', color: '#334155', fontWeight: 600, maxWidth: 460 }}
            />
            <span className="portal-badge info" style={{ fontWeight: 700, padding: '6px 12px', background: '#e0f2fe', color: '#0369a1', borderRadius: 6 }}>
              Managed by Platform DNS
            </span>
            {isAdmin && (
              <button
                type="button"
                className="portal-btn-secondary"
                onClick={() => setShowDomainModal(true)}
                style={{ padding: '7px 14px', fontSize: '0.82rem', borderRadius: 8, fontWeight: 700 }}
              >
                <i className="fas fa-globe" style={{ marginRight: 6 }}></i>
                Request Custom Domain / Subdomain Change
              </button>
            )}
          </div>
          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 6, maxWidth: 640 }}>
            This canonical subdomain is auto-provisioned based on your institutional identifier (<strong>{config.shortCode}</strong>). To prevent broken authentication redirects and broken email links, custom apex domains must be verified by the platform Super Administrator.
          </div>
        </div>

        <div style={{ padding: 16, borderRadius: 8, background: '#f1f5f9', border: '1px solid #e2e8f0', fontSize: '0.85rem', color: '#475569' }}>
          <strong>Multi-School Subdomain Provisioning:</strong> Wildcard routing and automated SSL encryption are managed centrally. Institutional admins cannot manually alter domain strings to prevent tenant isolation breaches.
        </div>
      </div>

      {/* Cost-Saving Communication Ladder (Zimbabwe Best Practice) */}
      <div className="portal-card" style={{ padding: 24, marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              <i className="fas fa-layer-group" style={{ color: '#059669', marginRight: 8 }}></i>
              Cost-Saving Communication Ladder (Portal &rarr; Email &rarr; WhatsApp &rarr; SMS Fallback)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
              Keep messaging bills 70–80% lower: send free Portal + Email first, WhatsApp Business Cloud API for daily parent alerts, and SMS strictly as fallback/emergency.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="portal-btn-secondary"
              disabled={sendingTestEmail}
              onClick={handleSendTestEmail}
              style={{ padding: '8px 14px', borderRadius: 10, fontSize: '0.82rem' }}
            >
              <i className="fas fa-paper-plane" style={{ marginRight: 6, color: '#059669' }}></i>
              {sendingTestEmail ? 'Sending...' : 'Send Test Email'}
            </button>
            <button
              type="button"
              className="portal-btn-secondary"
              onClick={() => {
                setShowDeliveryLogModal(true);
                fetchDeliveryLogs();
              }}
              style={{ padding: '8px 14px', borderRadius: 10, fontSize: '0.82rem' }}
            >
              <i className="fas fa-history" style={{ marginRight: 6 }}></i>
              Delivery Log &amp; Retry Failed
            </button>
            <button
              type="button"
              className="portal-btn-primary"
              onClick={() => setShowTemplatesModal(true)}
              style={{ padding: '8px 14px', borderRadius: 10, fontSize: '0.82rem' }}
            >
              <i className="fas fa-copy" style={{ marginRight: 6 }}></i>
              Ready-to-Paste Templates (5 WA + 3 Email)
            </button>
          </div>
        </div>

        {/* Monthly Usage vs Caps Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, marginBottom: 16 }}>
          <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: 12 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#15803d', textTransform: 'uppercase' }}>1. Portal &amp; Email (Free)</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#065f46', marginTop: 2 }}>{usage.emailSentThisMonth} sent this month</div>
          </div>
          <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: 12 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase' }}>2. WhatsApp Cloud API</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#1e3a8a', marginTop: 2 }}>{usage.whatsappSentThisMonth} / {ladder.whatsappMonthlyCap} cap</div>
          </div>
          <div style={{ background: usage.smsSentThisMonth >= ladder.smsMonthlyCap ? '#fef2f2' : '#fffbeb', border: `1px solid ${usage.smsSentThisMonth >= ladder.smsMonthlyCap ? '#fecaca' : '#fde68a'}`, borderRadius: 10, padding: 12 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: usage.smsSentThisMonth >= ladder.smsMonthlyCap ? '#dc2626' : '#b45309', textTransform: 'uppercase' }}>3. SMS Fallback Only</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0f172a', marginTop: 2 }}>{usage.smsSentThisMonth} / {ladder.smsMonthlyCap} cap</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Meta WhatsApp Phone Number ID</label>
            <input className="portal-input" placeholder="From Meta Business Manager" value={ladder.whatsappPhoneNumberId} onChange={e => setLadder(l => ({ ...l, whatsappPhoneNumberId: e.target.value }))} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Meta Business Account ID (WABA)</label>
            <input className="portal-input" placeholder="WABA ID" value={ladder.whatsappBusinessAccountId} onChange={e => setLadder(l => ({ ...l, whatsappBusinessAccountId: e.target.value }))} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Monthly SMS Cap</label>
            <input type="number" min={0} className="portal-input" value={ladder.smsMonthlyCap} onChange={e => setLadder(l => ({ ...l, smsMonthlyCap: Number(e.target.value) || 0 }))} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Monthly WhatsApp Cap</label>
            <input type="number" min={0} className="portal-input" value={ladder.whatsappMonthlyCap} onChange={e => setLadder(l => ({ ...l, whatsappMonthlyCap: Number(e.target.value) || 0 }))} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Quiet Hours Start (No send after)</label>
            <input type="time" className="portal-input" value={ladder.quietHoursStart} onChange={e => setLadder(l => ({ ...l, quietHoursStart: e.target.value }))} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>Resume / Daily Batch Time</label>
            <input type="time" className="portal-input" value={ladder.quietHoursEnd} onChange={e => setLadder(l => ({ ...l, quietHoursEnd: e.target.value, batchDailyAt: e.target.value }))} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', padding: 12, background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0', fontSize: '0.82rem', fontWeight: 700 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
            <input type="checkbox" checked={ladder.alwaysEmailAndPortal} onChange={e => setLadder(l => ({ ...l, alwaysEmailAndPortal: e.target.checked }))} />
            Always Portal + Email first (Free)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
            <input type="checkbox" checked={ladder.whatsappPrimary} onChange={e => setLadder(l => ({ ...l, whatsappPrimary: e.target.checked }))} />
            WhatsApp primary mobile channel
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
            <input type="checkbox" checked={ladder.smsFallbackOnly} onChange={e => setLadder(l => ({ ...l, smsFallbackOnly: e.target.checked }))} />
            SMS fallback ONLY (no WhatsApp / failed / Emergency)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
            <input type="checkbox" checked={ladder.quietHoursEnabled} onChange={e => setLadder(l => ({ ...l, quietHoursEnabled: e.target.checked }))} />
            Enforce Quiet Hours ({ladder.quietHoursStart}–{ladder.quietHoursEnd})
          </label>
        </div>
      </div>

      {/* Delivery Log & Retry Failed Popup Modal */}
      {showDeliveryLogModal && (
        <div className="portal-modal-overlay" style={{ backdropFilter: 'blur(4px)' }} onClick={() => setShowDeliveryLogModal(false)}>
          <div className="portal-modal" style={{ maxWidth: 860, width: '96%', borderRadius: 18, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
            <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#38bdf8' }}>
                  Notification Queue Monitor
                </div>
                <h3 style={{ margin: '3px 0 0', fontSize: '1.12rem', fontWeight: 800 }}>Email, WhatsApp &amp; SMS Delivery Log</h3>
              </div>
              <button type="button" onClick={() => setShowDeliveryLogModal(false)} style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: 8, fontSize: '1.2rem', cursor: 'pointer' }}>&times;</button>
            </div>

            <div style={{ padding: 20, maxHeight: '72vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Summary Chips */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: 10 }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#15803d' }}>SENT / COMPLETED</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#065f46' }}>{deliverySummary.completed}</div>
                </div>
                <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: 10 }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#1d4ed8' }}>PENDING / QUEUED</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#1e3a8a' }}>{deliverySummary.pending}</div>
                </div>
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: 10 }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#dc2626' }}>FAILED</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#991b1b' }}>{deliverySummary.failed}</div>
                </div>
                <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: 10 }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#b45309' }}>CAP BLOCKED</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#92400e' }}>{deliverySummary.capExceeded}</div>
                </div>
              </div>

              {/* Filters & Retry All Failed */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <select
                    className="portal-input"
                    style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }}
                    value={logChannelFilter}
                    onChange={e => {
                      const val = e.target.value as 'ALL' | 'Email' | 'WhatsApp' | 'SMS';
                      setLogChannelFilter(val);
                      fetchDeliveryLogs(val, logStatusFilter);
                    }}
                  >
                    <option value="ALL">All Channels</option>
                    <option value="Email">Email</option>
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="SMS">SMS</option>
                  </select>
                  <select
                    className="portal-input"
                    style={{ width: 'auto', padding: '6px 10px', fontSize: '0.8rem' }}
                    value={logStatusFilter}
                    onChange={e => {
                      const val = e.target.value as 'ALL' | 'COMPLETED' | 'PENDING' | 'FAILED' | 'CAP_EXCEEDED';
                      setLogStatusFilter(val);
                      fetchDeliveryLogs(logChannelFilter, val);
                    }}
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="COMPLETED">Sent / Completed</option>
                    <option value="PENDING">Pending / Queued</option>
                    <option value="FAILED">Failed</option>
                    <option value="CAP_EXCEEDED">Cap Blocked</option>
                  </select>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="portal-btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem', borderRadius: 8 }} onClick={() => fetchDeliveryLogs()}>
                    Refresh
                  </button>
                  {(deliverySummary.failed > 0 || deliverySummary.capExceeded > 0) && (
                    <button
                      type="button"
                      className="portal-btn-primary"
                      disabled={retryingId === 'ALL'}
                      onClick={() => handleRetryNotification()}
                      style={{ padding: '6px 14px', fontSize: '0.8rem', borderRadius: 8 }}
                    >
                      {retryingId === 'ALL' ? 'Retrying...' : `Retry All Failed (${deliverySummary.failed + deliverySummary.capExceeded})`}
                    </button>
                  )}
                </div>
              </div>

              {deliveryLoading ? (
                <div style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>Loading delivery records...</div>
              ) : deliveryItems.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>No messages match the selected filter.</div>
              ) : (
                <table className="portal-table" style={{ width: '100%', fontSize: '0.8rem' }}>
                  <thead>
                    <tr>
                      <th>Channel</th>
                      <th>Recipient</th>
                      <th>Status</th>
                      <th>Reason / Details</th>
                      <th>Time</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveryItems.map(item => (
                      <tr key={item.id}>
                        <td style={{ fontWeight: 700 }}>{item.type}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.76rem' }}>{item.recipientEmail || item.recipientPhone || '—'}</td>
                        <td>
                          <span className={`portal-badge ${item.status === 'COMPLETED' ? 'success' : item.status === 'PENDING' ? 'info' : 'danger'}`}>
                            {item.status}
                          </span>
                        </td>
                        <td style={{ color: item.errorDetails ? '#b91c1c' : '#64748b', maxWidth: 240 }}>
                          {item.errorDetails || item.template || 'Delivered'}
                        </td>
                        <td style={{ fontSize: '0.74rem', color: '#64748b' }}>{new Date(item.createdAt).toLocaleString()}</td>
                        <td>
                          {(item.status === 'FAILED' || item.status === 'CAP_EXCEEDED') && (
                            <button
                              type="button"
                              className="portal-btn-secondary"
                              disabled={retryingId === item.id}
                              onClick={() => handleRetryNotification(item.id)}
                              style={{ padding: '3px 9px', fontSize: '0.74rem', borderRadius: 6 }}
                            >
                              {retryingId === item.id ? '...' : 'Retry'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Ready-to-Paste Templates Popup Modal */}
      {showTemplatesModal && (
        <div className="portal-modal-overlay" style={{ backdropFilter: 'blur(4px)' }} onClick={() => setShowTemplatesModal(false)}>
          <div className="portal-modal" style={{ maxWidth: 740, width: '95%', borderRadius: 18, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
            <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#34d399' }}>
                  Meta WhatsApp Utility &amp; Email Pack — {schoolDisplayName}
                </div>
                <h3 style={{ margin: '3px 0 0', fontSize: '1.12rem', fontWeight: 800 }}>Ready-to-Paste Communication Templates</h3>
              </div>
              <button type="button" onClick={() => setShowTemplatesModal(false)} style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: 8, fontSize: '1.2rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <div style={{ padding: 20, maxHeight: '72vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                {
                  name: 'WhatsApp 1: fee_reminder (Utility)',
                  body: `*${schoolDisplayName} - Fee Reminder*\n\nDear {{1}}, this is a reminder for {{2}}.\n\n*Balance:* \${{3}}\n*Due Date:* {{4}}\n*Student:* {{2}} - {{5}}\n\nPay via EcoCash, Bank Transfer or at the school office. View full statement on the parent portal.\n\nFor queries, reply to this message.\n${schoolDisplayName}`
                },
                {
                  name: 'WhatsApp 2: fee_receipt (Utility)',
                  body: `*${schoolDisplayName} - Payment Received*\n\nThank you {{1}}.\n\n*Receipt No:* {{2}}\n*Student:* {{3}} - {{4}}\n*Amount Paid:* \${{5}} via {{6}}\n*Balance Remaining:* \${{7}}\n\nYour receipt has also been sent by email. Thank you for your support.\n${schoolDisplayName}`
                },
                {
                  name: 'WhatsApp 3: attendance_absent (Utility)',
                  body: `*${schoolDisplayName} - Attendance Alert*\n\nDear {{1}}, {{2}} was marked ABSENT today, {{3}}.\n\nIf your child is sick or at home, please reply to this message to confirm. If this is an error, contact the class teacher.\n${schoolDisplayName}`
                },
                {
                  name: 'WhatsApp 4: school_announcement (Utility)',
                  body: `*${schoolDisplayName} - Announcement*\n\nDear Parents,\n\n{{1}}\n\n{{2}}\n\nThank you.\n${schoolDisplayName}`
                },
                {
                  name: 'WhatsApp 5: results_ready (Utility)',
                  body: `*${schoolDisplayName} - Results Ready*\n\nDear {{1}}, the {{2}} results for {{3}} are now ready on the parent portal.\n\nLogin to view and download the report card. Note: Reports are released when fees are up to date.\n${schoolDisplayName}`
                },
                {
                  name: 'SMS Fallback (<160 chars = 1 SMS charge)',
                  body: `${schoolDisplayName}: Dear {{1}}, {{2}} balance \${{3}} due {{4}}. View portal or call office.`
                }
              ].map(tpl => (
                <div key={tpl.name} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, background: '#f8fafc' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: '0.84rem', color: '#0f172a' }}>{tpl.name}</strong>
                    <button
                      type="button"
                      className="portal-btn-secondary"
                      style={{ padding: '4px 10px', fontSize: '0.74rem', borderRadius: 7 }}
                      onClick={() => {
                        navigator.clipboard?.writeText(tpl.body);
                        showToast(`Copied "${tpl.name}" to clipboard!`, 'success');
                      }}
                    >
                      Copy
                    </button>
                  </div>
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.78rem', color: '#334155', lineHeight: 1.45 }}>
                    {tpl.body}
                  </pre>
                </div>
              ))}
            </div>
            <div style={{ padding: '12px 20px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="portal-btn-primary" onClick={() => setShowTemplatesModal(false)} style={{ padding: '8px 18px', borderRadius: 9 }}>Done</button>
            </div>
          </div>
        </div>
      )}

      {/* Request Custom Domain / Subdomain Popup Modal */}
      {showDomainModal && (
        <div className="portal-modal-overlay" style={{ backdropFilter: 'blur(4px)' }} onClick={() => setShowDomainModal(false)}>
          <div className="portal-modal" style={{ maxWidth: 520, width: '95%', borderRadius: 18, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
            <div style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)', color: '#fff', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#38bdf8' }}>
                  Platform DNS &amp; SSL Provisioning
                </div>
                <h3 style={{ margin: '3px 0 0', fontSize: '1.1rem', fontWeight: 800 }}>Request Custom Domain / Subdomain</h3>
              </div>
              <button type="button" onClick={() => setShowDomainModal(false)} style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: 8, fontSize: '1.2rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, fontSize: '0.82rem', color: '#475569' }}>
                <strong>Current Canonical URL:</strong> <code>{config.systemUrl}</code>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Request Type</label>
                <select
                  className="portal-input"
                  value={domainReqForm.requestType}
                  onChange={e => setDomainReqForm(f => ({ ...f, requestType: e.target.value }))}
                >
                  <option value="Custom Domain">Custom School Domain (e.g. myschool.co.zw)</option>
                  <option value="Subdomain Change">New ACADEX Subdomain (e.g. myschool.acadex.co.zw)</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Requested Domain / Subdomain *</label>
                <input
                  type="text"
                  className="portal-input"
                  placeholder={domainReqForm.requestType === 'Custom Domain' ? 'https://lobengulaprimary.co.zw' : 'lobengula-primary.acadex.co.zw'}
                  value={domainReqForm.requestedDomain}
                  onChange={e => setDomainReqForm(f => ({ ...f, requestedDomain: e.target.value }))}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>DNS Ownership / Verification Notes</label>
                <textarea
                  rows={3}
                  className="portal-input"
                  placeholder="Optional: domain registrar, CNAME/TXT verification readiness, or preferred go-live date..."
                  value={domainReqForm.notes}
                  onChange={e => setDomainReqForm(f => ({ ...f, notes: e.target.value }))}
                />
              </div>
            </div>
            <div style={{ padding: '14px 22px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="portal-btn-secondary" onClick={() => setShowDomainModal(false)} style={{ padding: '9px 16px', borderRadius: 10 }}>Cancel</button>
              <button
                type="button"
                className="portal-btn-primary"
                disabled={submittingDomainReq}
                onClick={handleRequestDomainChange}
                style={{ padding: '9px 18px', borderRadius: 10 }}
              >
                {submittingDomainReq ? 'Submitting...' : 'Submit Request to Super Admin'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Save Action */}
      {isAdmin && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, paddingBottom: 24 }}>
          <button
            type="submit"
            disabled={saving}
            className="portal-btn portal-btn-primary"
            style={{
              padding: '12px 32px',
              fontWeight: 700,
              fontSize: '0.95rem',
              background: '#4f46e5',
              borderColor: '#4f46e5',
              color: '#fff',
              borderRadius: 8,
              cursor: saving ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)'
            }}
          >
            {saving ? (
              <>
                <i className="fas fa-spinner fa-spin mr-2" /> Saving Configuration...
              </>
            ) : (
              <>
                <i className="fas fa-save mr-2" /> Save &amp; Audit Log Configuration
              </>
            )}
          </button>
        </div>
      )}
    </form>
  );
}
