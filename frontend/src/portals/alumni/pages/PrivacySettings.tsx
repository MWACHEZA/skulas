import { useState, useEffect } from 'react';
import { useToast } from '../../../context/ToastContext';
import api from '../../../lib/api';

export default function PrivacySettings() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [privacy, setPrivacy] = useState({
    consentGiven: false,
    consentDate: null as string | null,
    isPublic: false,
    showEmail: false,
    showPhone: false,
    showEmployer: false,
    showCity: false,
    showGradYear: false,
    showHouse: false
  });

  useEffect(() => {
    fetchPrivacy();
  }, []);

  const fetchPrivacy = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/alumni/privacy');
      if (data) {
        setPrivacy(data);
      }
    } catch {
      showToast('Failed to load privacy settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put('/api/alumni/privacy', privacy);
      showToast('Privacy preferences updated successfully.', 'success');
      fetchPrivacy();
    } catch {
      showToast('Failed to save privacy settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleImmediateOptOut = async () => {
    if (!window.confirm('Are you sure you want to be removed from the public alumni directory? This takes effect immediately.')) {
      return;
    }
    try {
      await api.delete('/api/alumni/directory-opt-out');
      showToast('You have been removed from the directory immediately.', 'success');
      fetchPrivacy();
    } catch {
      showToast('Failed to opt out.', 'error');
    }
  };

  return (
    <>
      <div className="portal-page-header">
        <h1>Privacy & Directory Consent</h1>
        <p>Control what fellow alumni can see. All personal information remains completely hidden by default until you choose to share it.</p>
      </div>

      <div className="portal-grid-2">
        <div className="portal-card">
          <div className="portal-card-header">
            <h2><i className="fas fa-user-shield" style={{ marginRight: 8, color: '#0284c7' }} /> Directory Visibility</h2>
          </div>
          <div className="portal-card-body">
            {loading ? (
              <p><i className="fas fa-spinner fa-spin" /> Loading settings...</p>
            ) : (
              <>
                <div style={{ background: '#f8fafc', padding: 16, borderRadius: 8, marginBottom: 16, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontWeight: 700, margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={privacy.consentGiven}
                      onChange={e => setPrivacy({ ...privacy, consentGiven: e.target.checked, isPublic: e.target.checked })}
                      style={{ width: 18, height: 18 }}
                    />
                    Include my profile in the public alumni directory
                  </label>
                  {privacy.consentDate && (
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 6 }}>
                      Consent recorded on: {new Date(privacy.consentDate).toLocaleString()}
                    </div>
                  )}
                </div>

                {privacy.consentGiven && (
                  <div style={{ marginBottom: 20 }}>
                    <h4 style={{ fontSize: '0.85rem', color: '#334155', marginBottom: 12 }}>
                      Field-Level Visibility (Check to make visible to fellow alumni):
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.88rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={privacy.showGradYear}
                          onChange={e => setPrivacy({ ...privacy, showGradYear: e.target.checked })}
                        />
                        Graduation Year & Last Class Completed
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={privacy.showHouse}
                          onChange={e => setPrivacy({ ...privacy, showHouse: e.target.checked })}
                        />
                        School House
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={privacy.showCity}
                          onChange={e => setPrivacy({ ...privacy, showCity: e.target.checked })}
                        />
                        Current City & Country
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={privacy.showEmployer}
                          onChange={e => setPrivacy({ ...privacy, showEmployer: e.target.checked })}
                        />
                        Employer & Professional Job Title
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={privacy.showEmail}
                          onChange={e => setPrivacy({ ...privacy, showEmail: e.target.checked })}
                        />
                        Email Address
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={privacy.showPhone}
                          onChange={e => setPrivacy({ ...privacy, showPhone: e.target.checked })}
                        />
                        Phone / WhatsApp Number
                      </label>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 12, marginTop: 20 }}>
                  <button className="portal-btn-primary" onClick={handleSave} disabled={saving}>
                    {saving ? 'Saving...' : 'Save Privacy Preferences'}
                  </button>
                  {privacy.isPublic && (
                    <button className="portal-btn-secondary" style={{ color: '#dc2626' }} onClick={handleImmediateOptOut}>
                      Remove Me Immediately
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Policy & Security Info */}
        <div className="portal-card">
          <div className="portal-card-header">
            <h2><i className="fas fa-lock" style={{ marginRight: 8, color: '#16a34a' }} /> Institutional Data Protection</h2>
          </div>
          <div className="portal-card-body" style={{ fontSize: '0.88rem', color: '#475569', lineHeight: 1.6 }}>
            <p>
              Under school data governance policies:
            </p>
            <ul style={{ paddingLeft: 20, margin: '10px 0 16px' }}>
              <li><strong>Zero Default Exposure:</strong> New alumni records are completely hidden until you explicitly grant consent.</li>
              <li><strong>Immediate Removal:</strong> If you withdraw consent, your entry is purged from directory queries instantly.</li>
              <li><strong>Administrative Oversight:</strong> School administrative staff can verify records for archive and transcript integrity.</li>
            </ul>
            <div style={{ background: '#f1f5f9', padding: 12, borderRadius: 8 }}>
              <i className="fas fa-info-circle" style={{ color: '#0284c7', marginRight: 6 }} />
              Read our full institutional privacy policy and terms on the public school portal.
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

