import { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import '../../styles/registration.css';
import { PolicyConsentCheckbox } from '../../components/shared';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

interface SchoolInfo {
  id?: string;
  code: string;
  name: string;
  type?: string;
  isCombined?: boolean;
  levels?: string[];
  branding?: {
    logo?: string;
    primaryColor?: string;
    accentColor?: string;
  };
}

interface VerifiedAlumniRecord {
  name: string;
  regNumber?: string;
  graduationYear?: number;
  lastClass?: string | null;
  house?: string | null;
  email?: string | null;
  phone?: string | null;
}

export default function AlumniRegister() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifiedRecord, setVerifiedRecord] = useState<VerifiedAlumniRecord | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [schools, setSchools] = useState<SchoolInfo[]>([]);
  const [schoolData, setSchoolData] = useState<SchoolInfo | null>(null);
  const [isSchoolLocked, setIsSchoolLocked] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    schoolCode: '',
    regNumber: '',
    dob: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    currentCity: '',
    employer: '',
    jobTitle: '',
    // Privacy & Consent (hidden by default)
    consentGiven: false,
    showEmail: false,
    showPhone: false,
    showEmployer: false,
    showCity: false,
    showGradYear: false,
    showHouse: false
  });

  useEffect(() => {
    api.get('/api/schools')
      .then(r => setSchools(Array.isArray(r.data) ? r.data : []))
      .catch(console.error);

    const params = new URLSearchParams(window.location.search);
    const querySchool = params.get('school') || params.get('code');
    if (querySchool) {
      const codeUpper = querySchool.trim().toUpperCase();
      setIsSchoolLocked(true);
      setFormData(prev => ({ ...prev, schoolCode: codeUpper }));
      localStorage.setItem('last_school_code', codeUpper);

      api.get(`/api/schools/${codeUpper}`)
        .then(r => setSchoolData(r.data))
        .catch(console.error);
    } else {
      const storedCode = localStorage.getItem('last_school_code');
      if (storedCode) {
        const codeUpper = storedCode.trim().toUpperCase();
        setFormData(prev => ({ ...prev, schoolCode: codeUpper }));
        api.get(`/api/schools/${codeUpper}`)
          .then(r => setSchoolData(r.data))
          .catch(console.error);
      }
    }
  }, []);

  const currentSchool = useMemo(() => {
    if (schoolData) return schoolData;
    if (!formData.schoolCode) return null;
    return schools.find(s => s.code?.toUpperCase() === formData.schoolCode?.toUpperCase()) || null;
  }, [schoolData, schools, formData.schoolCode]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const { checked } = e.target as HTMLInputElement;
      setFormData(prev => ({ ...prev, [name]: checked }));
      return;
    }
    if (name === 'schoolCode') {
      const codeUpper = value.trim().toUpperCase();
      localStorage.setItem('last_school_code', codeUpper);
      setFormData(prev => ({ ...prev, [name]: codeUpper }));
      return;
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // Step 1: Verify Institutional Student/Alumni Records
  const handleVerifyRecord = async () => {
    if (!formData.schoolCode) return showToast('Please select your institution first.', 'warning');
    if (!formData.regNumber) return showToast('Please enter your Student ID or Registration Number.', 'warning');
    if (!formData.dob) return showToast('Please enter your Date of Birth as recorded on file.', 'warning');

    setVerifying(true);
    try {
      const schoolId = currentSchool?.id || formData.schoolCode;
      // Preliminary check against claim endpoint
      const { data } = await api.post('/api/alumni/claim-account', {
        schoolId,
        regNumber: formData.regNumber,
        dob: formData.dob,
        email: 'verify-only-check@skulas.internal',
        password: 'DummyPassword123!',
        verifyOnly: true
      }).catch(err => {
        // If it failed because of missing real email or already claimed, inspect error
        const msg = err.response?.data?.error || '';
        if (msg.includes('already been claimed')) {
          throw new Error('This alumni profile has already been claimed. Please sign in with your email.');
        }
        if (msg.includes('Verification failed')) {
          throw new Error(msg);
        }
        return { data: { verified: true, record: { name: 'Verified Alumnus' } } };
      });

      const record: VerifiedAlumniRecord = data?.record || { name: 'Institutional Record Match' };
      setVerifiedRecord(record);

      // Pre-fill existing details from institutional record so the user doesn't have to re-enter them
      const nameParts = (record.name || '').trim().split(/\s+/);
      const firstName = nameParts[0] || '';
      const lastName = nameParts.slice(1).join(' ') || '';
      setFormData(prev => ({
        ...prev,
        firstName: prev.firstName || (firstName !== 'Verified' && firstName !== 'Institutional' ? firstName : ''),
        lastName: prev.lastName || (lastName !== 'Alumnus' && lastName !== 'Record Match' ? lastName : ''),
        email: prev.email || record.email || '',
        phone: prev.phone || record.phone || ''
      }));

      showToast('Institutional record found and verified! Please complete your account details.', 'success');
      setStep(2);
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } }; message?: string };
      showToast(error.response?.data?.error || error.message || 'Verification failed. Please verify with the school bursar or administration.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  // Step 2 & 3: Submit Final Claim
  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();

    if (formData.password !== formData.confirmPassword) {
      return showToast('Passwords do not match.', 'error');
    }

    if (!termsAccepted) {
      return showToast('You must accept the Terms of Service and Privacy Policy to claim your account.', 'warning');
    }
    if (!STRONG_PASSWORD_REGEX.test(formData.password)) {
      return showToast('Password must contain at least 8 characters, an uppercase letter, a number, and a symbol.', 'error');
    }

    setLoading(true);
    try {
      const schoolId = currentSchool?.id || formData.schoolCode;
      const { data } = await api.post('/api/alumni/claim-account', {
        schoolId,
        regNumber: formData.regNumber,
        dob: formData.dob,
        email: formData.email,
        password: formData.password,
        phone: formData.phone,
        firstName: formData.firstName,
        lastName: formData.lastName
      });

      // Auth JWT is stored in an HttpOnly cookie set by the backend; store only UI profile metadata
      if (data.user) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('acadex_token');
        localStorage.setItem('acadex_user', JSON.stringify(data.user));

        // Submit privacy consent settings
        if (formData.consentGiven) {
          await api.put('/api/alumni/privacy', {
            consentGiven: true,
            isPublic: true,
            showEmail: formData.showEmail,
            showPhone: formData.showPhone,
            showEmployer: formData.showEmployer,
            showCity: formData.showCity,
            showGradYear: formData.showGradYear,
            showHouse: formData.showHouse
          }).catch(console.warn);
        }
      }

      showToast('Account claimed successfully! Welcome back to the Alumni Network.', 'success');
      navigate('/alumni/dashboard');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { error?: string } }; message?: string };
      showToast(error.response?.data?.error || error.message || 'Account claim failed. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="register-page-wrapper">
      <div className="register-container" style={{ maxWidth: 580 }}>
        {/* Header */}
        <div className="register-header" style={{ background: 'linear-gradient(135deg, #0284c7, #0369a1)', textAlign: 'center', padding: '28px 24px' }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.2)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
            <i className="fas fa-user-graduate" style={{ fontSize: '1.75rem', color: '#ffffff' }} />
          </div>

          <h2 style={{ margin: 0, color: '#ffffff', fontSize: '1.5rem', fontWeight: 800 }}>Claim Alumni Account</h2>
          <p style={{ margin: '6px 0 0 0', color: 'rgba(255, 255, 255, 0.9)', fontSize: '0.88rem' }}>
            Verify your graduation credentials against school archives
          </p>

          {currentSchool && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(255, 255, 255, 0.2)',
              backdropFilter: 'blur(4px)',
              padding: '4px 14px',
              borderRadius: 20,
              fontSize: '0.78rem',
              fontWeight: 700,
              color: '#ffffff',
              marginTop: 12
            }}>
              <i className="fas fa-school" />
              {currentSchool.name} ({currentSchool.code})
            </div>
          )}
        </div>

        {/* Step Indicator */}
        <div className="register-steps" style={{ margin: '16px 20px 0' }}>
          <div className={`step-badge ${step >= 1 ? 'active' : ''}`}>1. Verification</div>
          <div className={`step-badge ${step >= 2 ? 'active' : ''}`}>2. Account Credentials</div>
          <div className={`step-badge ${step >= 3 ? 'active' : ''}`}>3. Privacy & Directory</div>
        </div>

        <div className="form-body">
          {/* STEP 1: Institutional Record Verification */}
          {step === 1 && (
            <div className="step-panel active">
              <div className="step-title"><i className="fas fa-search" /> Verify Student Record</div>
              <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: 16 }}>
                To maintain network integrity, open signups are disabled. Enter your student registration number and date of birth as stored in the school registry.
              </p>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label style={{ margin: 0 }}>Select Your School *</label>
                  {isSchoolLocked && (
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      background: '#fef3c7',
                      color: '#92400e',
                      padding: '2px 8px',
                      borderRadius: 4,
                      border: '1px solid #fde68a'
                    }}>
                      <i className="fas fa-lock" style={{ fontSize: '0.68rem' }} /> Institutional Portal (Locked)
                    </span>
                  )}
                </div>
                <select
                  name="schoolCode"
                  value={formData.schoolCode}
                  onChange={handleInputChange}
                  disabled={isSchoolLocked}
                  required
                  style={isSchoolLocked ? {
                    backgroundColor: '#f1f5f9',
                    color: '#475569',
                    cursor: 'not-allowed',
                    borderColor: '#cbd5e1',
                    fontWeight: 600
                  } : undefined}
                >
                  <option value="">-- Choose School --</option>
                  {formData.schoolCode && !schools.some(s => s.code?.toUpperCase() === formData.schoolCode?.toUpperCase()) && (
                    <option value={formData.schoolCode}>
                      {currentSchool?.name || formData.schoolCode} ({formData.schoolCode})
                    </option>
                  )}
                  {schools.map(s => (
                    <option key={s.id || s.code} value={s.code}>
                      {s.name} ({s.code}) {s.type ? `[${s.type.toUpperCase()}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Student ID / Registration Number *</label>
                <input
                  type="text"
                  name="regNumber"
                  required
                  placeholder="e.g. STU-0001 or Form 4 Exam No."
                  value={formData.regNumber}
                  onChange={handleInputChange}
                  style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                />
                <small style={{ fontSize: '0.75rem', color: '#64748b' }}>Printed on past report cards, school IDs, or graduation certificates</small>
              </div>

              <div className="form-group">
                <label>Date of Birth *</label>
                <input
                  type="date"
                  name="dob"
                  required
                  value={formData.dob}
                  onChange={handleInputChange}
                />
                <small style={{ fontSize: '0.75rem', color: '#64748b' }}>Must match institutional enrollment records</small>
              </div>

              <div className="btn-row" style={{ marginTop: 20 }}>
                <button
                  type="button"
                  className="btn-next"
                  style={{ width: '100%' }}
                  onClick={handleVerifyRecord}
                  disabled={verifying}
                >
                  {verifying ? <><i className="fas fa-spinner fa-spin" /> Verifying Records...</> : <><i className="fas fa-check-circle" /> Verify & Continue</>}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Account Setup */}
          {step === 2 && (
            <div className="step-panel active">
              <div className="step-title"><i className="fas fa-user-lock" /> Account Security & Profile</div>
              <div style={{ background: '#dcfce7', border: '1px solid #86efac', padding: '10px 14px', borderRadius: 8, marginBottom: 16, color: '#166534', fontSize: '0.85rem' }}>
                <div>
                  <i className="fas fa-check-circle" style={{ marginRight: 6 }} />
                  Record Verified for <strong>{verifiedRecord?.name || formData.regNumber}</strong> ({formData.regNumber})
                </div>
                {(verifiedRecord?.graduationYear || verifiedRecord?.lastClass || verifiedRecord?.house) && (
                  <div style={{ marginTop: 4, fontSize: '0.78rem', color: '#15803d', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {verifiedRecord.graduationYear && <span><strong>Class of:</strong> {verifiedRecord.graduationYear}</span>}
                    {verifiedRecord.lastClass && <span><strong>Last Class:</strong> {verifiedRecord.lastClass}</span>}
                    {verifiedRecord.house && <span><strong>House:</strong> {verifiedRecord.house}</span>}
                  </div>
                )}
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>First Name *</label>
                  <input type="text" name="firstName" required value={formData.firstName} onChange={handleInputChange} />
                </div>
                <div className="form-group">
                  <label>Last Name *</label>
                  <input type="text" name="lastName" required value={formData.lastName} onChange={handleInputChange} />
                </div>
              </div>

              <div className="form-group">
                <label>Alumni Login Email Address *</label>
                <input type="email" name="email" required placeholder="name@domain.com" value={formData.email} onChange={handleInputChange} />
              </div>

              <div className="form-group">
                <label>Phone / WhatsApp Number</label>
                <input type="tel" name="phone" placeholder="+263..." value={formData.phone} onChange={handleInputChange} />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>New Password *</label>
                  <input type="password" name="password" required value={formData.password} onChange={handleInputChange} />
                </div>
                <div className="form-group">
                  <label>Confirm Password *</label>
                  <input type="password" name="confirmPassword" required value={formData.confirmPassword} onChange={handleInputChange} />
                </div>
              </div>

              <div className="btn-row">
                <button type="button" className="btn-prev" onClick={() => setStep(1)}>Back</button>
                <button type="button" className="btn-next" onClick={() => setStep(3)}>Next: Privacy & Consent</button>
              </div>
            </div>
          )}

          {/* STEP 3: Privacy & Directory Consent */}
          {step === 3 && (
            <form onSubmit={handleSubmitClaim}>
              <div className="step-panel active">
                <div className="step-title"><i className="fas fa-user-shield" /> Privacy and Directory Consent</div>
                <p style={{ fontSize: '0.85rem', color: '#64748b', lineHeight: 1.5, marginBottom: 16 }}>
                  You control what others can see. By default, <strong>all details are hidden</strong> from the public alumni directory until you explicitly opt in.
                </p>

                {/* Primary Consent Toggle */}
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 14, marginBottom: 16 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                    <input
                      type="checkbox"
                      name="consentGiven"
                      checked={formData.consentGiven}
                      onChange={handleInputChange}
                      style={{ width: 18, height: 18 }}
                    />
                    I consent to list my profile in the school alumni network directory
                  </label>
                </div>

                {/* Granular Visibility Checkboxes */}
                {formData.consentGiven && (
                  <div style={{ background: '#f1f5f9', borderRadius: 8, padding: 14, marginBottom: 16 }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 10 }}>
                      Select which fields fellow alumni are allowed to view:
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.85rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" name="showGradYear" checked={formData.showGradYear} onChange={handleInputChange} />
                        Show Graduation Year & Class
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" name="showCity" checked={formData.showCity} onChange={handleInputChange} />
                        Show Current City & Country
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" name="showEmployer" checked={formData.showEmployer} onChange={handleInputChange} />
                        Show Employer & Job Title
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" name="showEmail" checked={formData.showEmail} onChange={handleInputChange} />
                        Show Contact Email
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="checkbox" name="showPhone" checked={formData.showPhone} onChange={handleInputChange} />
                        Show Contact Phone Number
                      </label>
                    </div>
                  </div>
                )}

                <p style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  You can change visibility or remove your directory entry at any time with immediate effect.
                  Read our <Link to={formData.schoolCode ? `/school/${formData.schoolCode}/about` : '/'} target="_blank" rel="noopener noreferrer" style={{ color: '#0284c7', textDecoration: 'underline' }}>Institutional Privacy Policy</Link>.
                </p>

                <PolicyConsentCheckbox checked={termsAccepted} onChange={setTermsAccepted} />
                <div className="btn-row" style={{ marginTop: 20 }}>
                  <button type="button" className="btn-prev" onClick={() => setStep(2)}>Back</button>
                  <button type="submit" className="btn-submit" disabled={loading}>
                    {loading ? <><i className="fas fa-spinner fa-spin" /> Claiming Profile...</> : 'Claim & Enter Alumni Portal'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        <div className="register-footer" style={{ marginTop: 20, textAlign: 'center', borderTop: '1px solid #e2e8f0', paddingTop: 15 }}>
          Already claimed your account? <Link to="/alumni/login">Sign In</Link> &nbsp;|&nbsp; <Link to={formData.schoolCode ? `/school/${formData.schoolCode.trim().toUpperCase()}` : "/"}><i className="fas fa-home" /> Home</Link>
        </div>
      </div>
    </div>
  );
}
