import { useEffect, useState } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';

interface Book {
  id: string;
  title: string;
  author: string;
  isbn?: string;
  available: number;
  copies: number;
  _count: { loans: number };
  teacher?: { user: { name: string } };
  loans?: {
    id: string;
    student: {
      name: string;
      studentId: string;
      class: { name: string };
    } | null;
    borrowedAt: string;
    dueDate: string;
  }[];
}

const modalOverlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.55)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
  backdropFilter: 'blur(2px)',
};

const modalCard: React.CSSProperties = {
  background: '#fff',
  borderRadius: 16,
  boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
  width: '100%',
  maxWidth: 540,
  margin: 20,
  overflow: 'hidden',
};

const modalHeader: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '18px 24px',
  background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
  color: '#fff',
};

const modalBody: React.CSSProperties = {
  padding: '24px',
  maxHeight: '70vh',
  overflowY: 'auto',
};

const modalFooter: React.CSSProperties = {
  display: 'flex',
  gap: 12,
  justifyContent: 'flex-end',
  padding: '16px 24px',
  borderTop: '1px solid #e2e8f0',
  background: '#f8fafc',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px solid #e2e8f0',
  fontFamily: 'inherit',
  fontSize: '0.9rem',
  outline: 'none',
  transition: 'border-color 0.2s',
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.8rem',
  fontWeight: 700,
  color: '#4a5568',
  marginBottom: '6px',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

const formGroup: React.CSSProperties = { marginBottom: 16 };

export default function TeacherTextbooks() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [classes, setClasses] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [issueData, setIssueData] = useState({ bookId: '', classId: '', dueDate: '' });

  const [newBook, setNewBook] = useState({
    title: '',
    author: '',
    isbn: '',
    totalCopies: '1',
    subjectId: '',
    classId: '',
    description: '',
  });

  const { showToast } = useToast();

  useEffect(() => {
    fetchBooks();
    fetchClasses();
    fetchSubjects();
  }, []);

  const fetchBooks = async () => {
    try {
      setLoading(true);
      const { data } = await api.get('/api/teachers/textbooks');
      setBooks(data);
    } catch {
      showToast('Failed to load textbook inventory', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchClasses = async () => {
    try {
      const res = await api.get('/api/teachers/my-classes').catch(() => null);
      let list = Array.isArray(res?.data) ? res.data : [];
      if (list.length === 0) {
        const adminRes = await api.get('/api/classes').catch(() => null);
        list = Array.isArray(adminRes?.data) ? adminRes.data : [];
      }
      setClasses(list);
    } catch {
      console.error('Failed to fetch classes');
    }
  };

  const fetchSubjects = async () => {
    try {
      const { data } = await api.get('/api/subjects');
      setSubjects(Array.isArray(data) ? data : []);
    } catch {
      console.error('Failed to fetch subjects');
    }
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueData.bookId || !issueData.classId || !issueData.dueDate) {
      showToast('Please fill all fields before issuing', 'error');
      return;
    }
    try {
      setSubmitting(true);
      await api.post('/api/teachers/textbooks/issue', issueData);
      showToast('Books issued to class successfully', 'success');
      setShowIssueModal(false);
      setIssueData({ bookId: '', classId: '', dueDate: '' });
      fetchBooks();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to issue books', 'error');
    
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBook.title || !newBook.author) {
      showToast('Title and Author are required', 'error');
      return;
    }
    try {
      setSubmitting(true);
      await api.post('/api/teachers/textbooks', newBook);
      showToast('Textbook added successfully', 'success');
      setShowAddModal(false);
      setNewBook({ title: '', author: '', isbn: '', totalCopies: '1', subjectId: '', classId: '', description: '' });
      fetchBooks();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to add textbook', 'error');
    
    } finally {
      setSubmitting(false);
    }
  };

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
            <i className="fas fa-book-open" /> Curriculum Resource Inventory
          </span>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
            Textbook Management
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
            Register curriculum books, monitor available copies, and manage class &amp; student textbook distributions.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            style={{
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: '11px 20px',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
            }}
          >
            <i className="fas fa-plus-circle" /> Add Textbook
          </button>
          <button
            type="button"
            onClick={() => setShowIssueModal(true)}
            style={{
              background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: '11px 20px',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 4px 14px rgba(5, 150, 105, 0.35)'
            }}
          >
            <i className="fas fa-hand-holding" /> Issue to Class
          </button>
        </div>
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
            <i className="fas fa-book" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Registered Titles</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>{books.length}</div>
            <div style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 600 }}>Curriculum books</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#f3e8ff', color: '#7e22ce', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-layer-group" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Total Copies</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#6b21a8', lineHeight: 1.2 }}>
              {books.reduce((s, b) => s + (b.copies || 0), 0)}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#7e22ce', fontWeight: 600 }}>School inventory</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#fef3c7', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-hand-holding-heart" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Currently Issued</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#b45309', lineHeight: 1.2 }}>
              {books.reduce((s, b) => s + (b._count?.loans || 0), 0)}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#d97706', fontWeight: 600 }}>Assigned to learners</div>
          </div>
        </div>

        <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: 14, boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.25rem' }}>
            <i className="fas fa-check-circle" />
          </div>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>Available Copies</div>
            <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#15803d', lineHeight: 1.2 }}>
              {books.reduce((s, b) => s + (b.available || 0), 0)}
            </div>
            <div style={{ fontSize: '0.74rem', color: '#16a34a', fontWeight: 600 }}>Ready for distribution</div>
          </div>
        </div>
      </div>

      <div className="portal-card">
        <div className="portal-card-header">
          <h2><i className="fas fa-book-bookmark" style={{ marginRight: 8, color: 'var(--school-primary, #3182ce)' }}></i>Curriculum Book Inventory</h2>
          <span style={{ fontSize: '0.82rem', color: '#718096' }}>{books.length} Books Registered</span>
        </div>
        <div className="portal-card-body" style={{ padding: 0 }}>
          {loading ? (
            <div style={{ padding: '16px' }}>
              <SkeletonLoader type="table" rows={6} columns={6} />
            </div>
          ) : books.length === 0 ? (
            <div style={{ padding: 60, textAlign: 'center', color: '#718096' }}>
              <i className="fas fa-book-open fa-3x" style={{ color: '#cbd5e0', marginBottom: 16 }}></i>
              <p style={{ fontWeight: 600 }}>No textbooks registered yet.</p>
              <p style={{ fontSize: '0.85rem' }}>Click <strong>Add Textbook</strong> to register your first curriculum book.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <PaginatedTable className="portal-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Author</th>
                    <th>ISBN</th>
                    <th>Total</th>
                    <th>Issued</th>
                    <th>Available</th>
                    <th>Added By</th>
                    <th>Stock Status</th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {books.map((b) => (
                    <tr key={b.id}>
                      <td style={{ fontWeight: 600 }}>{b.title}</td>
                      <td style={{ color: '#4a5568' }}>{b.author}</td>
                      <td style={{ fontSize: '0.82rem', color: '#718096' }}>{b.isbn || '—'}</td>
                      <td>{b.copies}</td>
                      <td style={{ fontWeight: 600, color: b._count.loans > 0 ? 'var(--portal-primary)' : '#cbd5e0' }}>{b._count.loans}</td>
                      <td style={{ fontWeight: 700 }}>{b.available}</td>
                      <td style={{ fontSize: '0.82rem', color: '#4a5568' }}>{b.teacher?.user?.name || 'Admin'}</td>
                      <td>
                        <span className={`portal-badge ${b.available === 0 ? 'danger' : b.available < 5 ? 'warning' : 'success'}`}>
                          {b.available === 0 ? 'Out of Stock' : b.available < 5 ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          onClick={() => setSelectedBook(b)}
                          className="btn-icon btn-view"
                          title="View active assignments"
                        >
                          <i className="fas fa-eye"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PaginatedTable>
            </div>
          )}
        </div>
      </div>

      {/* ── ADD TEXTBOOK MODAL ───────────────────────────────────────────── */}
      {showAddModal && (
        <div style={modalOverlay} onClick={() => setShowAddModal(false)}>
          <div
            style={{
              ...modalCard,
              maxWidth: 580,
              width: '95%',
              borderRadius: 18,
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.3)',
              background: '#ffffff'
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              padding: '20px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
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
                  <i className="fas fa-book-medical"></i>
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#ffffff' }}>
                    Add Curriculum Textbook
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>Register new curriculum stock linked to your inventory</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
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

            <form onSubmit={handleAddBook}>
              <div style={{ padding: '22px 24px', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Card 1: Book Identification */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <i className="fas fa-book" style={{ color: '#2563eb', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Book Identification
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Title *
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="e.g. Pure Mathematics"
                        className="portal-input"
                        value={newBook.title}
                        onChange={e => setNewBook({ ...newBook, title: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Author *
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="e.g. John Smith"
                        className="portal-input"
                        value={newBook.author}
                        onChange={e => setNewBook({ ...newBook, author: e.target.value })}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        ISBN
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 978-3-16-148410-0"
                        className="portal-input"
                        value={newBook.isbn}
                        onChange={e => setNewBook({ ...newBook, isbn: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Total Copies *
                      </label>
                      <input
                        required
                        type="number"
                        min="1"
                        className="portal-input"
                        value={newBook.totalCopies}
                        onChange={e => setNewBook({ ...newBook, totalCopies: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                {/* Card 2: Curriculum Mapping & Notes */}
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                    <i className="fas fa-layer-group" style={{ color: '#10b981', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Curriculum Mapping &amp; Notes
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        For Class (Optional)
                      </label>
                      <select
                        className="portal-input"
                        value={newBook.classId}
                        onChange={e => setNewBook({ ...newBook, classId: e.target.value })}
                      >
                        <option value="">All classes</option>
                        {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Subject (Optional)
                      </label>
                      <select
                        className="portal-input"
                        value={newBook.subjectId}
                        onChange={e => setNewBook({ ...newBook, subjectId: e.target.value })}
                      >
                        <option value="">Select subject</option>
                        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                      Description
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Optional notes about this textbook..."
                      className="portal-input"
                      style={{ resize: 'vertical' }}
                      value={newBook.description}
                      onChange={e => setNewBook({ ...newBook, description: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 24px', background: '#ffffff', borderTop: '1px solid #e2e8f0' }}>
                <button type="button" className="portal-btn-secondary" style={{ borderRadius: 10, padding: '9px 18px', fontWeight: 600 }} onClick={() => setShowAddModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="portal-btn-primary" disabled={submitting} style={{ borderRadius: 10, padding: '9px 20px', fontWeight: 700 }}>
                  {submitting ? <><i className="fas fa-spinner fa-spin" style={{ marginRight: 6 }}></i>Adding...</> : <><i className="fas fa-plus" style={{ marginRight: 6 }}></i>Add Textbook</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── ISSUE TO CLASS MODAL ─────────────────────────────────────────── */}
      {showIssueModal && (
        <div style={modalOverlay} onClick={() => setShowIssueModal(false)}>
          <div
            style={{
              ...modalCard,
              maxWidth: 500,
              width: '95%',
              borderRadius: 18,
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.3)',
              background: '#ffffff'
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              padding: '20px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'rgba(16, 185, 129, 0.18)',
                  border: '1px solid rgba(52, 211, 153, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#34d399',
                  fontSize: '1.05rem'
                }}>
                  <i className="fas fa-hand-holding-open"></i>
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#ffffff' }}>
                    Issue Textbooks to Class
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>Distribute one copy per enrolled student</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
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

            <form onSubmit={handleIssue}>
              <div style={{ padding: '22px 24px', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                      Select Book *
                    </label>
                    <select
                      required
                      className="portal-input"
                      value={issueData.bookId}
                      onChange={e => setIssueData({ ...issueData, bookId: e.target.value })}
                    >
                      <option value="">Choose a textbook...</option>
                      {books.filter(b => b.available > 0).map(b => (
                        <option key={b.id} value={b.id}>{b.title} — {b.available} copies left</option>
                      ))}
                    </select>
                    {books.filter(b => b.available > 0).length === 0 && (
                      <p style={{ fontSize: '0.78rem', color: '#dc2626', marginTop: 6, marginBottom: 0 }}>
                        No books with available copies. Add more copies first.
                      </p>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Target Class *
                      </label>
                      <select
                        required
                        className="portal-input"
                        value={issueData.classId}
                        onChange={e => setIssueData({ ...issueData, classId: e.target.value })}
                      >
                        <option value="">Select a class...</option>
                        {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                        Return Due Date *
                      </label>
                      <input
                        required
                        type="date"
                        className="portal-input"
                        min={new Date().toISOString().split('T')[0]}
                        value={issueData.dueDate}
                        onChange={e => setIssueData({ ...issueData, dueDate: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 12, padding: '12px 16px', fontSize: '0.82rem', color: '#065f46', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <i className="fas fa-info-circle" style={{ marginTop: 2, color: '#10b981' }}></i>
                  <span>Each student in the selected class will receive one copy of this textbook. Make sure you have enough copies available.</span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 24px', background: '#ffffff', borderTop: '1px solid #e2e8f0' }}>
                <button type="button" className="portal-btn-secondary" style={{ borderRadius: 10, padding: '9px 18px', fontWeight: 600 }} onClick={() => setShowIssueModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="portal-btn-primary" disabled={submitting} style={{ borderRadius: 10, padding: '9px 20px', fontWeight: 700, background: '#10b981', borderColor: '#10b981' }}>
                  {submitting ? <><i className="fas fa-spinner fa-spin" style={{ marginRight: 6 }}></i>Issuing...</> : <><i className="fas fa-paper-plane" style={{ marginRight: 6 }}></i>Confirm Issue</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── VIEW ASSIGNMENTS MODAL ───────────────────────────────────────── */}
      {selectedBook && (
        <div style={modalOverlay} onClick={() => setSelectedBook(null)}>
          <div style={{ ...modalCard, maxWidth: 680 }} onClick={e => e.stopPropagation()}>
            <div style={modalHeader}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.05rem' }}>
                  <i className="fas fa-clipboard-list" style={{ marginRight: 8, color: 'var(--portal-primary)' }}></i>
                  Active Assignments — <em>{selectedBook.title}</em>
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#718096' }}>
                  {selectedBook._count.loans} {selectedBook._count.loans === 1 ? 'copy' : 'copies'} currently issued
                </p>
              </div>
              <button onClick={() => setSelectedBook(null)} style={{ background: 'none', border: 'none', fontSize: '1.4rem', cursor: 'pointer', color: '#a0aec0', lineHeight: 1 }}>&times;</button>
            </div>
            <div style={{ ...modalBody, padding: 0, maxHeight: '420px' }}>
              {!selectedBook.loans || selectedBook.loans.length === 0 ? (
                <div style={{ padding: 48, textAlign: 'center', color: '#718096' }}>
                  <i className="fas fa-inbox fa-3x" style={{ color: '#cbd5e0', marginBottom: 14 }}></i>
                  <p>No active assignments for this book.</p>
                </div>
              ) : (
                <PaginatedTable className="portal-table" style={{ minWidth: 540 }}>
                  <thead>
                    <tr>
                      <th>Student Name</th>
                      <th>Student ID</th>
                      <th>Class</th>
                      <th>Issued On</th>
                      <th>Due Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedBook.loans.map((loan) => {
                      const overdue = new Date(loan.dueDate) < new Date();
                      return (
                        <tr key={loan.id}>
                          <td style={{ fontWeight: 600 }}>{loan.student?.name || '—'}</td>
                          <td style={{ color: '#718096', fontSize: '0.85rem' }}>{loan.student?.studentId || '—'}</td>
                          <td>{loan.student?.class?.name || '—'}</td>
                          <td style={{ fontSize: '0.85rem' }}>{new Date(loan.borrowedAt).toLocaleDateString()}</td>
                          <td>
                            <span className={`portal-badge ${overdue ? 'danger' : 'success'}`}>
                              {new Date(loan.dueDate).toLocaleDateString()}
                              {overdue && <> &nbsp;<i className="fas fa-exclamation-triangle"></i></>}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </PaginatedTable>
              )}
            </div>
            <div style={modalFooter}>
              <button className="portal-btn-primary" onClick={() => setSelectedBook(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
