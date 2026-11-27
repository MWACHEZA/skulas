import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Pagination } from '../../../components/shared/Pagination';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import api from '../../../lib/api';
import { SkeletonLoader, SearchInput } from '../../../components/shared';
import '../../../styles/portal.css';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

interface ShiftAssignment {
  id: string;
  userId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  location?: string;
  task?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    dept?: {
      id: string;
      name: string;
    };
  };
}

interface EmployeeRegistryItem {
  id: string;
  name: string;
  employeeProfile?: {
    jobTitle?: string;
  } | null;
}

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function AncillarySchedules() {
  const { user } = useAuth();
  const { showToast, toastConfirm } = useToast();

  const [shifts, setShifts] = useState<ShiftAssignment[]>([]);
  const [employees, setEmployees] = useState<EmployeeRegistryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isManager, setIsManager] = useState(false);

  // Filters & Pagination
  const [dayFilter, setDayFilter] = useState<number | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Modal state
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    userId: '',
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '16:00',
    location: '',
    task: ''
  });

  const primaryColor = user?.schoolBranding?.primaryColor || '#2563eb';

  const fetchSchedules = useCallback(async () => {
    setLoading(true);
    try {
      try {
        const staffRes = await api.get('/api/schedules/staff');
        setShifts(Array.isArray(staffRes.data) ? staffRes.data : []);
        setIsManager(true);
        const empRes = await api.get('/api/payroll/employees');
        setEmployees(Array.isArray(empRes.data) ? empRes.data : []);
      } catch (err) {
        const error = err as { response?: { status?: number } };
        if (error.response?.status === 403) {
          const myRes = await api.get('/api/schedules/my');
          setShifts(Array.isArray(myRes.data) ? myRes.data : []);
          setIsManager(false);
        } else {
          showToast('Failed to load schedules', 'error');
        }
      }
    } catch {
      showToast('Error syncing schedules', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  const filteredShifts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return shifts.filter(s => {
      const matchesDay = dayFilter === 'ALL' || s.dayOfWeek === dayFilter;
      const matchesSearch =
        !q ||
        (s.user?.name || '').toLowerCase().includes(q) ||
        (s.user?.dept?.name || '').toLowerCase().includes(q) ||
        (s.location || '').toLowerCase().includes(q) ||
        (s.task || '').toLowerCase().includes(q);
      return matchesDay && matchesSearch;
    });
  }, [shifts, dayFilter, searchQuery]);

  const paginatedShifts = useMemo(() => {
    return filteredShifts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [filteredShifts, currentPage, itemsPerPage]);

  const stats = useMemo(() => {
    const todayIdx = new Date().getDay();
    const todayCount = shifts.filter(s => s.dayOfWeek === todayIdx).length;
    const uniqueStaff = new Set(shifts.map(s => s.userId)).size;
    return { total: shifts.length, todayCount, uniqueStaff };
  }, [shifts]);

  const handleAssignShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.userId || !formData.startTime || !formData.endTime || !formData.task) {
      showToast('Please fill all required fields', 'warning');
      return;
    }

    try {
      if (editingId) {
        await api.put(`/api/schedules/${editingId}`, formData);
        showToast('Shift updated successfully', 'success');
      } else {
        await api.post('/api/schedules', formData);
        showToast('Shift assigned successfully', 'success');
      }
      setShowAssignModal(false);
      setEditingId(null);
      setFormData({
        userId: '',
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '16:00',
        location: '',
        task: ''
      });
      fetchSchedules();
    } catch (err) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to save shift', 'error');
    }
  };

  const handleEditClick = (shift: ShiftAssignment) => {
    setEditingId(shift.id);
    setFormData({
      userId: shift.userId,
      dayOfWeek: shift.dayOfWeek,
      startTime: shift.startTime,
      endTime: shift.endTime,
      location: shift.location || '',
      task: shift.task || ''
    });
    setShowAssignModal(true);
  };

  const handleDeleteShift = async (id: string) => {
    if (!(await toastConfirm('Delete this shift assignment?'))) return;
    try {
      await api.delete(`/api/schedules/${id}`);
      showToast('Shift assignment removed', 'success');
      fetchSchedules();
    } catch (err) {
      const error = err as { response?: { data?: { error?: string } } };
      showToast(error.response?.data?.error || 'Failed to remove shift', 'error');
    }
  };

  const handleExportPDF = async () => {
    const element = document.getElementById('schedules-print-area');
    if (!element) return;

    const originalStyle = element.getAttribute('style') || '';
    element.style.padding = '24px';
    element.style.background = 'white';

    try {
      showToast('Generating PDF, please wait...', 'info');
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        ignoreElements: (el) => el.classList && el.classList.contains('no-print')
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Work_Schedules_${new Date().toISOString().split('T')[0]}.pdf`);
      showToast('PDF downloaded successfully', 'success');
    } catch {
      showToast('Failed to generate PDF', 'error');
    } finally {
      element.setAttribute('style', originalStyle);
    }
  };

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1440, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      <div id="schedules-print-area" className="printable-area">
        {/* Executive Dark Header Banner */}
        <div style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          borderRadius: 16,
          padding: '26px 30px',
          color: '#fff',
          marginBottom: 24,
          boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 20
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{
                background: 'rgba(59, 130, 246, 0.2)',
                color: '#93c5fd',
                border: '1px solid rgba(147, 197, 253, 0.35)',
                fontSize: '0.72rem',
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                padding: '3px 10px',
                borderRadius: 20,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6
              }}>
                <i className="fas fa-calendar-week" /> Operations &amp; Duty Roster
              </span>
              <span style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 600 }}>
                {isManager ? 'HOD / Manager View' : 'Personal Shift View'}
              </span>
            </div>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
              Work Schedules &amp; Shift Roster
            </h1>
            <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
              {isManager
                ? 'Assign and coordinate duty rosters, campus locations, and tasks for department personnel.'
                : 'View your assigned shifts, duty rotations, campus stations, and upcoming tasks.'}
            </p>
          </div>

          <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={handleExportPDF}
              style={{
                background: 'rgba(255,255,255,0.1)',
                color: '#f8fafc',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 10,
                padding: '9px 16px',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7
              }}
            >
              <i className="fas fa-file-pdf" /> Export PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                background: 'rgba(255,255,255,0.1)',
                color: '#f8fafc',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 10,
                padding: '9px 16px',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7
              }}
            >
              <i className="fas fa-print" /> Print
            </button>
            {isManager && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setFormData({ userId: '', dayOfWeek: 1, startTime: '08:00', endTime: '16:00', location: '', task: '' });
                  setShowAssignModal(true);
                }}
                style={{
                  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '10px 20px',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
                }}
              >
                <i className="fas fa-plus-circle" /> Assign Shift
              </button>
            )}
          </div>
        </div>

        {/* 3 Summary KPI Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 16,
          marginBottom: 24
        }}>
          <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
            <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dbeafe', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
              <i className="fas fa-calendar-alt" />
            </div>
            <div>
              <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Scheduled Shifts</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>{stats.total}</div>
              <div style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 600 }}>Weekly roster assignments</div>
            </div>
          </div>

          <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
            <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
              <i className="fas fa-clock" />
            </div>
            <div>
              <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Today&apos;s Active Shifts</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#15803d', lineHeight: 1.2 }}>{stats.todayCount}</div>
              <div style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 600 }}>{DAYS_OF_WEEK[new Date().getDay()]}</div>
            </div>
          </div>

          <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
            <div style={{ width: 46, height: 46, borderRadius: 12, background: '#f3e8ff', color: '#7e22ce', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
              <i className="fas fa-users" />
            </div>
            <div>
              <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Personnel Rostered</div>
              <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#6b21a8', lineHeight: 1.2 }}>{stats.uniqueStaff}</div>
              <div style={{ fontSize: '0.74rem', color: '#7e22ce', fontWeight: 600 }}>Active staff assigned</div>
            </div>
          </div>
        </div>

        {/* Day Filter Pills & Search Toolbar */}
        <div className="no-print" style={{
          background: '#fff',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          padding: '16px 20px',
          marginBottom: 20,
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
        }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingBottom: 14, borderBottom: '1px solid #f1f5f9' }}>
            <button
              type="button"
              onClick={() => { setDayFilter('ALL'); setCurrentPage(1); }}
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                border: 'none',
                background: dayFilter === 'ALL' ? '#1e293b' : '#f1f5f9',
                color: dayFilter === 'ALL' ? '#fff' : '#475569',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer'
              }}
            >
              All Days
            </button>
            {[1, 2, 3, 4, 5, 6, 0].map(dayIdx => (
              <button
                type="button"
                key={dayIdx}
                onClick={() => { setDayFilter(dayIdx); setCurrentPage(1); }}
                style={{
                  padding: '7px 14px',
                  borderRadius: 8,
                  border: 'none',
                  background: dayFilter === dayIdx ? '#1e293b' : '#f1f5f9',
                  color: dayFilter === dayIdx ? '#fff' : '#475569',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer'
                }}
              >
                {DAYS_OF_WEEK[dayIdx]}
              </button>
            ))}
          </div>

          <div style={{ paddingTop: 14, maxWidth: 420 }}>
            <SearchInput
              value={searchQuery}
              onChange={(val) => { setSearchQuery(val); setCurrentPage(1); }}
              placeholder="Search by employee, department, location, or task..."
            />
          </div>
        </div>

        {/* Roster Table Card */}
        <div style={{
          background: '#fff',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
        }}>
          {loading ? (
            <div style={{ padding: 24 }}>
              <SkeletonLoader type="table" rows={6} columns={isManager ? 7 : 4} />
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                    {isManager && <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Employee</th>}
                    {isManager && <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Department</th>}
                    <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Day</th>
                    <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Working Hours</th>
                    <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Station / Location</th>
                    <th style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Primary Task</th>
                    {isManager && <th className="no-print" style={{ padding: '13px 18px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {paginatedShifts.length === 0 ? (
                    <tr>
                      <td colSpan={isManager ? 7 : 4} style={{ textAlign: 'center', padding: '52px 20px' }}>
                        <div style={{
                          width: 56,
                          height: 56,
                          borderRadius: '50%',
                          background: '#f1f5f9',
                          color: '#94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.5rem',
                          margin: '0 auto 14px'
                        }}>
                          <i className="fas fa-calendar-times" />
                        </div>
                        <div style={{ fontWeight: 800, color: '#334155', fontSize: '1rem' }}>
                          No Work Schedules Assigned Yet
                        </div>
                        <div style={{ color: '#64748b', fontSize: '0.84rem', marginTop: 4 }}>
                          {isManager
                            ? 'Click "Assign Shift" above to create duty roster entries for your department.'
                            : 'You have no shifts assigned for this schedule cycle.'}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedShifts.map(shift => (
                      <tr key={shift.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        {isManager && (
                          <td style={{ padding: '14px 18px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <div style={{
                                width: 34,
                                height: 34,
                                borderRadius: '50%',
                                background: '#e0e7ff',
                                color: '#3730a3',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 800,
                                fontSize: '0.82rem',
                                flexShrink: 0
                              }}>
                                {(shift.user?.name || 'S').charAt(0).toUpperCase()}
                              </div>
                              <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>
                                {shift.user?.name || 'Staff Member'}
                              </span>
                            </div>
                          </td>
                        )}
                        {isManager && (
                          <td style={{ padding: '14px 18px' }}>
                            <span style={{
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              padding: '3px 9px',
                              borderRadius: 6,
                              fontSize: '0.75rem',
                              fontWeight: 700
                            }}>
                              {shift.user?.dept?.name || 'General'}
                            </span>
                          </td>
                        )}
                        <td style={{ padding: '14px 18px', fontWeight: 700, color: '#1e293b', fontSize: '0.88rem' }}>
                          {DAYS_OF_WEEK[shift.dayOfWeek]}
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <span style={{
                            fontFamily: 'monospace',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            background: '#f8fafc',
                            color: primaryColor,
                            border: '1px solid #e2e8f0',
                            padding: '3px 9px',
                            borderRadius: 6
                          }}>
                            {shift.startTime} - {shift.endTime}
                          </span>
                        </td>
                        <td style={{ padding: '14px 18px', color: '#475569', fontSize: '0.86rem', fontWeight: 600 }}>
                          <i className="fas fa-map-marker-alt" style={{ color: '#94a3b8', marginRight: 6 }} />
                          {shift.location || 'Main Campus'}
                        </td>
                        <td style={{ padding: '14px 18px', color: '#334155', fontSize: '0.86rem' }}>
                          {shift.task}
                        </td>
                        {isManager && (
                          <td className="no-print" style={{ padding: '14px 18px', textAlign: 'right' }}>
                            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                onClick={() => handleEditClick(shift)}
                                style={{
                                  background: '#eff6ff',
                                  color: '#2563eb',
                                  border: '1px solid #bfdbfe',
                                  borderRadius: 6,
                                  width: 32,
                                  height: 32,
                                  cursor: 'pointer'
                                }}
                                title="Edit shift assignment"
                              >
                                <i className="fas fa-edit" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteShift(shift.id)}
                                style={{
                                  background: '#fef2f2',
                                  color: '#dc2626',
                                  border: '1px solid #fecaca',
                                  borderRadius: 6,
                                  width: 32,
                                  height: 32,
                                  cursor: 'pointer'
                                }}
                                title="Delete shift assignment"
                              >
                                <i className="fas fa-trash-alt" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {filteredShifts.length > 0 && (
                <div className="no-print" style={{ padding: '14px 20px', borderTop: '1px solid #f1f5f9' }}>
                  <Pagination
                    currentPage={currentPage}
                    totalItems={filteredShifts.length}
                    pageSize={itemsPerPage}
                    onPageChange={setCurrentPage}
                    onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1); }}
                    itemLabel="shifts"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Assign / Edit Shift Modal */}
      {showAssignModal && (
        <div className="no-print" style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 520, borderRadius: 16, background: '#fff', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)' }}>
            <div style={{ padding: '18px 24px', background: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#f8fafc' }}>
                {editingId ? 'Edit Work Schedule' : 'Assign Work Schedule'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                style={{ background: 'none', border: 'none', fontSize: '1.3rem', cursor: 'pointer', color: '#94a3b8' }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleAssignShift} style={{ padding: 24 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Staff Member *</label>
                  <select
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                    required
                    value={formData.userId}
                    onChange={e => setFormData({ ...formData, userId: e.target.value })}
                  >
                    <option value="">Select Employee...</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>{emp.name} ({emp.employeeProfile?.jobTitle || 'Staff'})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Day of Week *</label>
                  <select
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
                    value={formData.dayOfWeek}
                    onChange={e => setFormData({ ...formData, dayOfWeek: parseInt(e.target.value, 10) })}
                  >
                    <option value={1}>Monday</option>
                    <option value={2}>Tuesday</option>
                    <option value={3}>Wednesday</option>
                    <option value={4}>Thursday</option>
                    <option value={5}>Friday</option>
                    <option value={6}>Saturday</option>
                    <option value={0}>Sunday</option>
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Start Time *</label>
                    <input
                      type="time"
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                      required
                      value={formData.startTime}
                      onChange={e => setFormData({ ...formData, startTime: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>End Time *</label>
                    <input
                      type="time"
                      style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                      required
                      value={formData.endTime}
                      onChange={e => setFormData({ ...formData, endTime: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Location / Station</label>
                  <input
                    type="text"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                    placeholder="e.g. Gate 1, Hostel B, Dining Hall"
                    value={formData.location}
                    onChange={e => setFormData({ ...formData, location: e.target.value })}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: 6 }}>Primary Task *</label>
                  <input
                    type="text"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                    required
                    placeholder="e.g. Monitoring gate access & visitor logs"
                    value={formData.task}
                    onChange={e => setFormData({ ...formData, task: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 24 }}>
                <button
                  type="button"
                  onClick={() => setShowAssignModal(false)}
                  style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '10px 22px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                >
                  {editingId ? 'Save Changes' : 'Assign Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
