import { useState, useEffect, useCallback } from 'react';
import { Pagination } from '../../../components/shared/Pagination';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { generateShortCode } from '../../../lib/utils';
import { useTerminology } from '../../../hooks/useTerminology';
import { useAuth } from '../../../contexts/AuthContext';
import { SearchInput, ExportButton, SkeletonLoader } from '../../../components/shared';

export interface Department {
  id: string;
  name: string;
  code: string;
  headId?: string;
  deptCode?: string;
  duration?: number | string;
  services?: string;
  facilities?: string;
  pictures?: string | string[];
  head?: { name: string };
  _count?: {
    subjects?: number;
    teachers?: number;
    users?: number;
  };
}

export interface Staff {
  id: string;
  name: string;
  role: string;
}

export interface DepartmentFormData {
  name: string;
  code: string;
  headId: string;
  deptCode: string;
  duration: string;
  services: string;
  facilities: string;
  pictures: string[];
}

export default function AdminDepartments() {
  const { user } = useAuth();
  const currentCode = user?.schoolCode || 'global';

  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');
  const [formData, setFormData] = useState<DepartmentFormData>({ 
    name: '', 
    code: '', 
    headId: '', 
    deptCode: '', 
    duration: '4',
    services: '',
    facilities: '',
    pictures: []
  });
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [uploading, setUploading] = useState(false);
  
  const { showToast } = useToast();
  const { isUniversity } = useTerminology();

  const fetchDepartments = useCallback(async () => {
    try {
      const { data } = await api.get('/api/departments');
      setDepartments(data);
    } catch {
      showToast('Failed to load departments', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const fetchStaff = useCallback(async () => {
    try {
      const { data } = await api.get('/api/users');
      const list: Staff[] = Array.isArray(data) ? data : (data?.users || []);
      const staff = list.filter((u: Staff) =>
        ['TEACHER', 'BURSAR', 'LIBRARIAN', 'ANCILLARY', 'SCHOOL_ADMIN'].includes(u.role)
      );
      setStaffList(staff);
    } catch {
      console.error('Failed to load staff');
    }
  }, []);

  useEffect(() => {
    fetchDepartments();
    fetchStaff();
  }, [fetchDepartments, fetchStaff]);

  const handleOpenModal = (dept: Department | null = null) => {
    if (dept) {
      setEditingDept(dept);
      setFormData({ 
        name: dept.name, 
        code: dept.code || '', 
        headId: dept.headId || '',
        deptCode: dept.deptCode || (dept.code ? dept.code.substring(0, 3) : '') || '',
        duration: dept.duration?.toString() || '4',
        services: dept.services || '',
        facilities: dept.facilities || '',
        pictures: Array.isArray(dept.pictures) 
          ? dept.pictures 
          : (typeof dept.pictures === 'string' && dept.pictures ? JSON.parse(dept.pictures) : [])
      });
    } else {
      setEditingDept(null);
      setFormData({ 
        name: '', 
        code: '', 
        headId: '', 
        deptCode: '', 
        duration: '4',
        services: '',
        facilities: '',
        pictures: [] as string[]
      });
    }
    setIsModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    const newPics = [...formData.pictures];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const uploadData = new FormData();
        uploadData.append('file', file);
        const res = await api.post('/api/website-settings/upload', uploadData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        newPics.push(res.data.filename);
      }
      setFormData(prev => ({ ...prev, pictures: newPics }));
      showToast('Files uploaded successfully', 'success');
    } catch (err) {
      console.error(err);
      showToast('File upload failed', 'error');
    
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePicture = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      pictures: prev.pictures.filter((_, i) => i !== idx)
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...formData,
        pictures: Array.isArray(formData.pictures) ? JSON.stringify(formData.pictures) : formData.pictures
      };
      if (editingDept) {
        await api.put(`/api/departments/${editingDept.id}`, payload);
        showToast('Department updated!', 'success');
      } else {
        await api.post('/api/departments', payload);
        showToast('Department created!', 'success');
      }
      setIsModalOpen(false);
      fetchDepartments();
    } catch {
      showToast('Action failed', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await toastConfirm('Delete this department? This may affect linked subjects and teachers.'))) return;
    try {
      await api.delete(`/api/departments/${id}`);
      showToast('Department deleted', 'success');
      fetchDepartments();
    } catch {
      showToast('Failed to delete department', 'error');
    }
  };

  const totalHeadsAssigned = departments.filter(d => Boolean(d.head?.name)).length;
  const totalLinkedSubjects = departments.reduce((s, d) => s + (d._count?.subjects || 0), 0);
  const totalStaffAssigned = departments.reduce((s, d) => s + (d._count?.teachers || 0) + (d._count?.users || 0), 0);

  const filteredDepts = departments.filter(d => {
    const term = searchQuery.toLowerCase();
    return (
      d.name.toLowerCase().includes(term) ||
      d.code.toLowerCase().includes(term) ||
      (d.deptCode || '').toLowerCase().includes(term) ||
      (d.head?.name || '').toLowerCase().includes(term)
    );
  });

  const exportColumns = [
    { header: 'Dept Code', key: 'code', width: 14 },
    { header: 'Admin Prefix', key: 'deptCode', width: 16 },
    { header: 'Department Name', key: 'name', width: 28 },
    ...(isUniversity ? [{ header: 'Duration (Yrs)', key: 'duration', width: 14 }] : []),
    { header: 'Department Head', key: 'headName', width: 24 },
    { header: 'Subjects', key: 'subjectsCount', width: 12 },
    { header: 'Teachers', key: 'teachersCount', width: 12 },
    { header: 'Staff', key: 'staffCount', width: 12 },
  ];

  const exportData = filteredDepts.map(d => ({
    code: d.code,
    deptCode: d.deptCode || (d.code ? d.code.substring(0, 3) : '') || '---',
    name: d.name,
    ...(isUniversity ? { duration: `${d.duration || '---'} Years` } : {}),
    headName: d.head?.name || 'Unassigned',
    subjectsCount: d._count?.subjects || 0,
    teachersCount: d._count?.teachers || 0,
    staffCount: d._count?.users || 0,
  }));

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredDepts.slice(indexOfFirstItem, indexOfLastItem);

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1440, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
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
            gap: 6,
            marginBottom: 8
          }}>
            <i className="fas fa-sitemap" /> Institutional Org Structure
          </span>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
            Department Management
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
            Organize academic &amp; operational departments, assign Heads of Department (HODs), and track linked subjects and staff.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleOpenModal()}
          style={{
            background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
            color: '#fff',
            border: 'none',
            borderRadius: 10,
            padding: '11px 22px',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
          }}
        >
          <i className="fas fa-plus-circle" /> Add Department
        </button>
      </div>

      {/* 4 Summary KPI Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dbeafe', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-building" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Departments</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>{departments.length}</div>
            <div style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 600 }}>Active school units</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-user-tie" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Assigned HODs</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#15803d', lineHeight: 1.2 }}>{totalHeadsAssigned}</div>
            <div style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 600 }}>Department heads</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#f3e8ff', color: '#7e22ce', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-book" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Linked Subjects</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#6b21a8', lineHeight: 1.2 }}>{totalLinkedSubjects}</div>
            <div style={{ fontSize: '0.74rem', color: '#7e22ce', fontWeight: 600 }}>Curriculum mappings</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-users" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Assigned Personnel</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#b45309', lineHeight: 1.2 }}>{totalStaffAssigned}</div>
            <div style={{ fontSize: '0.74rem', color: '#d97706', fontWeight: 600 }}>Teachers &amp; staff</div>
          </div>
        </div>
      </div>

      {/* Search & Export Toolbar */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        padding: '16px 20px',
        marginBottom: 20,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16,
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div style={{ flex: '1 1 min(100%, 260px)', maxWidth: 450 }}>
          <SearchInput
            value={searchQuery}
            onChange={(val) => { setSearchQuery(val); setCurrentPage(1); }}
            placeholder="Search departments by name, code, or head..."
          />
        </div>
        <ExportButton
          data={exportData}
          columns={exportColumns}
          filename="departments-register"
          title="Academic & Operational Departments Register"
          subtitle={`Generated on ${new Date().toLocaleDateString()}`}
        />
      </div>

      {/* Departments Table Card */}
      <div style={{
        background: '#fff',
        borderRadius: 14,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 2px 8px rgba(0,0,0,0.02)'
      }}>
        <div style={{ padding: '16px 22px', borderBottom: '1px solid #f1f5f9', background: '#fafafa', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="fas fa-building" style={{ color: '#2563eb' }} /> All Departments
          </h2>
          <span style={{ background: '#f1f5f9', color: '#475569', padding: '4px 10px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 700 }}>
            {filteredDepts.length} Departments
          </span>
        </div>

        <div style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 24 }}><SkeletonLoader type="table" rows={6} columns={isUniversity ? 10 : 9} /></div>
          ) : (
            <table style={{ width: '100%', minWidth: 820, borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Dept Code</th>
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Prefix</th>
                  {isUniversity && <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Duration</th>}
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Department Name</th>
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Department Head</th>
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Subjects</th>
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Teachers</th>
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Staff</th>
                  <th style={{ padding: '13px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {currentItems.length > 0 ? currentItems.map(d => {
                  let pics: string[] = [];
                  try {
                    if (Array.isArray(d.pictures)) pics = d.pictures;
                    else if (typeof d.pictures === 'string' && d.pictures) pics = JSON.parse(d.pictures);
                  } catch {
                    // Ignore invalid pictures JSON
                  }
                  const firstPic = pics[0];

                  return (
                    <tr key={d.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '13px 16px' }}>
                        <span style={{ fontFamily: 'monospace', fontSize: '0.78rem', fontWeight: 700, background: '#f8fafc', color: '#475569', border: '1px solid #e2e8f0', padding: '3px 8px', borderRadius: 6 }}>
                          {d.code}
                        </span>
                      </td>
                      <td style={{ padding: '13px 16px', fontWeight: 800, color: '#1d4ed8', fontSize: '0.85rem' }}>
                        {d.deptCode || (d.code ? d.code.substring(0, 3) : '') || '---'}
                      </td>
                      {isUniversity && (
                        <td style={{ padding: '13px 16px', fontSize: '0.84rem', color: '#475569', fontWeight: 600 }}>
                          {d.duration} Years
                        </td>
                      )}
                      <td style={{ padding: '13px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {firstPic ? (
                            <img
                              src={`${api.defaults.baseURL}/api/storage/media/${currentCode}/${firstPic}`}
                              alt={d.name}
                              style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover', border: '1px solid #e2e8f0' }}
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = `${api.defaults.baseURL}/api/storage/media/global/${firstPic}`;
                              }}
                            />
                          ) : (
                            <div style={{ width: 34, height: 34, borderRadius: 8, background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '0.82rem' }}>
                              {d.name.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>{d.name}</span>
                        </div>
                      </td>
                      <td style={{ padding: '13px 16px' }}>
                        {d.head ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#dcfce7', color: '#15803d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 800 }}>
                              {d.head.name.charAt(0).toUpperCase()}
                            </div>
                            <span style={{ fontWeight: 600, color: '#1e293b', fontSize: '0.86rem' }}>{d.head.name}</span>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.8rem', fontStyle: 'italic' }}>Unassigned</span>
                        )}
                      </td>
                      <td style={{ padding: '13px 16px', textAlign: 'center' }}>
                        <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '3px 10px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 800 }}>
                          {d._count?.subjects || 0}
                        </span>
                      </td>
                      <td style={{ padding: '13px 16px', textAlign: 'center' }}>
                        <span style={{ background: '#dcfce7', color: '#15803d', padding: '3px 10px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 800 }}>
                          {d._count?.teachers || 0}
                        </span>
                      </td>
                      <td style={{ padding: '13px 16px', textAlign: 'center' }}>
                        <span style={{ background: '#fef3c7', color: '#b45309', padding: '3px 10px', borderRadius: 999, fontSize: '0.76rem', fontWeight: 800 }}>
                          {d._count?.users || 0}
                        </span>
                      </td>
                      <td style={{ padding: '13px 16px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenModal(d)}
                            style={{ background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: 6, width: 32, height: 32, cursor: 'pointer' }}
                            title="Edit Department"
                          >
                            <i className="fas fa-edit" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(d.id)}
                            style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 6, width: 32, height: 32, cursor: 'pointer' }}
                            title="Delete Department"
                          >
                            <i className="fas fa-trash-alt" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan={isUniversity ? 9 : 8} style={{ textAlign: 'center', padding: 44, color: '#64748b' }}>
                      No departments found matching your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {filteredDepts.length > 0 && !loading && (
          <div style={{ padding: '14px 20px', borderTop: '1px solid #f1f5f9' }}>
            <Pagination
              currentPage={currentPage}
              totalItems={filteredDepts.length}
              pageSize={itemsPerPage}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1); }}
              itemLabel="departments"
            />
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="portal-modal-overlay">
          <div
            className="portal-modal"
            style={{
              maxWidth: 660,
              width: '95%',
              borderRadius: 18,
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.3)',
              background: '#ffffff'
            }}
          >
            {/* Header */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '20px 24px',
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              color: '#fff'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'rgba(59, 130, 246, 0.18)',
                  border: '1px solid rgba(96, 165, 250, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#60a5fa',
                  fontSize: '1.05rem'
                }}>
                  <i className="fas fa-sitemap" />
                </div>
                <div>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#ffffff' }}>
                    {editingDept ? 'Edit Department' : 'Create Department'}
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                    Organize academic units, assign HOD, and map facilities
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#e2e8f0',
                  width: 34,
                  height: 34,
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

            <form onSubmit={handleSubmit}>
              <div style={{
                padding: '22px 24px',
                background: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                maxHeight: '72vh',
                overflowY: 'auto'
              }}>
                {/* Card 1: Core Identity & Leadership */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <i className="fas fa-building" style={{ color: '#2563eb', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Core Identity & Leadership
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Department Name *
                      </label>
                      <input
                        className="portal-input"
                        value={formData.name}
                        required
                        placeholder="e.g. Sciences & Mathematics"
                        onChange={e => {
                          const name = e.target.value;
                          const generateAdminCode = (str: string) => {
                            if (!str) return '';
                            const words = str.trim().split(/\s+/);
                            if (words.length === 1) return str.substring(0, 3).toUpperCase();
                            return words.map(w => w[0]).join('').substring(0, 3).toUpperCase();
                          };
                          setFormData({
                            ...formData,
                            name,
                            code: generateShortCode(name),
                            deptCode: generateAdminCode(name)
                          });
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Head of Department (HOD)
                      </label>
                      <select
                        className="portal-input"
                        value={formData.headId}
                        onChange={e => setFormData({ ...formData, headId: e.target.value })}
                      >
                        <option value="">No HOD Assigned</option>
                        {staffList.map(s => (
                          <option key={s.id} value={s.id}>{s.name} ({s.role.replace('_', ' ')})</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Department Admin Code
                      </label>
                      <input
                        className="portal-input"
                        style={{ textTransform: 'uppercase', fontFamily: 'monospace', fontWeight: 700 }}
                        value={formData.deptCode}
                        onChange={e => setFormData({ ...formData, deptCode: e.target.value.toUpperCase() })}
                        placeholder="e.g. ADM, FIN, SCI"
                      />
                    </div>

                    {isUniversity ? (
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                          Program Duration (Years)
                        </label>
                        <select
                          className="portal-input"
                          value={formData.duration}
                          onChange={e => setFormData({ ...formData, duration: e.target.value })}
                        >
                          {[3, 4, 5, 6, 7].map(num => (
                            <option key={num} value={num}>{num} Years</option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                          System Short Code
                        </label>
                        <input
                          className="portal-input"
                          style={{ background: '#f8fafc', color: '#64748b', cursor: 'not-allowed', fontFamily: 'monospace', fontWeight: 700 }}
                          value={formData.code}
                          readOnly
                          placeholder="Generated from name"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Card 2: Services & Facilities */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <i className="fas fa-flask" style={{ color: '#10b981', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Services &amp; Facilities
                    </span>
                  </div>

                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                      Services Offered (Comma-separated)
                    </label>
                    <textarea
                      className="portal-input"
                      style={{ resize: 'vertical' }}
                      value={formData.services}
                      placeholder="e.g. Academic counseling, Extra tuition, Lab practicals, STEM clubs"
                      onChange={e => setFormData({ ...formData, services: e.target.value })}
                      rows={2}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                      Department Facilities (Comma-separated)
                    </label>
                    <textarea
                      className="portal-input"
                      style={{ resize: 'vertical' }}
                      value={formData.facilities}
                      placeholder="e.g. Physics Laboratory, Biology Greenhouse, Computer Center"
                      onChange={e => setFormData({ ...formData, facilities: e.target.value })}
                      rows={2}
                    />
                  </div>
                </div>

                {/* Card 3: Gallery & Pictures */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <i className="fas fa-images" style={{ color: '#8b5cf6', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Department Gallery &amp; Pictures
                    </span>
                  </div>

                  {formData.pictures.length > 0 && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                      {formData.pictures.map((pic: string, idx: number) => (
                        <div key={idx} style={{ position: 'relative', width: 68, height: 68, border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                          <img
                            src={`${api.defaults.baseURL}/api/storage/media/${currentCode}/${pic}`}
                            alt="preview"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = `${api.defaults.baseURL}/api/storage/media/global/${pic}`;
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleRemovePicture(idx)}
                            style={{ position: 'absolute', top: 0, right: 0, background: 'rgba(220, 38, 38, 0.9)', color: 'white', border: 'none', width: 20, height: 20, fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '0 0 0 6px' }}
                            title="Remove picture"
                          >
                            &times;
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 10, padding: '12px 14px' }}>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={handleFileUpload}
                      disabled={uploading}
                      style={{ fontSize: '0.82rem', display: 'block', width: '100%' }}
                    />
                  </div>
                  {uploading && (
                    <div style={{ fontSize: '0.8rem', color: '#0284c7', marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <i className="fas fa-spinner fa-spin"></i> Uploading images to media storage...
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div style={{
                padding: '14px 24px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
                background: '#ffffff'
              }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="portal-btn-secondary"
                  style={{ borderRadius: 10, padding: '9px 18px', fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="portal-btn-primary"
                  style={{ borderRadius: 10, padding: '9px 20px', fontWeight: 700 }}
                >
                  <i className="fas fa-save" style={{ marginRight: 8 }}></i>
                  {editingDept ? 'Update Department' : 'Save Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
