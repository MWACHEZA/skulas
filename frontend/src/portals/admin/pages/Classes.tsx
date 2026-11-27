import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../contexts/AuthContext';
import { useTerminology } from '../../../hooks/useTerminology';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';

export interface ClassSection {
  id: string;
  name: string;
}

export interface ClassStudent {
  id: string;
  studentId: string;
  name: string;
  gender?: string;
}

export interface ClassSubjectTeacher {
  id: string;
  subject?: {
    id: string;
    name: string;
  };
  teacher?: {
    id: string;
    user?: {
      name: string;
    };
  };
}

export interface SchoolClass {
  id: string;
  name: string;
  level: string;
  capacity?: number | string;
  teacherId?: string;
  sectionId?: string;
  section?: ClassSection | null;
  students?: ClassStudent[];
  subjectTeachers?: ClassSubjectTeacher[];
  _count?: {
    students?: number;
  };
}

export interface TeacherUser {
  id: string;
  user?: {
    name: string;
  };
}

export interface SubjectItem {
  id: string;
  name: string;
}

export default function AdminClasses() {
  const { user } = useAuth();

  const getLevelsForSchool = () => {
    const type = (user?.schoolType || '').toLowerCase();
    if (type.includes('university') || type.includes('varsity') || type.includes('tertiary') || type.includes('college')) {
      return [
        'Year 1 Semester 1', 'Year 1 Semester 2',
        'Year 2 Semester 1', 'Year 2 Semester 2',
        'Year 3 Semester 1', 'Year 3 Semester 2',
        'Year 4 Semester 1', 'Year 4 Semester 2',
        'Postgraduate Semester 1', 'Postgraduate Semester 2'
      ];
    }
    if (type.includes('nursing') || type.includes('medical')) {
      return ['First Year', 'Second Year', 'Third Year'];
    }
    if (type.includes('primary')) {
      return ['ECD A', 'ECD B', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7'];
    }
    return ['Form 1', 'Form 2', 'Form 3', 'Form 4', 'Lower Six', 'Upper Six'];
  };

  const defaultLevel = getLevelsForSchool()[0] || 'Form 1';

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [teachers, setTeachers] = useState<TeacherUser[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [sections, setSections] = useState<ClassSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [formData, setFormData] = useState({ name: '', level: defaultLevel, teacherId: '', capacity: '', sectionId: '' });
  
  const [assignData, setAssignData] = useState({ subjectId: '', teacherId: '' });
  const [assigning, setAssigning] = useState(false);

  const [isMigrateModalOpen, setIsMigrateModalOpen] = useState(false);
  const [migratingClass, setMigratingClass] = useState<SchoolClass | null>(null);
  const [migrateData, setMigrateData] = useState({ targetClassId: '', targetPart: '1' });
  const [isMigrating, setIsMigrating] = useState(false);

  const [uploading, setUploading] = useState(false);

  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [isAddingSection, setIsAddingSection] = useState(false);

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');

  const { showToast, toastConfirm } = useToast();
  const { t } = useTerminology();

  const fetchData = useCallback(async () => {
    try {
      const [clsRes, teaRes, subRes] = await Promise.all([
        api.get('/api/classes'),
        api.get('/api/teachers'),
        api.get('/api/subjects')
      ]);
      setClasses(Array.isArray(clsRes.data) ? clsRes.data : []);
      setTeachers(Array.isArray(teaRes.data.teachers) ? teaRes.data.teachers : []);
      setSubjects(Array.isArray(subRes.data) ? subRes.data : []);
    } catch (err) {
      console.error('Failed to load classes data:', err);
      showToast('Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const fetchSections = useCallback(async () => {
    try {
      const res = await api.get('/api/classes/sections');
      setSections(res.data);
    } catch (err) {
      console.error('Failed to load sections:', err);
    }
  }, []);

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionName) return;
    setIsAddingSection(true);
    try {
      await api.post('/api/classes/sections', { name: newSectionName });
      showToast('Section created!', 'success');
      setNewSectionName('');
      fetchSections();
    } catch (err) {
      console.error('Failed to create section:', err);
      showToast('Failed to create section', 'error');
    } finally {
      setIsAddingSection(false);
    }
  };

  useEffect(() => {
    fetchData();
    fetchSections();
  }, [fetchData, fetchSections]);

  const calculateGenderStats = (students: ClassStudent[]) => {
    const total = students.length;
    if (total === 0) return { boys: 0, girls: 0, na: 0 };
    
    const boys = students.filter(s => {
      const g = s.gender?.toLowerCase();
      return g === 'male' || g === 'boy' || g === 'm';
    }).length;
    const girls = students.filter(s => {
      const g = s.gender?.toLowerCase();
      return g === 'female' || g === 'girl' || g === 'f';
    }).length;
    const na = total - (boys + girls);
    
    return {
      boys: Math.round((boys / total) * 100),
      girls: Math.round((girls / total) * 100),
      na: Math.round((na / total) * 100),
      counts: { boys, girls, na }
    };
  };

  const handleOpenModal = (cls: SchoolClass | null = null) => {
    if (cls) {
      setEditingClass(cls);
      setFormData({ 
        name: cls.name, 
        level: cls.level, 
        teacherId: cls.teacherId || '', 
        capacity: cls.capacity ? String(cls.capacity) : '',
        sectionId: cls.sectionId || ''
      });
    } else {
      setEditingClass(null);
      setFormData({ name: '', level: defaultLevel, teacherId: '', capacity: '', sectionId: '' });
    }
    setAssignData({ subjectId: '', teacherId: '' });
    setIsModalOpen(true);
  };

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fData = new FormData();
    fData.append('file', file);

    setUploading(true);
    try {
      await api.post('/api/classes/bulk-upload', fData);
      showToast('Classes uploaded successfully', 'success');
      fetchData();
    } catch (err) {
      console.error('Bulk upload failed:', err);
      showToast('Bulk upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenMigrateModal = (cls: SchoolClass) => {
    setMigratingClass(cls);
    setMigrateData({ targetClassId: '', targetPart: '1' });
    setIsMigrateModalOpen(true);
  };

  const handleMigrate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!migratingClass) return showToast('No class selected for migration', 'warning');
    if (!migrateData.targetClassId) return showToast('Please select a target class', 'warning');
    
    setIsMigrating(true);
    try {
      const { data: students } = await api.get(`/api/students/by-class/${migratingClass.id}`);
      const studentIds = students.map((s: ClassStudent) => s.id);
      
      if (studentIds.length === 0) {
        setIsMigrating(false);
        return showToast('No students in this class to migrate.', 'warning');
      }

      await api.post('/api/students/migrate', {
        studentIds,
        targetClassId: migrateData.targetClassId,
        targetPart: migrateData.targetPart
      });

      showToast(`Successfully migrated ${studentIds.length} students to the new class!`, 'success');
      setIsMigrateModalOpen(false);
      fetchData();
    } catch (err: unknown) {
      console.error('Migration failed:', err);
      const apiError = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      showToast(apiError || 'Migration failed', 'error');
    } finally {
      setIsMigrating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingClass) {
        await api.put(`/api/classes/${editingClass.id}`, formData);
        showToast('Class updated!', 'success');
      } else {
        await api.post('/api/classes', formData);
        showToast('Class created!', 'success');
      }
      setIsModalOpen(false);
      fetchData();
      setFormData({ name: '', level: defaultLevel, teacherId: '', capacity: '', sectionId: '' });
    } catch (err) {
      console.error('Action failed:', err);
      showToast('Action failed', 'error');
    }
  };

  const filteredClasses = useMemo(() => {
    return (Array.isArray(classes) ? classes : []).filter(c => {
      const matchesSearch = !searchTerm.trim() || c.name.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesLevel = levelFilter === 'ALL' || c.level === levelFilter;
      const matchesSection = sectionFilter === 'ALL' || c.sectionId === sectionFilter;
      return matchesSearch && matchesLevel && matchesSection;
    });
  }, [classes, searchTerm, levelFilter, sectionFilter]);

  const classStats = useMemo(() => {
    const list = Array.isArray(classes) ? classes : [];
    const totalClasses = list.length;
    const totalStudents = list.reduce((sum, c) => sum + (c._count?.students || c.students?.length || 0), 0);
    const avgSize = totalClasses > 0 ? Math.round(totalStudents / totalClasses) : 0;
    const withTeacher = list.filter(c => c.teacherId).length;
    return { totalClasses, totalStudents, avgSize, withTeacher };
  }, [classes]);

  const schoolLevels = getLevelsForSchool();

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {/* Page Header */}
      <div className="portal-page-header" style={{ marginBottom: 20 }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <i className="fas fa-chalkboard" style={{ color: '#4f46e5' }} />
            Classes &amp; Cohorts
          </h1>
          <p>Organize your institution into structured grade levels, class streams, and assigned class tutors.</p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button 
            className="portal-btn-primary" 
            style={{ 
              height: 42, 
              padding: '0 20px', 
              borderRadius: 10, 
              display: 'flex', 
              alignItems: 'center', 
              gap: 8, 
              fontWeight: 700, 
              fontSize: '0.9rem' 
            }} 
            onClick={() => handleOpenModal()}
          >
            <i className="fas fa-plus" /> Add Class
          </button>
          <button 
            className="portal-btn-ghost" 
            style={{ 
              height: 42, 
              padding: '0 16px', 
              borderRadius: 10, 
              border: '1px solid #cbd5e1', 
              background: '#ffffff',
              display: 'flex', 
              alignItems: 'center', 
              gap: 8, 
              fontWeight: 600, 
              fontSize: '0.9rem' 
            }} 
            onClick={() => setIsSectionModalOpen(true)}
          >
            <i className="fas fa-layer-group" style={{ color: '#6366f1' }} /> Manage Sections
          </button>
          <label 
            className="portal-btn-ghost" 
            style={{ 
              height: 42, 
              padding: '0 16px', 
              borderRadius: 10, 
              border: '1px solid #cbd5e1', 
              background: '#ffffff',
              cursor: 'pointer', 
              display: 'flex', 
              alignItems: 'center', 
              gap: 8, 
              fontWeight: 600, 
              fontSize: '0.9rem' 
            }}
          >
            <i className="fas fa-file-excel" style={{ color: '#16a34a' }} /> {uploading ? 'Uploading...' : 'Bulk Upload'}
            <input type="file" accept=".xlsx, .xls" style={{ display: 'none' }} onChange={handleBulkUpload} disabled={uploading} />
          </label>
        </div>
      </div>

      {/* KPI Stats Overview */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', 
          gap: 16, 
          marginBottom: 20 
        }}
      >
        <div className="portal-card" style={{ padding: '16px 20px', borderRadius: 12, border: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Active Classes</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#1e293b', marginTop: 4 }}>{classStats.totalClasses}</div>
            </div>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4f46e5', fontSize: '1.2rem' }}>
              <i className="fas fa-chalkboard" />
            </div>
          </div>
        </div>

        <div className="portal-card" style={{ padding: '16px 20px', borderRadius: 12, border: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Enrolled Students</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0284c7', marginTop: 4 }}>{classStats.totalStudents}</div>
            </div>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#f0f9ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7', fontSize: '1.2rem' }}>
              <i className="fas fa-user-graduate" />
            </div>
          </div>
        </div>

        <div className="portal-card" style={{ padding: '16px 20px', borderRadius: 12, border: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Average Class Size</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#16a34a', marginTop: 4 }}>{classStats.avgSize}</div>
            </div>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a', fontSize: '1.2rem' }}>
              <i className="fas fa-users" />
            </div>
          </div>
        </div>

        <div className="portal-card" style={{ padding: '16px 20px', borderRadius: 12, border: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Assigned Tutors</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: classStats.withTeacher === classStats.totalClasses ? '#16a34a' : '#d97706', marginTop: 4 }}>
                {classStats.withTeacher} / {classStats.totalClasses}
              </div>
            </div>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#d97706', fontSize: '1.2rem' }}>
              <i className="fas fa-chalkboard-teacher" />
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div 
        className="portal-card" 
        style={{ 
          padding: '14px 20px', 
          borderRadius: 12, 
          border: '1px solid #e2e8f0', 
          marginBottom: 20,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', flex: '1 1 240px', minWidth: 0 }}>
          {/* Search */}
          <div style={{ position: 'relative', minWidth: 180, flex: '1 1 200px' }}>
            <i className="fas fa-search" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search classes by name..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="portal-input"
              style={{ width: '100%', paddingLeft: 34, height: 40, borderRadius: 8, fontSize: '0.88rem' }}
            />
          </div>

          {/* Level Filter */}
          <select
            value={levelFilter}
            onChange={e => setLevelFilter(e.target.value)}
            className="portal-select"
            style={{ minWidth: 160, height: 40, borderRadius: 8, fontSize: '0.88rem' }}
          >
            <option value="ALL">All Levels / Grades</option>
            {schoolLevels.map(lvl => (
              <option key={lvl} value={lvl}>{lvl}</option>
            ))}
          </select>

          {/* Section Filter */}
          {sections.length > 0 && (
            <select
              value={sectionFilter}
              onChange={e => setSectionFilter(e.target.value)}
              className="portal-select"
              style={{ minWidth: 160, height: 40, borderRadius: 8, fontSize: '0.88rem' }}
            >
              <option value="ALL">All Sessions / Sections</option>
              {sections.map(sec => (
                <option key={sec.id} value={sec.id}>{sec.name}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Grid of Class Cards */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', 
          gap: 20,
          marginBottom: 32
        }}
      >
        {loading ? (
          <div style={{ gridColumn: '1/-1' }}>
            <SkeletonLoader type="card" count={6} />
          </div>
        ) : (
          <>
            {filteredClasses.map(c => {
              const stats = calculateGenderStats(c.students || []);
              const studentCount = c._count?.students || c.students?.length || 0;
              const capNum = c.capacity ? Number(c.capacity) : 0;
              const percentFilled = capNum > 0 ? Math.min(100, Math.round((studentCount / capNum) * 100)) : null;

              return (
                <div 
                  key={c.id} 
                  className="portal-card animate-in" 
                  style={{
                    borderRadius: 14,
                    border: '1px solid #e2e8f0',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
                    background: '#ffffff'
                  }}
                >
                  <div>
                    {/* Card Top: Name, Level, Actions */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                      <div>
                        <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#1e293b', margin: '0 0 6px' }}>
                          {c.name}
                        </h3>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span 
                            style={{ 
                              background: '#eff6ff', 
                              color: '#2563eb', 
                              padding: '2px 10px', 
                              borderRadius: 12, 
                              fontSize: '0.75rem', 
                              fontWeight: 700 
                            }}
                          >
                            {c.level}
                          </span>
                          {c.section && (
                            <span 
                              style={{ 
                                background: '#f8fafc', 
                                color: '#475569', 
                                border: '1px solid #e2e8f0', 
                                padding: '2px 8px', 
                                borderRadius: 12, 
                                fontSize: '0.72rem', 
                                fontWeight: 600 
                              }}
                            >
                              <i className="fas fa-clock mr-1" /> {c.section.name}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 6 }}>
                        <button 
                          className="portal-btn-ghost" 
                          style={{ width: 32, height: 32, padding: 0, color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, border: '1px solid #d1fae5', background: '#ecfdf5' }} 
                          onClick={() => handleOpenMigrateModal(c)} 
                          title="Migrate Cohort Students"
                        >
                          <i className="fas fa-random" style={{ fontSize: '0.8rem' }} />
                        </button>
                        <button 
                          className="portal-btn-ghost" 
                          style={{ width: 32, height: 32, padding: 0, color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, border: '1px solid #e0f2fe', background: '#f0f9ff' }} 
                          onClick={() => handleOpenModal(c)} 
                          title="Edit Class Details"
                        >
                          <i className="fas fa-edit" style={{ fontSize: '0.8rem' }} />
                        </button>
                        <button 
                          className="portal-btn-ghost" 
                          style={{ width: 32, height: 32, padding: 0, color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, border: '1px solid #fee2e2', background: '#fef2f2' }} 
                          title="Delete Class" 
                          onClick={async () => {
                            if (toastConfirm && await toastConfirm(`Delete class "${c.name}"?`)) {
                              try {
                                await api.delete(`/api/classes/${c.id}`);
                                showToast('Class deleted successfully', 'success');
                                fetchData();
                              } catch (err) {
                                console.error('Failed to delete class:', err);
                                showToast('Failed to delete class', 'error');
                              }
                            }
                          }}
                        >
                          <i className="fas fa-trash" style={{ fontSize: '0.8rem' }} />
                        </button>
                      </div>
                    </div>

                    {/* Capacity & Count Bar */}
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '12px 14px', marginBottom: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                          Enrollment
                        </span>
                        <span style={{ fontSize: '0.88rem', fontWeight: 800, color: '#1e293b' }}>
                          {studentCount} <span style={{ color: '#94a3b8', fontWeight: 500 }}>/ {c.capacity || '∞'} Seats</span>
                        </span>
                      </div>
                      {percentFilled !== null && (
                        <div style={{ width: '100%', height: 6, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                          <div 
                            style={{ 
                              width: `${percentFilled}%`, 
                              height: '100%', 
                              background: percentFilled > 90 ? '#ef4444' : percentFilled > 70 ? '#f59e0b' : '#3b82f6',
                              borderRadius: 99 
                            }} 
                          />
                        </div>
                      )}
                    </div>

                    {/* Class Teacher Allocation */}
                    <div style={{ marginBottom: 14, fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <i className="fas fa-user-tie" style={{ color: c.teacherId ? '#4f46e5' : '#94a3b8' }} />
                      <span style={{ color: '#64748b' }}>Class Tutor:</span>
                      {(() => {
                        const tObj = teachers.find(t => t.id === c.teacherId);
                        return tObj?.user?.name ? (
                          <span style={{ fontWeight: 700, color: '#1e293b' }}>{tObj.user.name}</span>
                        ) : (
                          <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>Unassigned</span>
                        );
                      })()}
                    </div>

                    {/* Gender Breakdown Pills */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                      <div style={{ textAlign: 'center', background: '#f0f9ff', borderRadius: 8, padding: '6px 4px' }}>
                        <div style={{ fontSize: '0.72rem', color: '#0369a1', fontWeight: 600 }}>Boys</div>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0284c7' }}>{stats.counts?.boys || 0} ({stats.boys}%)</div>
                      </div>
                      <div style={{ textAlign: 'center', background: '#fdf2f8', borderRadius: 8, padding: '6px 4px' }}>
                        <div style={{ fontSize: '0.72rem', color: '#be185d', fontWeight: 600 }}>Girls</div>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#ec4899' }}>{stats.counts?.girls || 0} ({stats.girls}%)</div>
                      </div>
                      <div style={{ textAlign: 'center', background: '#f8fafc', borderRadius: 8, padding: '6px 4px' }}>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Other</div>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#475569' }}>{stats.counts?.na || 0}</div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Add New Class Tile */}
            <div 
              className="portal-card animate-in" 
              onClick={() => handleOpenModal()} 
              style={{ 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center', 
                justifyContent: 'center', 
                minHeight: 240,
                border: '2px dashed #cbd5e1',
                background: '#fafbfc',
                cursor: 'pointer', 
                boxShadow: 'none',
                padding: '24px',
                borderRadius: 14,
                transition: 'all 0.2s ease'
              }}
            >
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                <i className="fas fa-plus" style={{ fontSize: '1.2rem', color: '#4f46e5' }} />
              </div>
              <span style={{ fontWeight: 700, fontSize: '1rem', color: '#1e293b' }}>Add New Class</span>
              <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '4px 0 0', textAlign: 'center' }}>Configure a new academic stream</p>
            </div>
          </>
        )}
      </div>

      {isModalOpen && (
        <div className="portal-modal-overlay">
          <div
            className="portal-modal-card"
            style={{
              maxWidth: editingClass ? '980px' : '560px',
              width: '95%',
              borderRadius: '18px',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.3)',
              background: '#ffffff'
            }}
          >
            {/* Executive Modal Header */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              padding: '20px 26px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  background: 'rgba(59, 130, 246, 0.18)',
                  border: '1px solid rgba(96, 165, 250, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#60a5fa',
                  fontSize: '1.1rem'
                }}>
                  <i className={`fas ${editingClass ? 'fa-sliders-h' : 'fa-chalkboard'}`}></i>
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#ffffff', letterSpacing: '-0.01em' }}>
                    {editingClass ? `Edit Class: ${editingClass.name}` : 'Initialize New Class'}
                  </h2>
                  <span style={{ fontSize: '0.8rem', color: '#94a3b8', display: 'block', marginTop: '2px' }}>
                    {editingClass ? 'Manage cohort profile, enrolled learners, and subject faculty' : 'Configure a new academic cohort, capacity, and session'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#e2e8f0',
                  width: '34px',
                  height: '34px',
                  borderRadius: '50%',
                  fontSize: '1.15rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                &times;
              </button>
            </div>

            {/* Modal Body */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: editingClass ? '1.05fr 1.15fr' : '1fr',
              gap: '24px',
              padding: '24px 26px',
              maxHeight: '78vh',
              overflowY: 'auto',
              background: '#f8fafc'
            }}>
              {/* Left Column: Class Details Form Card */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <form
                  id="class-details-form"
                  onSubmit={handleSubmit}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '14px',
                    padding: '20px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9' }}>
                    <i className="fas fa-info-circle" style={{ color: '#2563eb', fontSize: '0.9rem' }}></i>
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Cohort Configuration
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                        Class Name *
                      </label>
                      <input
                        type="text"
                        className="portal-input"
                        value={formData.name}
                        onChange={e => setFormData({ ...formData, name: e.target.value })}
                        placeholder="e.g. Form 1A"
                        required
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                        Academic Level
                      </label>
                      <select
                        className="portal-input"
                        value={formData.level}
                        onChange={e => setFormData({ ...formData, level: e.target.value })}
                      >
                        {getLevelsForSchool().map(lvl => (
                          <option key={lvl} value={lvl}>{lvl}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                      Class Teacher (HOD)
                    </label>
                    <select
                      className="portal-input"
                      value={formData.teacherId}
                      onChange={e => setFormData({ ...formData, teacherId: e.target.value })}
                    >
                      <option value="">No Teacher Assigned</option>
                      {(Array.isArray(teachers) ? teachers : []).map(t => (
                        <option key={t.id} value={t.id}>{t.user?.name}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: editingClass ? '18px' : '4px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                        Class Capacity
                      </label>
                      <input
                        type="number"
                        className="portal-input"
                        value={formData.capacity}
                        onChange={e => setFormData({ ...formData, capacity: e.target.value })}
                        placeholder="e.g. 40"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                        School Section
                      </label>
                      <select
                        className="portal-input"
                        value={formData.sectionId}
                        onChange={e => setFormData({ ...formData, sectionId: e.target.value })}
                      >
                        <option value="">No Section</option>
                        {sections.map(s => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {editingClass && (
                    <button
                      type="submit"
                      className="portal-btn-primary"
                      style={{ width: '100%', padding: '10px 16px', borderRadius: '10px', fontWeight: 700, fontSize: '0.86rem' }}
                    >
                      <i className="fas fa-save" style={{ marginRight: '8px' }}></i>
                      Update Basic Details
                    </button>
                  )}
                </form>

                {editingClass && (
                  <div style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '14px',
                    padding: '18px 20px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <i className="fas fa-user-graduate" style={{ color: '#2563eb' }}></i>
                        Students Enrolled
                      </span>
                      <span style={{
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        border: '1px solid #bfdbfe',
                        borderRadius: '999px',
                        padding: '2px 10px',
                        fontSize: '0.75rem',
                        fontWeight: 700
                      }}>
                        {editingClass.students?.length || 0} {editingClass.capacity ? `/ ${editingClass.capacity}` : ''}
                      </span>
                    </div>
                    <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                      <PaginatedTable className="portal-table" style={{ fontSize: '0.82rem' }}>
                        <thead>
                          <tr>
                            <th>ID</th>
                            <th>Name</th>
                            <th>Sex</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(editingClass.students || []).map((s: ClassStudent) => (
                            <tr key={s.id}>
                              <td style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: '#475569' }}>{s.studentId}</td>
                              <td style={{ fontWeight: 600, color: '#0f172a' }}>{s.name}</td>
                              <td>{s.gender?.charAt(0).toUpperCase()}</td>
                            </tr>
                          ))}
                          {(editingClass.students || []).length === 0 && (
                            <tr>
                              <td colSpan={3} style={{ textAlign: 'center', padding: '20px', color: '#94a3b8' }}>No students in this class.</td>
                            </tr>
                          )}
                        </tbody>
                      </PaginatedTable>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Subject Assignments (Only for existing classes) */}
              {editingClass && (
                <div style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '14px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <i className="fas fa-chalkboard-teacher" style={{ color: '#2563eb' }}></i>
                      Subject Faculty Assignments
                    </span>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>
                      {(editingClass.subjectTeachers || []).length} assigned
                    </span>
                  </div>

                  {/* Quick Assign Card */}
                  <div style={{
                    background: '#f8fafc',
                    padding: '14px',
                    borderRadius: '12px',
                    marginBottom: '16px',
                    border: '1px solid #e2e8f0'
                  }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                      <select
                        className="portal-input"
                        style={{ fontSize: '0.82rem', padding: '8px 10px' }}
                        value={assignData.subjectId}
                        onChange={e => setAssignData({ ...assignData, subjectId: e.target.value })}
                      >
                        <option value="">Select Subject...</option>
                        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                      <select
                        className="portal-input"
                        style={{ fontSize: '0.82rem', padding: '8px 10px' }}
                        value={assignData.teacherId}
                        onChange={e => setAssignData({ ...assignData, teacherId: e.target.value })}
                      >
                        <option value="">Select Teacher...</option>
                        {teachers.map(t => <option key={t.id} value={t.id}>{t.user?.name}</option>)}
                      </select>
                    </div>
                    <button
                      type="button"
                      className="portal-btn-primary"
                      style={{ width: '100%', fontSize: '0.82rem', padding: '8px 12px', borderRadius: '8px', fontWeight: 600 }}
                      disabled={!assignData.subjectId || !assignData.teacherId || assigning}
                      onClick={async () => {
                        setAssigning(true);
                        try {
                          await api.post(`/api/classes/${editingClass.id}/subject-teachers`, assignData);
                          showToast('Faculty assigned successfully', 'success');
                          setAssignData({ subjectId: '', teacherId: '' });
                          fetchData();
                        } catch (err) {
                          console.error('Assignment failed:', err);
                          showToast('Assignment failed', 'error');
                        } finally {
                          setAssigning(false);
                        }
                      }}
                    >
                      {assigning ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-link" style={{ marginRight: '6px' }}></i>} Assign Faculty
                    </button>
                  </div>

                  {/* Assigned Faculty List */}
                  <div style={{ flex: 1, maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(editingClass.subjectTeachers || []).length > 0 ? (
                      (editingClass.subjectTeachers || []).map((st: ClassSubjectTeacher) => (
                        <div key={st.id} style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 14px',
                          background: '#f8fafc',
                          borderRadius: '10px',
                          border: '1px solid #e2e8f0'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '8px',
                              background: '#e0e7ff',
                              color: '#3730a3',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 800,
                              fontSize: '0.75rem'
                            }}>
                              {st.subject?.name?.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0f172a' }}>{st.subject?.name}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{st.teacher?.user?.name}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            style={{
                              background: '#fee2e2',
                              color: '#dc2626',
                              border: 'none',
                              width: '28px',
                              height: '28px',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.75rem'
                            }}
                            title="Remove assignment"
                            onClick={async () => {
                              if (await toastConfirm('Remove this assignment?')) {
                                try {
                                  await api.delete(`/api/classes/${editingClass.id}/subject-teachers/${st.id}`);
                                  showToast('Assignment removed', 'success');
                                  fetchData();
                                } catch {
                                  showToast('Failed to remove assignment', 'error');
                                }
                              }
                            }}
                          >
                            <i className="fas fa-unlink"></i>
                          </button>
                        </div>
                      ))
                    ) : (
                      <div style={{
                        textAlign: 'center',
                        padding: '32px 16px',
                        color: '#94a3b8',
                        fontSize: '0.82rem',
                        background: '#f8fafc',
                        borderRadius: '10px',
                        border: '1px dashed #cbd5e1'
                      }}>
                        <i className="fas fa-info-circle" style={{ display: 'block', fontSize: '1.4rem', marginBottom: '8px', color: '#cbd5e1' }}></i>
                        No subjects assigned yet
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer (when creating new class, or quick close when editing) */}
            <div style={{
              background: '#ffffff',
              borderTop: '1px solid #e2e8f0',
              padding: '14px 26px',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px'
            }}>
              <button
                type="button"
                className="portal-btn-secondary"
                style={{ borderRadius: '10px', padding: '9px 18px', fontWeight: 600 }}
                onClick={() => setIsModalOpen(false)}
              >
                {editingClass ? 'Done' : 'Cancel'}
              </button>
              {!editingClass && (
                <button
                  type="submit"
                  form="class-details-form"
                  className="portal-btn-primary"
                  style={{ borderRadius: '10px', padding: '9px 20px', fontWeight: 700 }}
                >
                  <i className="fas fa-plus-circle" style={{ marginRight: '8px' }}></i>
                  Create Class
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {isMigrateModalOpen && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: '500px' }}>
            <div className="portal-modal-header">
              <div className="header-titles">
                <h2>{t('migration')}</h2>
                <span>Move all students from {migratingClass?.name} to a new class</span>
              </div>
              <button className="portal-modal-close" onClick={() => setIsMigrateModalOpen(false)}>&times;</button>
            </div>
            <div className="portal-modal-body" style={{ padding: '32px' }}>
              <form onSubmit={handleMigrate}>
                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label className="portal-label">Target Class</label>
                  <select 
                    className="portal-input"
                    value={migrateData.targetClassId} 
                    onChange={e => setMigrateData({...migrateData, targetClassId: e.target.value})}
                    required
                  >
                    <option value="">-- Select Target Class --</option>
                    {classes.filter(c => c.id !== migratingClass?.id).map(c => (
                      <option key={c.id} value={c.id}>{c.name} ({c.level})</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ marginBottom: '24px' }}>
                  <label className="portal-label">Academic Part/Term (Optional)</label>
                  <input 
                    type="text" 
                    className="portal-input"
                    value={migrateData.targetPart} 
                    onChange={e => setMigrateData({...migrateData, targetPart: e.target.value})} 
                    placeholder="e.g. 1" 
                  />
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button type="button" className="portal-btn-ghost" style={{ flex: 1 }} onClick={() => setIsMigrateModalOpen(false)}>Cancel</button>
                  <button type="submit" className="portal-btn-primary" style={{ flex: 1, background: '#10b981' }} disabled={isMigrating}>
                    {isMigrating ? <><i className="fas fa-spinner fa-spin" style={{ marginRight: '8px' }}></i> Migrating...</> : <><i className="fas fa-random" style={{ marginRight: '8px' }}></i> {t('migration')}</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {isSectionModalOpen && (
        <div className="portal-modal-overlay">
          <div
            className="portal-modal-card"
            style={{
              maxWidth: '500px',
              width: '95%',
              borderRadius: '18px',
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.3)',
              background: '#ffffff'
            }}
          >
            {/* Header */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              padding: '20px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  background: 'rgba(16, 185, 129, 0.18)',
                  border: '1px solid rgba(52, 211, 153, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#34d399',
                  fontSize: '1rem'
                }}>
                  <i className="fas fa-clock"></i>
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700, color: '#ffffff' }}>Manage School Sections</h2>
                  <span style={{ fontSize: '0.8rem', color: '#94a3b8', display: 'block', marginTop: '2px' }}>Organize sessions such as Morning, Afternoon, or Full Day</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSectionModalOpen(false)}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#e2e8f0',
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  fontSize: '1.15rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                &times;
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '22px 24px', background: '#f8fafc' }}>
              <div style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px',
                marginBottom: '18px'
              }}>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
                  Add New Session
                </label>
                <form onSubmit={handleAddSection} style={{ display: 'flex', gap: '10px' }}>
                  <input
                    type="text"
                    className="portal-input"
                    placeholder="e.g. Morning, Afternoon, Boarding..."
                    value={newSectionName}
                    onChange={e => setNewSectionName(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="portal-btn-primary"
                    style={{ borderRadius: '10px', padding: '0 18px', fontWeight: 700, whiteSpace: 'nowrap' }}
                    disabled={isAddingSection}
                  >
                    {isAddingSection ? <i className="fas fa-spinner fa-spin"></i> : <><i className="fas fa-plus" style={{ marginRight: '6px' }}></i>Add</>}
                  </button>
                </form>
              </div>

              <div style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '16px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Configured Sections
                  </span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>
                    {sections.length} total
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
                  {sections.map(s => (
                    <div key={s.id} style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      color: '#0f172a',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }}></span>
                        <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>{s.name}</span>
                      </div>
                      <button
                        type="button"
                        style={{
                          background: '#fee2e2',
                          border: 'none',
                          color: '#dc2626',
                          width: '26px',
                          height: '26px',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          cursor: 'pointer'
                        }}
                        title={`Delete ${s.name}`}
                        onClick={async () => {
                          if (await toastConfirm(`Delete section ${s.name}?`)) {
                            try {
                              await api.delete(`/api/classes/sections/${s.id}`);
                              fetchSections();
                            } catch (err) {
                              console.error('Failed to delete section:', err);
                              showToast('Failed to delete section', 'error');
                            }
                          }
                        }}
                      >
                        <i className="fas fa-trash-alt"></i>
                      </button>
                    </div>
                  ))}
                  {sections.length === 0 && (
                    <p style={{ color: '#94a3b8', fontSize: '0.84rem', textAlign: 'center', margin: '12px 0' }}>No sections created yet.</p>
                  )}
                </div>
              </div>
            </div>

            <div style={{
              borderTop: '1px solid #e2e8f0',
              padding: '14px 24px',
              display: 'flex',
              justifyContent: 'flex-end',
              background: '#ffffff'
            }}>
              <button type="button" className="portal-btn-secondary" style={{ borderRadius: '10px', padding: '8px 18px', fontWeight: 600 }} onClick={() => setIsSectionModalOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .stat-circle {
          width: 60px;
          height: 60px;
          border: 4px solid;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 800;
          font-size: 0.9rem;
          margin: 0 auto 10px;
        }
        .stat-label { font-size: 0.7rem; color: var(--gray-400); text-transform: uppercase; font-weight: 700; }
        .stat-count { font-size: 0.8rem; font-weight: 800; }
        .add-new-card:hover { transform: translateY(-5px); border-color: var(--blue); }
      `}</style>
    </div>
  );
}
