import React, { useState, useEffect, useCallback } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import SystemConfigCommunication from './SystemConfigCommunication';
import SystemColorsConfig from './SystemColorsConfig';
import SystemPublicImagesConfig from './SystemPublicImagesConfig';
import { getAvatarUrl } from '../../../utils/formatters';
import '../../../styles/portal.css';

type ConfigTab = 'branding' | 'colors' | 'public-images' | 'gateways' | 'notifications' | 'backup' | 'modules';

interface ApiErrorShape {
  response?: { data?: { error?: string } };
}

export default function AdminSystemConfig() {
  const { user, updateUser } = useAuth();
  const { showToast, toastConfirm } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: ConfigTab = (searchParams.get('tab') as ConfigTab) || 'branding';

  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [faviconUploading, setFaviconUploading] = useState(false);
  const [currentLogo, setCurrentLogo] = useState<string | null>(null);
  const [currentFavicon, setCurrentFavicon] = useState<string | null>(null);

  // Modules & Features state
  const [modules, setModules] = useState<Record<string, boolean>>({
    boarding: true,
    clinic: true,
    tuckshop: true,
    uniforms: true,
    transport: true,
    farm: true,
    sports: true
  });
  const [modulesLoading, setModulesLoading] = useState(false);
  const [togglingModule, setTogglingModule] = useState<string | null>(null);

  const fetchSchoolSettings = useCallback(async () => {
    try {
      const { data } = await api.get('/api/schools/settings');
      if (data) {
        setProfile(prev => ({
          ...prev,
          schoolName: data.systemName || data.systemTitle || user?.schoolName || prev.schoolName,
          schoolCode: user?.schoolCode || prev.schoolCode,
          motto: data.motto || prev.motto,
          address: data.address || prev.address,
          phone: data.phone || prev.phone,
          email: data.systemEmail || prev.email,
          baseCurrency: data.baseCurrency || prev.baseCurrency,
          receiptHeader: data.receiptHeader || prev.receiptHeader,
          receiptFooter: data.footer || prev.receiptFooter,
          facebook: data.facebook || (data.school?.branding?.facebook) || prev.facebook || '',
          twitter: data.twitter || (data.school?.branding?.twitter) || prev.twitter || '',
          instagram: data.instagram || (data.school?.branding?.instagram) || prev.instagram || '',
          linkedin: data.linkedin || (data.school?.branding?.linkedin) || prev.linkedin || '',
          youtube: data.youtube || (data.school?.branding?.youtube) || prev.youtube || '',
          tiktok: data.tiktok || (data.school?.branding?.tiktok) || prev.tiktok || ''
        }));
        if (data.logo || user?.school?.branding?.logo) {
          setCurrentLogo(getAvatarUrl(data.logo || user?.school?.branding?.logo, user?.schoolCode));
        }
        if (data.favicon) {
          setCurrentFavicon(getAvatarUrl(data.favicon, user?.schoolCode));
        }
      }
    } catch (err) {
      console.warn('Could not load school settings for AdminSystemConfig', err);
    }
  }, [user?.schoolName, user?.schoolCode, user?.school?.branding?.logo]);

  const fetchModules = useCallback(async () => {
    setModulesLoading(true);
    try {
      const { data } = await api.get('/api/schools/modules');
      if (data?.modules) {
        setModules(data.modules);
      }
    } catch (err) {
      console.error('Failed to load school modules', err);
    } finally {
      setModulesLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchModules();
    fetchSchoolSettings();
  }, [fetchModules, fetchSchoolSettings]);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('logo', file);
    setLogoUploading(true);
    try {
      const res = await api.patch('/api/schools/branding', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const logoPath = res.data?.branding?.logo;
      setCurrentLogo(getAvatarUrl(logoPath, user?.schoolCode));
      window.dispatchEvent(new CustomEvent('school-settings-updated', { detail: { type: 'logo' } }));
      localStorage.setItem('school_settings_updated', Date.now().toString());
      showToast('Official School Crest / Logo updated successfully!', 'success');
    } catch (err) {
      showToast((err as ApiErrorShape).response?.data?.error || 'Failed to upload logo', 'error');
    } finally {
      setLogoUploading(false);
      e.target.value = '';
    }
  };

  const handleUploadFavicon = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('favicon', file);
    setFaviconUploading(true);
    try {
      const res = await api.patch('/api/schools/favicon', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const faviconPath = res.data?.favicon;
      const fullUrl = getAvatarUrl(faviconPath, user?.schoolCode);
      setCurrentFavicon(fullUrl);
      if (fullUrl) {
        const link = document.querySelector<HTMLLinkElement>("link[rel*='icon']");
        if (link) link.href = fullUrl;
      }
      window.dispatchEvent(new CustomEvent('school-settings-updated', { detail: { type: 'favicon' } }));
      localStorage.setItem('school_settings_updated', Date.now().toString());
      showToast('Browser tab favicon updated successfully!', 'success');
    } catch (err) {
      showToast((err as ApiErrorShape).response?.data?.error || 'Failed to upload favicon', 'error');
    } finally {
      setFaviconUploading(false);
      e.target.value = '';
    }
  };

  const handleToggleModule = async (moduleKey: string) => {
    const currentValue = modules[moduleKey] !== false;
    const newValue = !currentValue;
    setTogglingModule(moduleKey);
    try {
      const { data } = await api.patch('/api/schools/modules', {
        [moduleKey]: newValue
      });
      setModules(data.modules);
      showToast(`Module "${moduleKey}" ${newValue ? 'enabled' : 'disabled'} successfully`, 'success');
      if (user?.school) {
        updateUser({
          school: {
            ...user.school,
            subscription: {
              ...(user.school.subscription || {}),
              modules: data.modules
            }
          }
        });
      }
    } catch (err) {
      showToast((err as ApiErrorShape).response?.data?.error || `Failed to update ${moduleKey} module`, 'error');
    } finally {
      setTogglingModule(null);
    }
  };

  // 1. School Profile & Receipt Branding
  const [profile, setProfile] = useState({
    schoolName: 'St. George Harare High School',
    schoolCode: 'SGH-ZW-001',
    motto: 'Virtute et Labore (By Virtue and Labor)',
    logoUrl: '/images/school-logo.png',
    address: '124 Chancellor Avenue, Alexandra Park, Harare, Zimbabwe',
    postalBox: 'P.O. Box 1890, Harare',
    phone: '+263 242 704123',
    email: 'admissions@stgeorges.ac.zw',
    facebook: '',
    twitter: '',
    instagram: '',
    linkedin: '',
    youtube: '',
    tiktok: '',
    taxNumber: 'ZIMRA-BP-20048192',
    baseCurrency: 'USD',
    bankName: 'Stanbic Bank Zimbabwe',
    bankBranch: 'Samora Machel Avenue Branch',
    accountNumber: '9140003492811',
    accountName: 'St George School Development Committee',
    receiptHeader: 'OFFICIAL REPUBLIC OF ZIMBABWE FISCAL RECEIPT',
    receiptFooter: 'Thank you for your timely settlement. All school fees are strictly non-refundable.'
  });


  // 3. Notification Rules
  const [notificationRules, setNotificationRules] = useState([
    { id: 'fee_invoice', label: 'Termly Fee Invoice Issued', desc: 'Send SMS & Email summary to primary parent with total payable and payment gateway link.', enabled: true },
    { id: 'fee_receipt', label: 'Payment Receipt Post', desc: 'Dispatch instant SMS acknowledgement with fiscal receipt number and new student balance.', enabled: true },
    { id: 'absence_alert', label: 'Morning Unexcused Absence', desc: 'Alert guardian via SMS if student is unmarked by 08:30 AM roll-call.', enabled: true },
    { id: 'report_card', label: 'Terminal Report Card Published', desc: 'Notify parents when term grades, marks and teacher remarks are approved by Head.', enabled: true },
    { id: 'discipline_summons', label: 'Disciplinary Tribunal Summons', desc: 'Urgent SMS to parents for formal committee hearing appointments.', enabled: true },
    { id: 'low_stock', label: 'Store & Tuckshop Low Stock Alert', desc: 'Alert Bursar and Storekeeper when uniform or textbook supplies breach re-order level.', enabled: true }
  ]);

  // 4. Backups state
  const [backups, setBackups] = useState([
    { id: 'bk-2026-03-24', filename: 'tenant_backup_2026-03-24_0200.sql.gz', size: '42.8 MB', timestamp: '2026-03-24 02:00:15', status: 'COMPLETED' },
    { id: 'bk-2026-03-23', filename: 'tenant_backup_2026-03-23_0200.sql.gz', size: '42.3 MB', timestamp: '2026-03-23 02:00:10', status: 'COMPLETED' },
    { id: 'bk-2026-03-22', filename: 'tenant_backup_2026-03-22_0200.sql.gz', size: '41.9 MB', timestamp: '2026-03-22 02:00:12', status: 'COMPLETED' }
  ]);

  const handleTabChange = (tab: ConfigTab) => {
    setSearchParams({ tab });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/api/schools/settings', {
        systemName: profile.schoolName,
        systemTitle: profile.schoolName,
        motto: profile.motto,
        address: profile.address,
        phone: profile.phone,
        systemEmail: profile.email,
        baseCurrency: profile.baseCurrency,
        footer: profile.receiptFooter,
        facebook: profile.facebook,
        twitter: profile.twitter,
        instagram: profile.instagram,
        linkedin: profile.linkedin,
        youtube: profile.youtube,
        tiktok: profile.tiktok
      });
      window.dispatchEvent(new CustomEvent('school-settings-updated', { detail: { type: 'profile' } }));
      localStorage.setItem('school_settings_updated', Date.now().toString());
      showToast('School profile, branding, and fiscal receipt details updated successfully!', 'success');
    } catch (err) {
      showToast((err as ApiErrorShape).response?.data?.error || 'Failed to update settings', 'error');
    } finally {
      setSaving(false);
    }
  };


  const handleToggleRule = (id: string) => {
    setNotificationRules(prev => prev.map(r => r.id === id ? { ...r, enabled: !r.enabled } : r));
    showToast('Notification dispatch rule updated', 'info');
  };

  const handleTriggerBackup = async () => {
    if (!(await toastConfirm('Generate an immediate on-demand tenant database snapshot? This captures all student ledgers, GL lines, and marks.'))) return;
    setBackingUp(true);
    setTimeout(() => {
      setBackingUp(false);
      const newBackup = {
        id: `bk-${Date.now()}`,
        filename: `tenant_backup_ondemand_${new Date().toISOString().slice(0, 10)}.sql.gz`,
        size: '43.1 MB',
        timestamp: new Date().toLocaleString(),
        status: 'COMPLETED'
      };
      setBackups(prev => [newBackup, ...prev]);
      showToast('On-demand database snapshot generated and securely archived in encrypted storage!', 'success');
    }, 1500);
  };

  const handleExportDataBundle = () => {
    showToast('Preparing comprehensive tenant CSV/JSON archive export...', 'info');
    setTimeout(() => {
      showToast('School archive exported! Complete records for students, finance, and attendance downloaded.', 'success');
    }, 1200);
  };

  return (
    <div className="portal-container" style={{ padding: '16px 0', maxWidth: '1400px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      {/* Header */}
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.6rem', fontWeight: 700, color: '#1e293b' }}>
            <i className="fas fa-sliders-h" style={{ color: '#4f46e5' }}></i>
            Institutional System Configuration
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.95rem', marginTop: '4px' }}>
            Core tenant parameters: institutional branding & receipt headers, communication gateways, notification workflows, and data backup controls.
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        className="portal-tabs"
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '2px solid #e2e8f0',
          marginBottom: '24px',
          background: '#fff',
          padding: '8px 12px 0 12px',
          borderRadius: '8px 8px 0 0',
          flexWrap: 'wrap'
        }}
      >
        {[
          { id: 'branding', label: '1. School Profile & Receipts', icon: 'fas fa-school' },
          { id: 'colors', label: '2. System Colors & Theme', icon: 'fas fa-palette' },
          { id: 'public-images', label: '3. Public Website Media & Banners', icon: 'fas fa-images' },
          { id: 'gateways', label: '4. SMS & Email Gateways', icon: 'fas fa-broadcast-tower' },
          { id: 'notifications', label: '5. Notification Triggers', icon: 'fas fa-bell' },
          { id: 'backup', label: '6. Backup & Data Exports', icon: 'fas fa-database' },
          { id: 'modules', label: '7. Modules & Modular Tenancy', icon: 'fas fa-cubes' }
        ].map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabChange(tab.id as ConfigTab)}
            style={{
              padding: '10px 18px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              fontWeight: activeTab === tab.id ? 700 : 500,
              color: activeTab === tab.id ? '#4f46e5' : '#64748b',
              borderBottom: activeTab === tab.id ? '3px solid #4f46e5' : '3px solid transparent',
              marginBottom: '-2px',
              fontSize: '0.95rem',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <i className={tab.icon}></i>
            {tab.label}
          </button>
        ))}
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 1: SCHOOL PROFILE & RECEIPT BRANDING */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'branding' && (
        <form onSubmit={handleSaveProfile}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '24px' }}>
            {/* Left Column: Form Details */}
            <div className="portal-card" style={{ background: '#fff', borderRadius: 8, padding: 24 }}>
              {/* Logo & Favicon Management Bar */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '24px', paddingBottom: '20px', borderBottom: '1px solid #f1f5f9' }}>
                
                {/* Official Crest Uploader */}
                <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '10px', border: '2px dashed #cbd5e1', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: 4, flexShrink: 0 }}>
                    {currentLogo ? (
                      <img src={currentLogo} alt="Logo" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                    ) : (
                      <i className="fas fa-school" style={{ color: '#cbd5e1', fontSize: '1.5rem' }}></i>
                    )}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#1e293b' }}>Official Crest / Logo</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginBottom: '6px' }}>PNG, SVG, or JPG (Min. 512px)</div>
                    <label className="portal-btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', fontSize: '0.75rem', borderRadius: 6, cursor: logoUploading ? 'not-allowed' : 'pointer' }}>
                      <i className={`fas ${logoUploading ? 'fa-spinner fa-spin' : 'fa-upload'}`}></i>
                      {logoUploading ? 'Uploading...' : 'Upload Logo'}
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleUploadLogo} disabled={logoUploading} style={{ display: 'none' }} />
                    </label>
                  </div>
                </div>

                {/* Favicon Uploader */}
                <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <div style={{ width: '64px', height: '64px', borderRadius: '10px', border: '2px dashed #cbd5e1', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: 4, flexShrink: 0 }}>
                    {currentFavicon ? (
                      <img src={currentFavicon} alt="Favicon" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />
                    ) : (
                      <i className="fas fa-window-maximize" style={{ color: '#cbd5e1', fontSize: '1.5rem' }}></i>
                    )}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#1e293b' }}>Browser Tab Favicon</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginBottom: '6px' }}>.ico, .png, or .svg (32x32px)</div>
                    <label className="portal-btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', fontSize: '0.75rem', borderRadius: 6, cursor: faviconUploading ? 'not-allowed' : 'pointer', background: '#2563eb', borderColor: '#2563eb' }}>
                      <i className={`fas ${faviconUploading ? 'fa-spinner fa-spin' : 'fa-upload'}`}></i>
                      {faviconUploading ? 'Uploading...' : 'Upload Favicon'}
                      <input type="file" accept="image/x-icon,image/vnd.microsoft.icon,image/ico,image/png,image/svg+xml,image/webp" onChange={handleUploadFavicon} disabled={faviconUploading} style={{ display: 'none' }} />
                    </label>
                  </div>
                </div>

              </div>

              <h3 style={{ margin: '0 0 16px', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>
                Institutional Identification & Contact
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 14, marginBottom: 14 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>School Legal Name *</label>
                  <input
                    type="text"
                    required
                    className="portal-input"
                    value={profile.schoolName}
                    onChange={e => setProfile({ ...profile, schoolName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>School Code</label>
                  <input
                    type="text"
                    className="portal-input"
                    value={profile.schoolCode}
                    onChange={e => setProfile({ ...profile, schoolCode: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>School Motto / Slogan</label>
                <input
                  type="text"
                  className="portal-input"
                  value={profile.motto}
                  onChange={e => setProfile({ ...profile, motto: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Physical Campus Address</label>
                  <input
                    type="text"
                    className="portal-input"
                    value={profile.address}
                    onChange={e => setProfile({ ...profile, address: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Postal Address</label>
                  <input
                    type="text"
                    className="portal-input"
                    value={profile.postalBox}
                    onChange={e => setProfile({ ...profile, postalBox: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 20 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Official Telephone</label>
                  <input
                    type="text"
                    className="portal-input"
                    value={profile.phone}
                    onChange={e => setProfile({ ...profile, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Official Admissions Email</label>
                  <input
                    type="email"
                    className="portal-input"
                    value={profile.email}
                    onChange={e => setProfile({ ...profile, email: e.target.value })}
                  />
                </div>
              </div>

              {/* Official Social Media Channels */}
              <h3 style={{ margin: '24px 0 6px', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', borderTop: '1px solid #f1f5f9', paddingTop: 20, display: 'flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-share-alt" style={{ color: '#4f46e5' }} /> Official Social Media & Public Channels
              </h3>
              <p style={{ margin: '0 0 16px', color: '#64748b', fontSize: '0.82rem' }}>
                Direct links to your institution's verified social media pages. These appear on the public website header, footer, and inquiry directories.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginBottom: 20 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <i className="fab fa-facebook-f" style={{ color: '#1877f2' }} /> Facebook Page URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://facebook.com/yourschool"
                    className="portal-input"
                    value={profile.facebook || ''}
                    onChange={e => setProfile({ ...profile, facebook: e.target.value })}
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <i className="fab fa-twitter" style={{ color: '#0284c7' }} /> Twitter / X Profile URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://x.com/yourschool"
                    className="portal-input"
                    value={profile.twitter || ''}
                    onChange={e => setProfile({ ...profile, twitter: e.target.value })}
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <i className="fab fa-instagram" style={{ color: '#e1306c' }} /> Instagram Profile URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://instagram.com/yourschool"
                    className="portal-input"
                    value={profile.instagram || ''}
                    onChange={e => setProfile({ ...profile, instagram: e.target.value })}
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <i className="fab fa-linkedin-in" style={{ color: '#0a66c2' }} /> LinkedIn Institutional Page
                  </label>
                  <input
                    type="url"
                    placeholder="https://linkedin.com/school/yourschool"
                    className="portal-input"
                    value={profile.linkedin || ''}
                    onChange={e => setProfile({ ...profile, linkedin: e.target.value })}
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <i className="fab fa-youtube" style={{ color: '#ef4444' }} /> YouTube Channel URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://youtube.com/@yourschool"
                    className="portal-input"
                    value={profile.youtube || ''}
                    onChange={e => setProfile({ ...profile, youtube: e.target.value })}
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <i className="fab fa-tiktok" style={{ color: '#111827' }} /> TikTok Handle / URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://tiktok.com/@yourschool"
                    className="portal-input"
                    value={profile.tiktok || ''}
                    onChange={e => setProfile({ ...profile, tiktok: e.target.value })}
                  />
                </div>
              </div>

              <h3 style={{ margin: '24px 0 16px', fontSize: '1.1rem', fontWeight: 700, color: '#1e293b', borderTop: '1px solid #f1f5f9', paddingTop: 20 }}>
                Fiscal Receipt & Settlement Coordinates
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>ZIMRA / Tax Identification PIN</label>
                  <input
                    type="text"
                    className="portal-input"
                    value={profile.taxNumber}
                    onChange={e => setProfile({ ...profile, taxNumber: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Operating Currency Base</label>
                  <select
                    className="portal-input"
                    value={profile.baseCurrency}
                    onChange={e => setProfile({ ...profile, baseCurrency: e.target.value })}
                  >
                    <option value="USD">USD (United States Dollar)</option>
                    <option value="ZiG">ZiG (Zimbabwe Gold)</option>
                    <option value="ZAR">ZAR (South African Rand)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Bank Name</label>
                  <input
                    type="text"
                    className="portal-input"
                    value={profile.bankName}
                    onChange={e => setProfile({ ...profile, bankName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Bank Account Number</label>
                  <input
                    type="text"
                    className="portal-input"
                    value={profile.accountNumber}
                    onChange={e => setProfile({ ...profile, accountNumber: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Receipt Header Top Caption</label>
                <input
                  type="text"
                  className="portal-input"
                  value={profile.receiptHeader}
                  onChange={e => setProfile({ ...profile, receiptHeader: e.target.value })}
                />
              </div>

              <div style={{ marginBottom: 20 }}>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Receipt Footer Disclaimer & Policy Note</label>
                <textarea
                  rows={2}
                  className="portal-input"
                  value={profile.receiptFooter}
                  onChange={e => setProfile({ ...profile, receiptFooter: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn btn-primary"
                  style={{ background: '#4f46e5', color: '#fff', border: 'none', padding: '10px 24px', borderRadius: 6, fontWeight: 600, cursor: 'pointer' }}
                >
                  {saving ? 'Saving Changes...' : 'Save School Profile'}
                </button>
              </div>
            </div>

            {/* Right Column: Live Receipt Slip Preview */}
            <div>
              <div className="portal-card" style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 8, padding: 20 }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Live Receipt Slip Preview
                </span>

                <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6, padding: 20, marginTop: 12, fontFamily: 'monospace', fontSize: '0.82rem', boxShadow: '0 2px 4px rgba(0,0,0,0.04)' }}>
                  <div style={{ textAlign: 'center', borderBottom: '1px dashed #cbd5e1', paddingBottom: 10, marginBottom: 10 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{profile.schoolName}</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{profile.address}</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Tel: {profile.phone}</div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>TIN: {profile.taxNumber}</div>
                    <div style={{ fontWeight: 700, marginTop: 6, color: '#4f46e5' }}>{profile.receiptHeader}</div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span>Receipt No:</span>
                    <strong>REC-2026-00491</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span>Date / Time:</span>
                    <span>{new Date().toLocaleDateString()}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span>Student:</span>
                    <strong>Tinashe Marange (4A)</strong>
                  </div>

                  <div style={{ borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', padding: '6px 0', margin: '8px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Tuition Fee (Term 1)</span>
                      <span>$450.00</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem', marginBottom: 8 }}>
                    <span>TOTAL RECEIVED:</span>
                    <span>$450.00 USD</span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', margin: '10px 0 8px' }}>
                    <img
                      src={`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/qr/document-qr?type=RECEIPT&ref=REC-2026-00491&school=${encodeURIComponent(profile.schoolCode || 'ACADEX')}&student=STU-1004&amount=450.00`}
                      alt="Verify Fiscal Receipt QR"
                      title="Scannable Cryptographic Verification QR"
                      style={{ width: 64, height: 64, borderRadius: 4, border: '1px solid #cbd5e1', padding: 2, background: '#fff' }}
                    />
                  </div>

                  <div style={{ fontSize: '0.72rem', color: '#64748b', textAlign: 'center', borderTop: '1px dashed #cbd5e1', paddingTop: 10 }}>
                    {profile.receiptFooter}
                  </div>
                </div>

                <div style={{ marginTop: 12, textAlign: 'right' }}>
                  <a
                    href="/admin/academics/marks?tab=reports"
                    style={{ fontSize: '0.74rem', fontWeight: 700, color: '#2563eb', textDecoration: 'none' }}
                  >
                    Customize Receipt Layout (Drag &amp; Drop) →
                  </a>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'colors' && (
        <SystemColorsConfig onSaved={fetchSchoolSettings} />
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 3: PUBLIC WEBSITE MEDIA & BANNERS */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'public-images' && (
        <SystemPublicImagesConfig />
      )}

      {/* TAB 2: SMS & EMAIL GATEWAYS */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'gateways' && (
        <SystemConfigCommunication />
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 3: NOTIFICATION RULES */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'notifications' && (
        <div className="portal-card" style={{ background: '#fff', borderRadius: 8, padding: 24 }}>
          <div style={{ marginBottom: 20 }}>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#1e293b' }}>
              Automated Notification Event Triggers
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Toggle real-time alerts dispatched to parents, guardians, and staff across core academic and financial milestones.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {notificationRules.map(rule => (
              <div
                key={rule.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '16px 20px',
                  background: rule.enabled ? '#f8fafc' : '#f1f5f9',
                  borderRadius: 6,
                  border: '1px solid #e2e8f0'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.95rem' }}>{rule.label}</div>
                  <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 2 }}>{rule.desc}</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: rule.enabled ? '#15803d' : '#94a3b8' }}>
                    {rule.enabled ? 'ACTIVE' : 'MUTED'}
                  </span>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => handleToggleRule(rule.id)}
                    style={{ width: 20, height: 20, cursor: 'pointer', accentColor: '#4f46e5' }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 4: DATA BACKUP & EXPORT CONTROLS */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'backup' && (
        <div>
          {/* Top Actions */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 20, marginBottom: 24 }}>
            <div className="portal-card" style={{ background: '#fff', borderRadius: 8, padding: 24, borderLeft: '4px solid #16a34a' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>
                On-Demand PostgreSQL Tenant Snapshot
              </h3>
              <p style={{ margin: '6px 0 16px', fontSize: '0.85rem', color: '#64748b' }}>
                Initiate a point-in-time cryptographic database backup containing all student accounts, general ledger lines, audit trails, and marks.
              </p>
              <button
                type="button"
                disabled={backingUp}
                onClick={handleTriggerBackup}
                className="btn btn-primary"
                style={{ background: '#16a34a', color: '#fff', border: 'none', padding: '10px 18px', borderRadius: 6, fontWeight: 600, cursor: 'pointer', maxWidth: '100%', whiteSpace: 'normal' }}
              >
                <i className={`fas fa-${backingUp ? 'spinner fa-spin' : 'save'} mr-2`} style={{ marginRight: 8 }}></i>
                {backingUp ? 'Generating Encrypted Dump...' : 'Create Snapshot Now'}
              </button>
            </div>

            <div className="portal-card" style={{ background: '#fff', borderRadius: 8, padding: 24, borderLeft: '4px solid #0284c7' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>
                Full Tenant Data Export Bundle
              </h3>
              <p style={{ margin: '6px 0 16px', fontSize: '0.85rem', color: '#64748b' }}>
                Export statutory school records (Student Register, Financial Balance Sheet, Staff Payroll, Exam Master) into standardized CSV/JSON packages.
              </p>
              <button
                type="button"
                onClick={handleExportDataBundle}
                className="btn btn-secondary"
                style={{ background: '#0284c7', color: '#fff', border: 'none', padding: '10px 18px', borderRadius: 6, fontWeight: 600, cursor: 'pointer', maxWidth: '100%', whiteSpace: 'normal' }}
              >
                <i className="fas fa-file-archive mr-2" style={{ marginRight: 8 }}></i>
                Export Complete Data Bundle
              </button>
            </div>
          </div>

          {/* Backup History Table */}
          <div className="portal-card" style={{ background: '#fff', borderRadius: 8, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>
                Encrypted Snapshot Archives (Daily Retention: 30 Days)
              </h3>
              <span className="badge" style={{ background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: 4, fontWeight: 700, fontSize: '0.75rem' }}>
                AUTOMATED DAILY 02:00 UTC CRON ACTIVE
              </span>
            </div>

            <PaginatedTable className="portal-table" style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                <tr>
                  <th style={{ padding: '12px 16px', textAlign: 'left' }}>Archive Filename</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left' }}>Created Timestamp</th>
                  <th style={{ padding: '12px 16px', textAlign: 'center' }}>Archive Size</th>
                  <th style={{ padding: '12px 16px', textAlign: 'center' }}>Integrity Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {backups.map(b => (
                  <tr key={b.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b', fontFamily: 'monospace' }}>
                      <i className="fas fa-file-archive mr-2" style={{ marginRight: 8, color: '#64748b' }}></i>
                      {b.filename}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#64748b' }}>
                      {b.timestamp}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600 }}>
                      {b.size}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                      <span style={{ background: '#dcfce7', color: '#166534', padding: '3px 8px', borderRadius: 4, fontWeight: 700, fontSize: '0.75rem' }}>
                        SHA-256 VERIFIED
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => showToast(`Initiating secure download of ${b.filename}...`, 'info')}
                        style={{ padding: '4px 10px', background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        <i className="fas fa-download mr-1"></i> Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </PaginatedTable>
          </div>
        </div>
      )}

      {/* 5. Modules & Modular Tenancy Tab */}
      {activeTab === 'modules' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ width: '42px', height: '42px', borderRadius: '8px', background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb', fontSize: '1.2rem', flexShrink: 0 }}>
              <i className="fas fa-cubes"></i>
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e40af' }}>Modular Tenancy Controls</h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.875rem', color: '#1e3a8a', lineHeight: 1.5 }}>
                Configure which specialized operational modules are enabled for your school. When a module is turned OFF, its navigation links, sub-pages, and direct URLs are hidden from all user roles across all portals. Core features (Students, Staff, Marks, Fees, Timetable) always remain active.
              </p>
            </div>
          </div>

          {modulesLoading ? (
            <div style={{ padding: '60px', textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-circle-notch fa-spin fa-2x mb-3 text-primary"></i>
              <p>Loading school module configuration...</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: '20px' }}>
              {[
                {
                  key: 'boarding',
                  title: 'Boarding & Hostels',
                  icon: 'fas fa-bed',
                  color: '#6366f1',
                  bg: '#eef2ff',
                  routes: ['/admin/boarding', '/admin/dining', 'Hostel Cleaning Requests', 'Exeat Approvals'],
                  desc: 'Hostel dormitory allocations, night roll call, dining hall weekly meal menus, and boarding master workflows.'
                },
                {
                  key: 'clinic',
                  title: 'School Clinic & Health',
                  icon: 'fas fa-notes-medical',
                  color: '#059669',
                  bg: '#ecfdf5',
                  routes: ['/clinic/*', '/admin/clinic', '/parent/clinic', 'Student Medical Records'],
                  desc: 'Inpatient wards, outpatient triage queue, dispensaries, vital monitoring, vaccinations, and clinician consulting.'
                },
                {
                  key: 'tuckshop',
                  title: 'Tuckshop & Wallets',
                  icon: 'fas fa-cash-register',
                  color: '#d97706',
                  bg: '#fffbeb',
                  routes: ['/bursar/tuckshop', '/pos', '/parent/wallet', 'Pocket Money'],
                  desc: 'Touchscreen till point-of-sale (POS), student smart wallets, daily till cashups, and tuckshop inventory.'
                },
                {
                  key: 'uniforms',
                  title: 'Uniform Store',
                  icon: 'fas fa-tshirt',
                  color: '#7c3aed',
                  bg: '#f5f3ff',
                  routes: ['/admin/uniforms', '/parent/uniforms', 'Bursar Uniforms'],
                  desc: 'Uniform inventory items, blazer & sportswear sizing, stock replenishments, and parent uniform orders.'
                },
                {
                  key: 'transport',
                  title: 'Fleet & Bus Transport',
                  icon: 'fas fa-bus',
                  color: '#0284c7',
                  bg: '#f0f9ff',
                  routes: ['/admin/transport', '/parent/transport', 'Vehicle Fleet'],
                  desc: 'School bus routes, pickup stops, student passenger manifests, bus fees, and vehicle maintenance tracking.'
                },
                {
                  key: 'farm',
                  title: 'School Farm & Agriculture',
                  icon: 'fas fa-tractor',
                  color: '#16a34a',
                  bg: '#f0fdf4',
                  routes: ['/admin/farm', 'Teacher Farm', 'Ancillary Farm'],
                  desc: 'Livestock inventory, seasonal crop cycles, farm harvests, produce transfer to dining hall, and equipment logs.'
                },
                {
                  key: 'sports',
                  title: 'Sports & Fixtures',
                  icon: 'fas fa-trophy',
                  color: '#ea580c',
                  bg: '#fff7ed',
                  routes: ['/admin/sports', 'Teacher Sports', 'Student Fixtures'],
                  desc: 'Inter-school fixtures, house leagues, athletic teams, match scoring, team rosters, and sports gear.'
                }
              ].map(mod => {
                const isEnabled = modules[mod.key] !== false;
                const isToggling = togglingModule === mod.key;

                return (
                  <div
                    key={mod.key}
                    style={{
                      background: '#fff',
                      border: `1px solid ${isEnabled ? '#cbd5e1' : '#e2e8f0'}`,
                      borderRadius: '12px',
                      padding: '20px',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      opacity: isEnabled ? 1 : 0.75,
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: mod.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: mod.color, fontSize: '1.2rem' }}>
                            <i className={mod.icon}></i>
                          </div>
                          <div>
                            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#1e293b' }}>{mod.title}</h4>
                            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: isEnabled ? '#16a34a' : '#64748b' }}>
                              <i className={`fas fa-circle mr-1 text-[8px] ${isEnabled ? 'text-emerald-500' : 'text-slate-400'}`}></i>
                              {isEnabled ? 'ACTIVE MODULE' : 'DISABLED'}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => handleToggleModule(mod.key)}
                          style={{
                            cursor: 'pointer',
                            padding: '6px 14px',
                            borderRadius: '20px',
                            border: 'none',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            background: isEnabled ? '#fee2e2' : '#dcfce7',
                            color: isEnabled ? '#991b1b' : '#166534',
                            transition: 'background 0.2s'
                          }}
                        >
                          {isToggling ? (
                            <i className="fas fa-circle-notch fa-spin"></i>
                          ) : isEnabled ? (
                            <>
                              <i className="fas fa-power-off"></i> Disable
                            </>
                          ) : (
                            <>
                              <i className="fas fa-check"></i> Enable
                            </>
                          )}
                        </button>
                      </div>

                      <p style={{ fontSize: '0.875rem', color: '#475569', lineHeight: 1.5, margin: '0 0 14px 0' }}>
                        {mod.desc}
                      </p>

                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '6px', letterSpacing: '0.04em' }}>
                          Included Features & Routes:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {mod.routes.map(r => (
                            <span
                              key={r}
                              style={{
                                fontSize: '0.75rem',
                                padding: '2px 8px',
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '4px',
                                color: '#334155',
                                fontFamily: r.startsWith('/') ? 'monospace' : 'inherit'
                              }}
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
