import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';

interface YearOption {
  id: string;
  name: string;
  status: string;
  isCurrent: boolean;
}

interface ClassRow {
  id: string;
  name: string;
  level: string;
  formLevel: number | null;
  programId: string | null;
  capacity: number | null;
  academicYear?: { id: string; name: string; status: string } | null;
  _count?: { enrolments: number };
}

interface EnrolmentRow {
  id: string;
  status: string;
  programId: string;
  startDate: string;
  endDate?: string | null;
  schoolClass?: { id: string; name: string; formLevel: number | null; programId: string | null };
  academicYear?: { id: string; name: string };
}

interface StudentRow {
  id: string;
  studentId: string;
  name: string;
  currentStatus: string;
  enrolments: EnrolmentRow[];
}

export default function EnrolmentsManagerPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'students' | 'classes'>('students');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [years, setYears] = useState<YearOption[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [search, setSearch] = useState('');

  // Create Class Form
  const [showClassModal, setShowClassModal] = useState(false);
  const [classForm, setClassForm] = useState({ name: '', formLevel: '1', programId: 'ZIMSEC', academicYearId: '', capacity: '40' });

  // Enrol Student Form
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [studentForm, setStudentForm] = useState({ firstName: '', lastName: '', dob: '', gender: 'Female', classId: '', admissionNumber: '', studentEmail: '' });
  const [lastStudentInviteUrl, setLastStudentInviteUrl] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [clsRes, stuRes] = await Promise.all([
        api.get('/api/enrolments/classes'),
        api.get(`/api/enrolments/students${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''}`)
      ]);
      setClasses(clsRes.data?.classes || []);
      setYears(clsRes.data?.years || []);
      setStudents(stuRes.data?.students || []);
    } catch {
      showToast('Failed to load classes and enrolments', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await api.post('/api/enrolments/classes', {
        name: classForm.name,
        formLevel: Number(classForm.formLevel) || undefined,
        programId: classForm.programId,
        academicYearId: classForm.academicYearId || undefined,
        capacity: Number(classForm.capacity) || undefined
      });
      showToast('Class created!', 'success');
      setShowClassModal(false);
      setClassForm({ name: '', formLevel: '1', programId: 'ZIMSEC', academicYearId: '', capacity: '40' });
      loadAll();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to create class', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEnrolStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { data } = await api.post('/api/enrolments/students', studentForm);
      showToast(
        data.studentInviteUrl
          ? `Enrolled ${data.student.name} (${data.student.studentId}) + Student Portal invite generated!`
          : `Enrolled ${data.student.name} (${data.student.studentId})`,
        'success'
      );
      setLastStudentInviteUrl(data.studentInviteUrl || '');
      setShowStudentModal(false);
      setStudentForm({ firstName: '', lastName: '', dob: '', gender: 'Female', classId: '', admissionNumber: '', studentEmail: '' });
      loadAll();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to enrol student', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900, color: '#0f172a' }}>Classes &amp; Student Enrolments</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Permanent student records (immutable admission numbers) separated from yearly class &amp; program enrolments.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => setShowClassModal(true)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 10 }}>
            + Create Class
          </button>
          <button type="button" onClick={() => setShowStudentModal(true)} className="portal-btn-primary" style={{ padding: '8px 14px', borderRadius: 10 }}>
            + Enrol New Student
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'inline-flex', gap: 6, background: '#f1f5f9', padding: 5, borderRadius: 12 }}>
          <button type="button" onClick={() => setTab('students')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'students' ? '#0f172a' : 'transparent', color: tab === 'students' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
            Students &amp; Enrolments ({students.length})
          </button>
          <button type="button" onClick={() => setTab('classes')} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: tab === 'classes' ? '#0f172a' : 'transparent', color: tab === 'classes' ? '#fff' : '#475569', fontWeight: 700, cursor: 'pointer' }}>
            Classes by Year ({classes.length})
          </button>
        </div>
        {tab === 'students' && (
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search student name or admission no..." className="portal-input" style={{ width: 280 }} />
        )}
      </div>

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>Loading...</div>
        ) : tab === 'classes' ? (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Class</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Academic Year</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Form / Grade Level</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Program</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Enrolled / Capacity</th>
              </tr>
            </thead>
            <tbody>
              {classes.map(c => (
                <tr key={c.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12, fontWeight: 700 }}>{c.name}</td>
                  <td style={{ padding: 12 }}>{c.academicYear?.name || 'Unassigned'}</td>
                  <td style={{ padding: 12 }}>{c.formLevel ? `Level ${c.formLevel}` : c.level}</td>
                  <td style={{ padding: 12 }}>{c.programId || 'ZIMSEC'}</td>
                  <td style={{ padding: 12 }}>{c._count?.enrolments || 0} / {c.capacity || '∞'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="portal-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12, textAlign: 'left' }}>Admission No.</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Student Name</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Permanent Status</th>
                <th style={{ padding: 12, textAlign: 'left' }}>Active Enrolment</th>
                <th style={{ padding: 12, textAlign: 'left' }}>History</th>
              </tr>
            </thead>
            <tbody>
              {students.map(s => {
                const active = s.enrolments.find(e => e.status === 'Active');
                return (
                  <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12, fontFamily: 'monospace', fontWeight: 700 }}>{s.studentId}</td>
                    <td style={{ padding: 12, fontWeight: 700 }}>{s.name}</td>
                    <td style={{ padding: 12 }}>{s.currentStatus}</td>
                    <td style={{ padding: 12 }}>
                      {active ? `${active.schoolClass?.name || 'Class'} (${active.academicYear?.name || ''} • ${active.programId})` : 'No active enrolment'}
                    </td>
                    <td style={{ padding: 12, fontSize: '0.76rem', color: '#64748b' }}>
                      {s.enrolments.length} record{s.enrolments.length === 1 ? '' : 's'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {lastStudentInviteUrl && (
        <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 12, padding: 12, fontSize: '0.82rem', color: '#065f46', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <strong>Student Portal Invite Ready:</strong> <code style={{ wordBreak: 'break-all' }}>{lastStudentInviteUrl}</code>
          </div>
          <button type="button" onClick={() => setLastStudentInviteUrl('')} style={{ background: 'none', border: 'none', color: '#065f46', fontWeight: 800, cursor: 'pointer' }}>&times;</button>
        </div>
      )}

      {/* Create Class Modal */}
      {showClassModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 460, width: '100%', padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', fontWeight: 800 }}>Create Class</h3>
            <form onSubmit={handleCreateClass} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Class Name *</label>
                <input required className="portal-input" placeholder="e.g. Form 1A or Grade 7 Blue" value={classForm.name} onChange={e => setClassForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Form / Grade Level *</label>
                <input required type="number" min={1} max={13} className="portal-input" value={classForm.formLevel} onChange={e => setClassForm(f => ({ ...f, formLevel: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Program</label>
                <select className="portal-input" value={classForm.programId} onChange={e => setClassForm(f => ({ ...f, programId: e.target.value }))}>
                  <option value="ZIMSEC">ZIMSEC</option>
                  <option value="Cambridge">Cambridge</option>
                  <option value="ECD">ECD</option>
                  <option value="HEXCO">HEXCO / Tertiary</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Academic Year</label>
                <select className="portal-input" value={classForm.academicYearId} onChange={e => setClassForm(f => ({ ...f, academicYearId: e.target.value }))}>
                  <option value="">Current Academic Year</option>
                  {years.map(y => <option key={y.id} value={y.id}>{y.name} ({y.status})</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Capacity</label>
                <input type="number" min={1} className="portal-input" value={classForm.capacity} onChange={e => setClassForm(f => ({ ...f, capacity: e.target.value }))} />
              </div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setShowClassModal(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>Create Class</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enrol Student Modal */}
      {showStudentModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, maxWidth: 480, width: '100%', padding: 24 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.05rem', fontWeight: 800 }}>Enrol New Student</h3>
            <form onSubmit={handleEnrolStudent} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>First Name *</label>
                <input required className="portal-input" value={studentForm.firstName} onChange={e => setStudentForm(f => ({ ...f, firstName: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Last Name *</label>
                <input required className="portal-input" value={studentForm.lastName} onChange={e => setStudentForm(f => ({ ...f, lastName: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Date of Birth</label>
                <input type="date" className="portal-input" value={studentForm.dob} onChange={e => setStudentForm(f => ({ ...f, dob: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Gender</label>
                <select className="portal-input" value={studentForm.gender} onChange={e => setStudentForm(f => ({ ...f, gender: e.target.value }))}>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Assign Class *</label>
                <select required className="portal-input" value={studentForm.classId} onChange={e => setStudentForm(f => ({ ...f, classId: e.target.value }))}>
                  <option value="">-- Select Class --</option>
                  {classes.map(c => <option key={c.id} value={c.id}>{c.name} ({c.academicYear?.name || ''} • {c.programId})</option>)}
                </select>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Admission Number (Optional — auto-generated if blank)</label>
                <input className="portal-input" placeholder="e.g. STK-0001" value={studentForm.admissionNumber} onChange={e => setStudentForm(f => ({ ...f, admissionNumber: e.target.value }))} />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 700 }}>Student Portal Email (Optional — auto-creates 72h invite)</label>
                <input type="email" className="portal-input" placeholder="student@example.com" value={studentForm.studentEmail} onChange={e => setStudentForm(f => ({ ...f, studentEmail: e.target.value }))} />
              </div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setShowStudentModal(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                <button type="submit" disabled={saving} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>Enrol Student</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

