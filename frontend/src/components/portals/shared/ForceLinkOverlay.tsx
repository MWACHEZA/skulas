import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { useAuth, type LinkedEntity } from '../../../contexts/AuthContext';
import api from '../../../lib/api';

interface SchoolOption {
  code: string;
  name: string;
}

interface SameSchoolStudentOption {
  id: string;
  studentId: string;
  name: string;
  className: string;
}

export default function ForceLinkOverlay() {
  const { user, activeEntity, updateLinkedEntities, setActiveEntity } = useAuth();
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(() => {
    return sessionStorage.getItem('acadex_dismiss_force_link') === 'true';
  });

  // Locked school for Parent to prevent cross-school record mixing
  const lockedSchoolCode =
    activeEntity?.schoolCode ||
    user?.schoolCode ||
    user?.linkedEntities?.[0]?.schoolCode ||
    '';
  const lockedSchoolName =
    activeEntity?.schoolName ||
    user?.schoolName ||
    user?.linkedEntities?.[0]?.schoolName ||
    '';

  // Link form states
  const [schoolCode, setSchoolCode] = useState(lockedSchoolCode);
  const [entityId, setEntityId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Same-school student search suggestions for Parent
  const [studentSuggestions, setStudentSuggestions] = useState<SameSchoolStudentOption[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);

  // Sync locked school code when user/entity loads
  useEffect(() => {
    if (user?.role === 'PARENT' && lockedSchoolCode) {
      setSchoolCode(lockedSchoolCode);
    }
  }, [user?.role, lockedSchoolCode]);

  // Auto-activate first connected entity if none active (and not manually opened)
  useEffect(() => {
    if (!manualOpen && user?.linkedEntities && user.linkedEntities.length > 0 && !activeEntity) {
      setActiveEntity(user.linkedEntities[0]);
      setIsDismissed(true);
    }
  }, [manualOpen, user?.linkedEntities, activeEntity, setActiveEntity]);

  const fetchSameSchoolStudents = useCallback(async (query: string) => {
    if (user?.role !== 'PARENT') return;
    try {
      setSearchingStudents(true);
      const { data } = await api.get(`/api/auth/same-school-students?q=${encodeURIComponent(query)}`);
      if (data?.students) {
        setStudentSuggestions(data.students);
      }
    } catch {
      // Ignore suggestion fetch errors
    } finally {
      setSearchingStudents(false);
    }
  }, [user?.role]);

  // Listen for "+ Link Another Student" button trigger from EntitySwitcher
  useEffect(() => {
    const handleOpenModal = () => {
      setError('');
      setSuccessMsg('');
      setEntityId('');
      setPassword('');
      if (lockedSchoolCode) {
        setSchoolCode(lockedSchoolCode);
      }
      setManualOpen(true);
      setIsDismissed(false);
      if (user?.role === 'PARENT') {
        fetchSameSchoolStudents('');
      }
    };
    window.addEventListener('acadex:open-link-modal', handleOpenModal);
    return () => window.removeEventListener('acadex:open-link-modal', handleOpenModal);
  }, [lockedSchoolCode, user?.role, fetchSameSchoolStudents]);

  // Fetch suggestions as parent types student ID or name
  useEffect(() => {
    if (!manualOpen && (isDismissed || activeEntity)) return;
    if (user?.role !== 'PARENT') return;
    const timer = setTimeout(() => {
      fetchSameSchoolStudents(entityId);
    }, 220);
    return () => clearTimeout(timer);
  }, [entityId, manualOpen, isDismissed, activeEntity, user?.role, fetchSameSchoolStudents]);

  useEffect(() => {
    if (user?.role === 'SUPPLIER') {
      api.get('/api/schools')
        .then(({ data }) => setSchools(data || []))
        .catch(err => console.error('Failed to fetch schools:', err));
    }
  }, [user?.role]);

  const handleClose = () => {
    setManualOpen(false);
    setIsDismissed(true);
    setError('');
    setSuccessMsg('');
    sessionStorage.setItem('acadex_dismiss_force_link', 'true');
    if (user?.linkedEntities && user.linkedEntities.length > 0 && !activeEntity) {
      setActiveEntity(user.linkedEntities[0]);
    }
  };

  const shouldShow =
    (user?.role === 'PARENT' || user?.role === 'SUPPLIER') &&
    (manualOpen || (!isDismissed && !activeEntity));

  if (!shouldShow) {
    return null;
  }

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');

    const effectiveSchoolCode = user?.role === 'PARENT' && lockedSchoolCode ? lockedSchoolCode : schoolCode;

    try {
      const response = await api.post('/api/auth/link-entity', {
        schoolCode: effectiveSchoolCode,
        entityId: user?.role === 'PARENT' ? entityId.trim() : effectiveSchoolCode,
        password: password.trim() || undefined
      });

      const updatedLinks: LinkedEntity[] = response.data.linkedEntities || [];
      updateLinkedEntities(updatedLinks);

      if (updatedLinks.length > 0) {
        const newEntity = updatedLinks[updatedLinks.length - 1];
        localStorage.setItem('acadex_active_child_id', newEntity.id);
        setActiveEntity(newEntity);
        setSuccessMsg(`Successfully linked ${newEntity.name}!`);
        setTimeout(() => {
          setManualOpen(false);
          setIsDismissed(true);
          setSuccessMsg('');
        }, 600);
      }
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.error : undefined;
      setError(msg || (err instanceof Error ? err.message : 'Verification failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="portal-modal-overlay"
      onClick={handleClose}
      style={{
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.82)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16
      }}
    >
      <div
        className="portal-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 480,
          width: '100%',
          maxHeight: '90vh',
          overflowY: 'auto',
          border: '1px solid #e2e8f0',
          background: '#ffffff',
          borderRadius: 18,
          position: 'relative',
          boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
          padding: 24
        }}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={handleClose}
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            background: '#f1f5f9',
            border: 'none',
            color: '#64748b',
            cursor: 'pointer',
            fontSize: '1.1rem',
            width: 36,
            height: 36,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.15s ease',
            zIndex: 10
          }}
          title="Close dialog"
        >
          <i className="fas fa-times"></i>
        </button>

        <div className="portal-modal-header" style={{ textAlign: 'center', display: 'block', paddingTop: 6, paddingBottom: 16, borderBottom: 'none' }}>
          <div style={{
            width: 56,
            height: 56,
            background: '#eff6ff',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 12px',
            color: '#2563eb'
          }}>
            <i className={`fas ${user?.role === 'PARENT' ? 'fa-user-graduate' : 'fa-truck'}`} style={{ fontSize: '1.35rem' }}></i>
          </div>
          <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 900, color: '#0f172a' }}>
            {user?.role === 'PARENT' ? 'Link Another Student' : 'Connect to a School'}
          </h2>
          <p style={{ marginTop: 6, fontSize: '0.84rem', color: '#64748b', lineHeight: 1.4 }}>
            {user?.role === 'PARENT'
              ? lockedSchoolName
                ? `Link another child enrolled at ${lockedSchoolName}.`
                : 'Enter your child\'s details to access their academic and attendance profile.'
              : 'Select a school to offer your services. Your request will be reviewed by the school admin.'}
          </p>
        </div>

        <form onSubmit={handleLink} className="portal-modal-body" style={{ padding: 0 }}>
          {error && (
            <div style={{ padding: '10px 14px', background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: 10, marginBottom: 14, fontSize: '0.84rem', textAlign: 'center', fontWeight: 600 }}>
              <i className="fas fa-exclamation-circle" style={{ marginRight: 6 }}></i> {error}
            </div>
          )}

          {successMsg && (
            <div style={{ padding: '10px 14px', background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0', borderRadius: 10, marginBottom: 14, fontSize: '0.84rem', textAlign: 'center', fontWeight: 700 }}>
              <i className="fas fa-check-circle" style={{ marginRight: 6 }}></i> {successMsg}
            </div>
          )}

          {user?.role === 'SUPPLIER' && (
            <div className="portal-form-group" style={{ marginBottom: 14 }}>
              <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#334155', marginBottom: 6, display: 'block' }}>
                Select School to Link
              </label>
              <select
                className="portal-input"
                required
                value={schoolCode}
                onChange={e => setSchoolCode(e.target.value)}
              >
                <option value="">-- Choose a School --</option>
                {schools
                  .filter(s => !user.linkedEntities?.some(l => l.schoolCode === s.code))
                  .map(s => (
                    <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
                  ))}
              </select>
            </div>
          )}

          {user?.role === 'PARENT' && (
            <>
              {lockedSchoolCode ? (
                <div style={{
                  marginBottom: 14,
                  padding: '12px 14px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: 10
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Institution (Same-School Lock)
                      </div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a', marginTop: 2 }}>
                        {lockedSchoolName || 'Current School'} <span style={{ color: '#2563eb', fontSize: '0.8rem' }}>({lockedSchoolCode})</span>
                      </div>
                    </div>
                    <span style={{
                      background: '#dbeafe',
                      color: '#1d4ed8',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      padding: '4px 10px',
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      whiteSpace: 'nowrap'
                    }}>
                      <i className="fas fa-lock"></i> Same School Only
                    </span>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 6 }}>
                    To prevent cross-mixing records across different schools, you can only link students enrolled in {lockedSchoolName || 'this school'}.
                  </div>
                </div>
              ) : (
                <div className="portal-form-group" style={{ marginBottom: 14 }}>
                  <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#334155', marginBottom: 6, display: 'block' }}>
                    School Access Code
                  </label>
                  <input
                    type="text"
                    className="portal-input"
                    placeholder="e.g. AX-GOXN5P"
                    required
                    value={schoolCode}
                    onChange={e => setSchoolCode(e.target.value)}
                  />
                </div>
              )}

              <div className="portal-form-group" style={{ marginBottom: 14 }}>
                <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#334155', marginBottom: 6, display: 'block' }}>
                  Student ID or Full Name *
                </label>
                <input
                  type="text"
                  className="portal-input"
                  placeholder="e.g. STU-26000330 or student's full name"
                  required
                  value={entityId}
                  onChange={e => setEntityId(e.target.value)}
                />

                {/* Same-School Quick Student Picker */}
                {studentSuggestions.length > 0 && (
                  <div style={{
                    marginTop: 8,
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    background: '#f8fafc',
                    maxHeight: 165,
                    overflowY: 'auto'
                  }}>
                    <div style={{ padding: '6px 10px', fontSize: '0.7rem', fontWeight: 800, color: '#64748b', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between' }}>
                      <span>Students in {lockedSchoolName || 'this school'} (Click to select)</span>
                      {searchingStudents && <i className="fas fa-spinner fa-spin"></i>}
                    </div>
                    {studentSuggestions.map(s => {
                      const isChosen = entityId.trim().toLowerCase() === s.studentId.toLowerCase();
                      return (
                        <div
                          key={s.id}
                          onClick={() => setEntityId(s.studentId)}
                          style={{
                            padding: '8px 12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            borderBottom: '1px solid #f1f5f9',
                            background: isChosen ? '#eff6ff' : 'transparent',
                            fontSize: '0.82rem'
                          }}
                        >
                          <div>
                            <strong style={{ color: '#0f172a' }}>{s.name}</strong>
                            <span style={{ color: '#64748b', marginLeft: 6, fontSize: '0.75rem' }}>({s.className.trim()})</span>
                          </div>
                          <span style={{ fontWeight: 700, color: '#2563eb', fontSize: '0.76rem' }}>
                            {s.studentId}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="portal-form-group" style={{ marginBottom: 16 }}>
                <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#334155', marginBottom: 6, display: 'block' }}>
                  Student Portal Password <span style={{ fontWeight: 500, color: '#94a3b8', fontSize: '0.78rem' }}>(Optional)</span>
                </label>
                <input
                  type="password"
                  className="portal-input"
                  placeholder="Leave blank or enter student password for instant verification"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                />
                <small style={{ color: '#64748b', fontSize: '0.74rem', marginTop: 4, display: 'block' }}>
                  If you already have an approved child at this school, linking another child in the same school is automatically verified.
                </small>
              </div>
            </>
          )}

          <button
            type="submit"
            className="portal-btn-primary"
            style={{ width: '100%', padding: '12px', fontWeight: 800, borderRadius: 10, fontSize: '0.9rem', justifyContent: 'center' }}
            disabled={loading}
          >
            {loading ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-spinner fa-spin"></i> Linking Student...
              </span>
            ) : (
              user?.role === 'PARENT' ? 'Link Student Account' : 'Request School Connection'
            )}
          </button>
        </form>

        {/* CURRENTLY CONNECTED SECTION */}
        {user?.linkedEntities && user.linkedEntities.length > 0 && (
          <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 16, marginTop: 18 }}>
            <h4 style={{ margin: '0 0 10px', fontSize: '0.8rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Linked Students in {lockedSchoolName || 'School'} ({user.linkedEntities.length})
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {user.linkedEntities.map(entity => (
                <div
                  key={entity.id}
                  onClick={() => {
                    localStorage.setItem('acadex_active_child_id', entity.id);
                    setActiveEntity(entity);
                    setManualOpen(false);
                    setIsDismissed(true);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    background: activeEntity?.id === entity.id ? '#eff6ff' : '#f8fafc',
                    borderRadius: 10,
                    border: activeEntity?.id === entity.id ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>{entity.name}</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{entity.schoolName}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {entity.status === 'PENDING' ? (
                      <span className="portal-badge warning" style={{ fontSize: '0.65rem', textTransform: 'uppercase' }}>
                        Pending
                      </span>
                    ) : (
                      <span className="portal-badge success" style={{ fontSize: '0.65rem', textTransform: 'uppercase' }}>
                        Approved
                      </span>
                    )}
                    <span style={{ fontSize: '0.76rem', color: '#2563eb', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Switch <i className="fas fa-chevron-right" style={{ fontSize: '0.65rem' }}></i>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="portal-modal-footer" style={{ textAlign: 'center', fontSize: '0.75rem', color: '#94a3b8', borderTop: 'none', paddingTop: 14 }}>
          <i className="fas fa-lock" style={{ marginRight: 4 }}></i> Strict same-school isolation powered by Acadex Core.
        </div>
      </div>
    </div>
  );
}
