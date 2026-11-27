import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { BASE_URL } from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';
import '../../../styles/portal.css';

interface DoctorNoteItem {
  id: string;
  title: string;
  allergies: string;
  dietaryNotes: string;
  doctorOrClinic: string;
  fileUrl: string | null;
  fileName: string | null;
  uploadedBy: string;
  uploadedAt: string;
}

interface DayMeals {
  breakfast?: string;
  lunch?: string;
  dinner?: string;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const COMMON_ALLERGY_PRESETS = [
  'Peanuts / Groundnuts',
  'Tree Nuts',
  'Cow Milk / Dairy (Lactose)',
  'Eggs',
  'Wheat / Gluten',
  'Fish / Seafood',
  'Soy',
  'Sesame'
];

export default function ParentWallet() {
  const { activeEntity } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [chronicConditions, setChronicConditions] = useState<string[]>([]);
  const [bloodGroup, setBloodGroup] = useState<string>('Not Recorded');
  const [dietaryNotes, setDietaryNotes] = useState<string>('');
  const [doctorNotes, setDoctorNotes] = useState<DoctorNoteItem[]>([]);

  // Weekly Dining Menu from school kitchen
  const [weeklyMenu, setWeeklyMenu] = useState<Record<string, DayMeals> | null>(null);
  const [menuWeekStarting, setMenuWeekStarting] = useState<string | null>(null);

  // Form state for updating allergies & uploading Doctor's Note
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [allergiesInput, setAllergiesInput] = useState('');
  const [dietaryNotesInput, setDietaryNotesInput] = useState('');
  const [doctorOrClinicInput, setDoctorOrClinicInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const studentName = activeEntity?.name || 'Your Child';
  const studentCode = activeEntity?.code || '';
  const className = activeEntity?.gradeLevel || '';
  const schoolName = activeEntity?.schoolName || 'School';

  const resolveMediaUrl = (url?: string | null) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  const fetchMedicalAndDiningData = useCallback(async () => {
    if (!activeEntity?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [clinicRes, menuRes] = await Promise.all([
        api.get(`/api/clinic/parent-summary?studentId=${activeEntity.id}`).catch(() => null),
        api.get('/api/dining-hall/menu').catch(() => null)
      ]);

      if (clinicRes?.data?.profile) {
        const prof = clinicRes.data.profile;
        const fetchedAllergies = Array.isArray(prof.allergies) ? prof.allergies : [];
        setAllergies(fetchedAllergies);
        setAllergiesInput(fetchedAllergies.join(', '));
        setChronicConditions(Array.isArray(prof.chronicConditions) ? prof.chronicConditions : []);
        setBloodGroup(prof.bloodGroup || 'Not Recorded');
        setDietaryNotes(prof.dietaryNotes || '');
        setDietaryNotesInput(prof.dietaryNotes || '');
        setDoctorNotes(Array.isArray(prof.doctorNotes) ? prof.doctorNotes : []);
      }

      if (menuRes?.data?.menuData) {
        setWeeklyMenu(menuRes.data.menuData);
        setMenuWeekStarting(menuRes.data.weekStarting || null);
      }
    } catch (err) {
      console.error('Failed to load student medical allergies and dining data:', err);
    } finally {
      setLoading(false);
    }
  }, [activeEntity?.id]);

  useEffect(() => {
    fetchMedicalAndDiningData();
  }, [fetchMedicalAndDiningData]);

  const handleTogglePresetAllergy = (preset: string) => {
    const currentList = allergiesInput
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const exists = currentList.some(item => item.toLowerCase() === preset.toLowerCase());
    const nextList = exists
      ? currentList.filter(item => item.toLowerCase() !== preset.toLowerCase())
      : [...currentList, preset];
    setAllergiesInput(nextList.join(', '));
  };

  const handleSaveAllergiesAndDoctorNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntity?.id) return;

    setSubmitting(true);
    try {
      let uploadedFileUrl: string | null = null;
      let uploadedFileName: string | null = null;

      if (selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        const uploadRes = await api.post('/api/clinic/parent/upload-doctor-note', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        uploadedFileUrl = uploadRes.data?.fileUrl || null;
        uploadedFileName = uploadRes.data?.fileName || selectedFile.name;
      }

      await api.post('/api/clinic/parent/allergies', {
        studentId: activeEntity.id,
        allergies: allergiesInput,
        dietaryNotes: dietaryNotesInput,
        doctorOrClinic: doctorOrClinicInput,
        fileUrl: uploadedFileUrl,
        fileName: uploadedFileName
      });

      showToast("Allergies and Doctor's Note saved to student medical form & shared with kitchen", 'success');
      setSelectedFile(null);
      setDoctorOrClinicInput('');
      setShowUpdateForm(false);
      await fetchMedicalAndDiningData();
    } catch (err: unknown) {
      const errorMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Failed to save allergies & doctor's note";
      showToast(errorMsg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDoctorNote = async (noteId: string) => {
    try {
      await api.delete(`/api/clinic/parent/doctor-note/${noteId}`);
      showToast("Doctor's note removed", 'info');
      await fetchMedicalAndDiningData();
    } catch {
      showToast("Failed to remove doctor's note", 'error');
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 1200, margin: '0 auto', paddingBottom: 40 }}>
        <SkeletonLoader type="card" count={2} />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', paddingBottom: 48 }}>
      {/* HERO BANNER */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0b2545 0%, #1e3a8a 60%, #1d4ed8 100%)',
          borderRadius: 20,
          padding: '28px 32px',
          color: '#fff',
          marginBottom: 24,
          boxShadow: '0 12px 30px rgba(11, 37, 69, 0.16)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 20
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                background: 'rgba(255,255,255,0.15)',
                padding: '4px 12px',
                borderRadius: 999,
                fontSize: '0.74rem',
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase'
              }}
            >
              <i className="fas fa-heartbeat" style={{ marginRight: 6 }}></i>
              Medical Form Allergies & School Dining
            </span>
            {studentCode && (
              <span
                style={{
                  background: 'rgba(255,255,255,0.12)',
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontSize: '0.75rem',
                  fontFamily: 'monospace',
                  fontWeight: 700
                }}
              >
                {studentCode}
              </span>
            )}
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: '1.65rem', fontWeight: 900, color: '#fff' }}>
            {studentName} — Dietary & Allergy Care
          </h1>
          <p style={{ margin: 0, color: '#cbd5e1', fontSize: '0.9rem', maxWidth: 680, lineHeight: 1.5 }}>
            Allergies are synchronized directly with {studentName}&apos;s official School Medical Form at {schoolName}
            {className ? ` (${className})` : ''}. Upload your doctor&apos;s notes affirming allergies so the dining hall and kitchen team can safely prepare allergen-free meals.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setShowUpdateForm(prev => !prev)}
            style={{
              background: '#10b981',
              color: '#fff',
              border: 'none',
              borderRadius: 12,
              padding: '11px 18px',
              fontSize: '0.86rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)'
            }}
          >
            <i className={showUpdateForm ? 'fas fa-times' : 'fas fa-file-medical'}></i>
            {showUpdateForm ? 'Close Form' : "Update Allergies & Upload Doctor's Note"}
          </button>
          <button
            type="button"
            onClick={() => navigate('/parent/clinic?tab=profile')}
            style={{
              background: 'rgba(255,255,255,0.14)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.28)',
              borderRadius: 12,
              padding: '11px 16px',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8
            }}
          >
            <i className="fas fa-notes-medical"></i>
            View Full Medical Form
          </button>
        </div>
      </div>

      {/* UPDATE ALLERGIES & UPLOAD DOCTOR'S NOTE FORM */}
      {showUpdateForm && (
        <div
          style={{
            background: '#fff',
            borderRadius: 16,
            border: '2px solid #3b82f6',
            padding: 24,
            marginBottom: 24,
            boxShadow: '0 8px 24px rgba(37, 99, 235, 0.1)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-user-md" style={{ color: '#2563eb' }}></i>
                Update Student Medical Form Allergies & Attach Doctor&apos;s Note
              </h3>
              <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
                Changes saved here update {studentName}&apos;s official clinic medical form and immediately alert the school kitchen & dining staff.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveAllergiesAndDoctorNote}>
            {/* Quick-Select Common Food Allergies */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: 8 }}>
                Quick-Toggle Common Food & Medical Allergens
              </label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {COMMON_ALLERGY_PRESETS.map(preset => {
                  const isSelected = allergiesInput
                    .split(',')
                    .map(s => s.trim().toLowerCase())
                    .includes(preset.toLowerCase());
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleTogglePresetAllergy(preset)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 999,
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: isSelected ? '1.5px solid #dc2626' : '1px solid #cbd5e1',
                        background: isSelected ? '#fef2f2' : '#f8fafc',
                        color: isSelected ? '#dc2626' : '#475569',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6
                      }}
                    >
                      <i className={isSelected ? 'fas fa-check-circle' : 'fas fa-plus-circle'}></i>
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 16, marginBottom: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>
                  Allergies (comma-separated, synced with Medical Form) *
                </label>
                <input
                  type="text"
                  value={allergiesInput}
                  onChange={e => setAllergiesInput(e.target.value)}
                  placeholder="e.g. Peanuts, Lactose / Dairy, Penicillin"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.88rem'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>
                  Doctor / Hospital / Medical Practice Name
                </label>
                <input
                  type="text"
                  value={doctorOrClinicInput}
                  onChange={e => setDoctorOrClinicInput(e.target.value)}
                  placeholder="e.g. Dr. K. Ndlovu — Mater Dei Hospital"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.88rem'
                  }}
                />
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>
                Special Dietary & Meal Preparation Instructions for School Kitchen
              </label>
              <textarea
                rows={2}
                value={dietaryNotesInput}
                onChange={e => setDietaryNotesInput(e.target.value)}
                placeholder="e.g. Strictly avoid groundnut oil, peanut butter, and dairy milk. Provide fruit or lactose-free alternative."
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.88rem',
                  fontFamily: 'inherit'
                }}
              />
            </div>

            <div
              style={{
                background: '#f8fafc',
                border: '1px dashed #94a3b8',
                borderRadius: 12,
                padding: '14px 16px',
                marginBottom: 18,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a', marginBottom: 2 }}>
                  <i className="fas fa-file-upload" style={{ color: '#2563eb', marginRight: 8 }}></i>
                  Upload Doctor&apos;s Note Affirming Allergies (PDF, JPG, PNG, DOC)
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  Attach the signed medical note or allergy test certificate so the school can verify and prepare safe meals.
                </div>
              </div>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                onChange={e => setSelectedFile(e.target.files?.[0] || null)}
                style={{ fontSize: '0.82rem' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowUpdateForm(false)}
                style={{
                  padding: '10px 16px',
                  borderRadius: 10,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#475569',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  padding: '10px 20px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8
                }}
              >
                <i className="fas fa-save"></i>
                {submitting ? 'Saving to Medical Form...' : "Save Allergies & Doctor's Note"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MEDICAL FORM ALLERGIES & DOCTOR'S NOTES SECTION */}
      <div
        style={{
          background: '#fff',
          borderRadius: 16,
          border: '1px solid #e2e8f0',
          padding: 24,
          marginBottom: 24,
          boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
              <i className="fas fa-allergies" style={{ color: '#e11d48' }}></i>
              Allergies & Dietary Medical Profile (From Student Medical Form)
            </h2>
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
              Live allergy and medical restrictions pulled from {studentName}&apos;s official health record and shared with the school dining hall.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowUpdateForm(true)}
            style={{
              background: '#eff6ff',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe',
              borderRadius: 10,
              padding: '8px 14px',
              fontSize: '0.82rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <i className="fas fa-upload"></i>
            {doctorNotes.length > 0 ? "Add / Update Doctor's Note" : "Upload Doctor's Note"}
          </button>
        </div>

        {/* Allergies & Medical Summary Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 16, marginBottom: 20 }}>
          {/* Recorded Allergies Box */}
          <div
            style={{
              background: allergies.length > 0 ? '#fff1f2' : '#f8fafc',
              border: `1.5px solid ${allergies.length > 0 ? '#fecdd3' : '#e2e8f0'}`,
              borderRadius: 14,
              padding: 18
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: allergies.length > 0 ? '#be123c' : '#64748b' }}>
                <i className="fas fa-exclamation-triangle" style={{ marginRight: 6 }}></i>
                Recorded Medical Allergies
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: allergies.length > 0 ? '#ffe4e6' : '#e2e8f0',
                  color: allergies.length > 0 ? '#be123c' : '#475569'
                }}
              >
                {allergies.length} Recorded
              </span>
            </div>

            {allergies.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {allergies.map((allergy, idx) => (
                  <span
                    key={idx}
                    style={{
                      background: '#fff',
                      border: '1px solid #fda4af',
                      color: '#9f1239',
                      padding: '6px 12px',
                      borderRadius: 999,
                      fontSize: '0.84rem',
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6
                    }}
                  >
                    <i className="fas fa-ban" style={{ color: '#e11d48', fontSize: '0.75rem' }}></i>
                    {allergy}
                  </span>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.86rem', color: '#64748b', lineHeight: 1.5 }}>
                No allergies are currently recorded on {studentName}&apos;s medical form. Click <strong>Update Allergies &amp; Upload Doctor&apos;s Note</strong> above to add any food or medical allergies.
              </div>
            )}
          </div>

          {/* Kitchen & Dietary Instructions Box */}
          <div
            style={{
              background: '#f0fdf4',
              border: '1.5px solid #bbf7d0',
              borderRadius: 14,
              padding: 18
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#15803d' }}>
                <i className="fas fa-utensils" style={{ marginRight: 6 }}></i>
                Kitchen Meal Provision Instructions
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#166534' }}>
                Blood Group: {bloodGroup}
              </span>
            </div>
            <div style={{ fontSize: '0.86rem', color: '#14532d', lineHeight: 1.5 }}>
              {dietaryNotes ? (
                <strong>{dietaryNotes}</strong>
              ) : allergies.length > 0 ? (
                <span>
                  Kitchen staff are alerted to provide meals strictly free of <strong>{allergies.join(', ')}</strong>.
                </span>
              ) : (
                <span>Standard balanced school meal service (no special dietary exclusions on file).</span>
              )}
            </div>
            {chronicConditions.length > 0 && (
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #dcfce7', fontSize: '0.78rem', color: '#166534' }}>
                <strong>Medical Conditions on File:</strong> {chronicConditions.join(', ')}
              </div>
            )}
          </div>
        </div>

        {/* Uploaded Doctor's Notes Affirming Allergies */}
        <div>
          <h3 style={{ margin: '0 0 12px', fontSize: '0.95rem', fontWeight: 800, color: '#1e293b', display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="fas fa-file-medical-alt" style={{ color: '#2563eb' }}></i>
            Uploaded Doctor&apos;s Notes Affirming Allergies ({doctorNotes.length})
          </h3>

          {doctorNotes.length === 0 ? (
            <div
              style={{
                background: '#f8fafc',
                border: '1px dashed #cbd5e1',
                borderRadius: 12,
                padding: '20px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 10,
                    background: '#eff6ff',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.1rem',
                    flexShrink: 0
                  }}
                >
                  <i className="fas fa-file-Contract"></i>
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#1e293b' }}>
                    No Doctor&apos;s Note Uploaded Yet
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                    Upload a signed doctor&apos;s note or medical certificate affirming {studentName}&apos;s allergies so the school kitchen can prepare compliant meals.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUpdateForm(true)}
                style={{
                  background: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 9,
                  padding: '8px 14px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <i className="fas fa-upload" style={{ marginRight: 6 }}></i>
                Upload Doctor&apos;s Note
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {doctorNotes.map(note => (
                <div
                  key={note.id}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        background: '#dbeafe',
                        color: '#1d4ed8',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '1rem',
                        flexShrink: 0,
                        marginTop: 2
                      }}
                    >
                      <i className="fas fa-file-medical"></i>
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span>{note.doctorOrClinic || "Doctor's Allergy Affirmation"}</span>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#dcfce7', color: '#15803d' }}>
                          Verified on File • {note.uploadedAt}
                        </span>
                      </div>
                      {note.allergies && (
                        <div style={{ fontSize: '0.82rem', color: '#be123c', fontWeight: 700, marginTop: 2 }}>
                          Affirmed Allergies: {note.allergies}
                        </div>
                      )}
                      {note.dietaryNotes && (
                        <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: 2 }}>
                          Kitchen Note: {note.dietaryNotes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {note.fileUrl && (
                      <a
                        href={resolveMediaUrl(note.fileUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          background: '#fff',
                          border: '1px solid #cbd5e1',
                          color: '#1d4ed8',
                          padding: '7px 12px',
                          borderRadius: 8,
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6
                        }}
                      >
                        <i className="fas fa-download"></i>
                        {note.fileName || "View Doctor's Note"}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteDoctorNote(note.id)}
                      title="Remove Doctor's Note"
                      style={{
                        background: '#fff',
                        border: '1px solid #fecdd3',
                        color: '#e11d48',
                        padding: '7px 10px',
                        borderRadius: 8,
                        fontSize: '0.8rem',
                        cursor: 'pointer'
                      }}
                    >
                      <i className="fas fa-trash-alt"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* WEEKLY SCHOOL DINING HALL MENU */}
      {weeklyMenu && (
        <div
          style={{
            background: '#fff',
            borderRadius: 16,
            border: '1px solid #e2e8f0',
            padding: 24,
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            <div>
              <h2 style={{ margin: '0 0 4px', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-utensils" style={{ color: '#ea580c' }}></i>
                Weekly School Dining Hall Menu
              </h2>
              <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
                Published institutional meal schedule{menuWeekStarting ? ` (Week commencing ${new Date(menuWeekStarting).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })})` : ''}. Meals for students with medical doctor&apos;s notes are adapted accordingly.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: 14 }}>
            {DAYS.map(day => {
              const meals = weeklyMenu[day] || weeklyMenu[day.toLowerCase()] || {};
              return (
                <div
                  key={day}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: 16
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a', marginBottom: 10, paddingBottom: 6, borderBottom: '1px solid #e2e8f0' }}>
                    {day}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: 8 }}>
                    <span style={{ fontWeight: 700, color: '#d97706', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase' }}>
                      Breakfast
                    </span>
                    {meals.breakfast || 'Standard Morning Porridge & Bread'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: 8 }}>
                    <span style={{ fontWeight: 700, color: '#059669', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase' }}>
                      Lunch
                    </span>
                    {meals.lunch || 'Balanced Hot Midday Meal'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                    <span style={{ fontWeight: 700, color: '#4f46e5', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase' }}>
                      Dinner
                    </span>
                    {meals.dinner || 'Wholesome Evening Supper'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
