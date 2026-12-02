import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { getPublicMediaUrl } from '../../../utils/formatters';

interface GalleryRecord {
  id: string;
  title: string;
  content: string;
  coverImage: string | null;
  category: string | null;
  createdAt: string;
}

const DEFAULT_CATEGORIES = ['Campus', 'Academic', 'Sports', 'Events', 'Boarding', 'Clubs & Culture', 'Spiritual', 'General'];

export default function PublicGalleryManager() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const schoolCode = (user?.schoolCode || user?.school?.code || '').toUpperCase();

  const [items, setItems] = useState<GalleryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filterCategory, setFilterCategory] = useState('All');

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    content: '',
    category: 'Campus',
    coverImage: ''
  });

  const fetchGallery = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/website-settings/galleries');
      setItems(Array.isArray(data) ? data : []);
    } catch {
      showToast('Failed to load gallery photos', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchGallery();
  }, [fetchGallery]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Image exceeds 15MB limit. Please choose a smaller photo.', 'error');
      e.target.value = '';
      return;
    }

    setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post('/api/website-settings/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (!data?.filename) throw new Error('No filename returned');
      setForm(prev => ({
        ...prev,
        coverImage: data.filename,
        title: prev.title || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
      }));
      showToast('Photo uploaded! Fill in title/caption and click Save.', 'success');
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to upload photo', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({ title: '', content: '', category: 'Campus', coverImage: '' });
    setShowModal(true);
  };

  const openEdit = (item: GalleryRecord) => {
    setEditingId(item.id);
    setForm({
      title: item.title || '',
      content: item.content || '',
      category: item.category || 'General',
      coverImage: item.coverImage || ''
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.title.trim()) {
      showToast('Please enter a photo title', 'warning');
      return;
    }
    if (!form.coverImage) {
      showToast('Please upload a photo first', 'warning');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        content: form.content.trim() || form.title.trim(),
        category: form.category.trim() || 'General',
        coverImage: form.coverImage
      };
      if (editingId) {
        await api.put(`/api/website-settings/galleries/${editingId}`, payload);
        showToast('Gallery photo updated!', 'success');
      } else {
        await api.post('/api/website-settings/galleries', payload);
        showToast('Photo published to your public school gallery!', 'success');
      }
      setShowModal(false);
      fetchGallery();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      showToast(apiErr.response?.data?.error || 'Failed to save gallery photo', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: GalleryRecord) => {
    if (!window.confirm(`Remove "${item.title}" from your public school gallery?`)) return;
    try {
      await api.delete(`/api/website-settings/galleries/${item.id}`);
      showToast('Photo removed from gallery', 'success');
      fetchGallery();
    } catch {
      showToast('Failed to delete gallery photo', 'error');
    }
  };

  const categories = ['All', ...Array.from(new Set(items.map(i => i.category || 'General')))];
  const filtered = filterCategory === 'All' ? items : items.filter(i => (i.category || 'General') === filterCategory);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>Public School Photo Gallery</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Upload and organize photos displayed on your public school website gallery page.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {schoolCode && (
            <a
              href={`/school/${schoolCode}/gallery`}
              target="_blank"
              rel="noopener noreferrer"
              className="portal-btn-secondary"
              style={{ padding: '9px 14px', borderRadius: 10, textDecoration: 'none', fontSize: '0.84rem' }}
            >
              <i className="fas fa-external-link-alt" style={{ marginRight: 6 }}></i> Preview Public Gallery
            </a>
          )}
          <button type="button" onClick={openCreate} className="portal-btn-primary" style={{ padding: '9px 16px', borderRadius: 10 }}>
            <i className="fas fa-cloud-upload-alt" style={{ marginRight: 6 }}></i> Upload Gallery Photo
          </button>
        </div>
      </div>

      {/* Category Pills */}
      {items.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {categories.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCategory(cat)}
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                border: filterCategory === cat ? '1px solid #0f172a' : '1px solid #cbd5e1',
                background: filterCategory === cat ? '#0f172a' : '#fff',
                color: filterCategory === cat ? '#fff' : '#334155',
                fontWeight: 700,
                fontSize: '0.8rem',
                cursor: 'pointer'
              }}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Photo Grid */}
      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>Loading gallery photos...</div>
      ) : filtered.length === 0 ? (
        <div style={{ background: '#fff', border: '2px dashed #cbd5e1', borderRadius: 16, padding: 48, textAlign: 'center' }}>
          <div style={{ fontSize: '2.2rem', color: '#94a3b8', marginBottom: 10 }}>
            <i className="fas fa-images"></i>
          </div>
          <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>No Gallery Photos Yet</h3>
          <p style={{ margin: '0 0 18px', color: '#64748b', fontSize: '0.88rem' }}>
            Upload photos of your campus, sports days, prize-giving, and student life to showcase on your public website.
          </p>
          <button type="button" onClick={openCreate} className="portal-btn-primary" style={{ padding: '10px 18px', borderRadius: 10 }}>
            + Upload Your First Photo
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
          {filtered.map(item => {
            const imgUrl = item.coverImage ? getPublicMediaUrl(item.coverImage, schoolCode) : null;
            return (
              <div key={item.id} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ height: 180, background: '#f1f5f9', position: 'relative', overflow: 'hidden' }}>
                  {imgUrl ? (
                    <img src={imgUrl} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>No Image</div>
                  )}
                  <span style={{ position: 'absolute', top: 10, left: 10, background: 'rgba(15,23,42,0.78)', color: '#fff', padding: '3px 10px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 700 }}>
                    {item.category || 'General'}
                  </span>
                </div>
                <div style={{ padding: 14, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.94rem', color: '#0f172a' }}>{item.title}</div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 4 }}>{item.content}</div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #f1f5f9', paddingTop: 10 }}>
                    <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{new Date(item.createdAt).toLocaleDateString()}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" onClick={() => openEdit(item)} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem' }}>Edit</button>
                      <button type="button" onClick={() => handleDelete(item)} className="portal-btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem', color: '#dc2626' }}>Delete</button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload / Edit Modal */}
      {showModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 18, maxWidth: 520, width: '100%', overflow: 'hidden' }}>
            <div style={{ background: '#0f172a', color: '#fff', padding: '18px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>{editingId ? 'Edit Gallery Photo' : 'Upload Public Gallery Photo'}</h3>
              <button type="button" onClick={() => setShowModal(false)} style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '1.3rem', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleSave} style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 6 }}>Photo File (JPG, PNG, WebP • Max 15MB) *</label>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileUpload} disabled={uploading} />
                {uploading && <div style={{ fontSize: '0.78rem', color: '#2563eb', marginTop: 4 }}>Uploading image...</div>}
                {form.coverImage && (
                  <div style={{ marginTop: 10, borderRadius: 10, overflow: 'hidden', border: '1px solid #e2e8f0', maxHeight: 170 }}>
                    <img src={getPublicMediaUrl(form.coverImage, schoolCode) || ''} alt="Preview" style={{ width: '100%', maxHeight: 170, objectFit: 'cover', display: 'block' }} />
                  </div>
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Photo Title *</label>
                <input required className="portal-input" placeholder="e.g. Inter-House Athletics Day 2026" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Category</label>
                <select className="portal-input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                  {DEFAULT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: 4 }}>Caption / Description</label>
                <textarea rows={3} className="portal-input" placeholder="Short description shown in the lightbox..." value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" onClick={() => setShowModal(false)} className="portal-btn-secondary" style={{ padding: '8px 14px', borderRadius: 8 }}>Cancel</button>
                <button type="submit" disabled={saving || uploading} className="portal-btn-primary" style={{ padding: '8px 16px', borderRadius: 8 }}>
                  {saving ? 'Publishing...' : editingId ? 'Save Changes' : 'Publish to Gallery'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

