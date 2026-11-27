import React, { useState, useEffect, useCallback } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import { useSearchParams } from 'react-router-dom';
import api, { BASE_URL } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import SkeletonLoader from '../../../components/shared/SkeletonLoader';
import '../../../styles/portal.css';

type DiningTab = 'menu' | 'reports';

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

interface DiningMealSlot {
  id: string;
  label: string;
  time?: string;
  color: string;
  icon: string;
}

interface DiningConfig {
  activeDays: string[];
  meals: DiningMealSlot[];
}

const MEAL_STYLE_PRESETS = [
  { label: 'Morning / Sun', color: '#d97706', icon: 'fa-sun' },
  { label: 'Tea / Snack', color: '#0284c7', icon: 'fa-mug-hot' },
  { label: 'Midday / Lunch', color: '#059669', icon: 'fa-cloud-sun' },
  { label: 'Evening / Dinner', color: '#4f46e5', icon: 'fa-moon' },
  { label: 'Supper / Late', color: '#7c3aed', icon: 'fa-utensils' }
];

const DEFAULT_DINING_CONFIG: DiningConfig = {
  activeDays: [...ALL_DAYS],
  meals: [
    { id: 'breakfast', label: 'Breakfast', time: '07:00', color: '#d97706', icon: 'fa-sun' },
    { id: 'lunch', label: 'Lunch', time: '12:45', color: '#059669', icon: 'fa-cloud-sun' },
    { id: 'dinner', label: 'Dinner', time: '18:00', color: '#4f46e5', icon: 'fa-moon' }
  ]
};

interface DoctorNote {
  id: string;
  doctorOrClinic?: string;
  fileUrl?: string;
}

interface DiningReport {
  id?: string;
  date?: string;
  createdAt?: string;
  mealType?: string;
  headcount?: number;
  specialDietNotes?: string;
  supervisor?: { name?: string };
}

interface DietaryRecord {
  id?: string;
  studentId?: string;
  studentName?: string;
  admissionNumber?: string;
  studentCode?: string;
  className?: string;
  allergies?: string[];
  dietaryNotes?: string;
  doctorNotes?: DoctorNote[];
}

export default function AdminDining() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: DiningTab = (searchParams.get('tab') as DiningTab) || 'menu';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reports, setReports] = useState<DiningReport[]>([]);
  const [dietaryRecords, setDietaryRecords] = useState<DietaryRecord[]>([]);

  // Dining Schedule Config
  const [diningConfig, setDiningConfig] = useState<DiningConfig>(DEFAULT_DINING_CONFIG);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [draftConfig, setDraftConfig] = useState<DiningConfig>(DEFAULT_DINING_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);

  const resolveMediaUrl = (url?: string | null) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  // Menu State
  const [weekStarting, setWeekStarting] = useState(new Date().toISOString().split('T')[0]);
  const [isPublished, setIsPublished] = useState(true);
  const [weeklyMenu, setWeeklyMenu] = useState<Record<string, Record<string, string>>>({
    Monday: { breakfast: 'Oatmeal & Fruits', lunch: 'Beef Stew & Sadza with Greens', dinner: 'Roast Chicken & Rice' },
    Tuesday: { breakfast: 'Scrambled Eggs & Toast', lunch: 'Chicken Stew & Rice with Salad', dinner: 'Spaghetti Bolognaise' },
    Wednesday: { breakfast: 'Pancakes & Syrup', lunch: 'Fish & Chips with Tartar', dinner: 'Beef Curry & Sadza' },
    Thursday: { breakfast: 'Cornflakes & Milk', lunch: 'Pork Chops & Mashed Potatoes', dinner: 'Vegetable Stew & Rice' },
    Friday: { breakfast: 'French Toast', lunch: 'Sadza & Mixed Braai Meats', dinner: 'Burger & Potato Wedges' },
    Saturday: { breakfast: 'Boiled Eggs & Toast', lunch: 'Jollof Rice & Grilled Chicken', dinner: 'Pasta Alfredo' },
    Sunday: { breakfast: 'Full English Breakfast', lunch: 'Sunday Roast Beef & Gravy', dinner: 'Soup & Fresh Rolls' }
  });

  const fetchDiningData = useCallback(async () => {
    setLoading(true);
    try {
      if (activeTab === 'menu') {
        const [res, cfgRes] = await Promise.all([
          api.get('/api/dining-hall/menu'),
          api.get('/api/dining-hall/config').catch(() => ({ data: null }))
        ]);
        if (res.data) {
          if (res.data.weekStarting) setWeekStarting(res.data.weekStarting.split('T')[0]);
          if (res.data.menuData) setWeeklyMenu(res.data.menuData);
          if (res.data.published !== undefined) setIsPublished(res.data.published);
        }
        if (cfgRes.data && Array.isArray(cfgRes.data.activeDays) && Array.isArray(cfgRes.data.meals)) {
          setDiningConfig(cfgRes.data);
        }
      } else {
        const [reportsRes, dietaryRes] = await Promise.all([
          api.get('/api/dining-hall/reports').catch(() => ({ data: [] })),
          api.get('/api/dining-hall/dietary-records').catch(() => ({ data: [] }))
        ]);
        setReports(Array.isArray(reportsRes.data) ? reportsRes.data : []);
        setDietaryRecords(Array.isArray(dietaryRes.data) ? dietaryRes.data : []);
      }
    } catch (err) {
      console.error('Failed to load dining data', err);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchDiningData();
  }, [fetchDiningData]);

  const handleTabChange = (tab: DiningTab) => {
    setSearchParams({ tab });
  };

  const handleMealChange = (day: string, mealId: string, value: string) => {
    setWeeklyMenu(prev => ({
      ...prev,
      [day]: {
        ...(prev[day] || {}),
        [mealId]: value
      }
    }));
  };

  const openConfigModal = () => {
    setDraftConfig(JSON.parse(JSON.stringify(diningConfig)) as DiningConfig);
    setShowConfigModal(true);
  };

  const handleToggleDay = (day: string) => {
    setDraftConfig(prev => {
      const exists = prev.activeDays.includes(day);
      if (exists && prev.activeDays.length <= 1) {
        showToast('At least one active day is required', 'warning');
        return prev;
      }
      const next = exists
        ? prev.activeDays.filter(d => d !== day)
        : ALL_DAYS.filter(d => prev.activeDays.includes(d) || d === day);
      return { ...prev, activeDays: next };
    });
  };

  const handleApplyMealPreset = (count: 2 | 3 | 4, mode?: 'am_lunch' | 'lunch_dinner') => {
    if (count === 2 && mode === 'am_lunch') {
      setDraftConfig(prev => ({
        ...prev,
        meals: [
          { id: 'breakfast', label: 'Breakfast', time: '07:00', color: '#d97706', icon: 'fa-sun' },
          { id: 'lunch', label: 'Lunch', time: '12:45', color: '#059669', icon: 'fa-cloud-sun' }
        ]
      }));
    } else if (count === 2) {
      setDraftConfig(prev => ({
        ...prev,
        meals: [
          { id: 'lunch', label: 'Lunch', time: '12:45', color: '#059669', icon: 'fa-cloud-sun' },
          { id: 'dinner', label: 'Dinner', time: '18:00', color: '#4f46e5', icon: 'fa-moon' }
        ]
      }));
    } else if (count === 3) {
      setDraftConfig(prev => ({
        ...prev,
        meals: [...DEFAULT_DINING_CONFIG.meals]
      }));
    } else {
      setDraftConfig(prev => ({
        ...prev,
        meals: [
          { id: 'breakfast', label: 'Breakfast', time: '07:00', color: '#d97706', icon: 'fa-sun' },
          { id: 'mid_morning_tea', label: 'Mid-Morning Tea', time: '10:00', color: '#0284c7', icon: 'fa-mug-hot' },
          { id: 'lunch', label: 'Lunch', time: '12:45', color: '#059669', icon: 'fa-cloud-sun' },
          { id: 'dinner', label: 'Dinner / Supper', time: '18:00', color: '#4f46e5', icon: 'fa-moon' }
        ]
      }));
    }
  };

  const handleSaveConfig = async () => {
    if (draftConfig.meals.length === 0) {
      showToast('Please keep at least one meal slot', 'warning');
      return;
    }
    setSavingConfig(true);
    try {
      await api.put('/api/dining-hall/config', draftConfig);
      setDiningConfig(draftConfig);
      setShowConfigModal(false);
      showToast('Dining days & meal slots updated!', 'success');
    } catch {
      showToast('Failed to save dining configuration', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveMenu = async () => {
    setSaving(true);
    try {
      await api.post('/api/dining-hall/menu', {
        weekStarting,
        menuData: weeklyMenu,
        published: isPublished
      });
      showToast('Weekly dining menu saved & updated', 'success');
    } catch {
      showToast('Failed to save menu', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="portal-container" style={{ padding: '16px 0', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div className="portal-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.6rem', fontWeight: 700, color: '#1e293b' }}>
            <i className="fas fa-utensils" style={{ color: '#ea580c' }}></i>
            Dining Hall & Meal Service
          </h1>
          <p style={{ color: '#64748b', fontSize: '0.95rem', marginTop: '4px' }}>
            Weekly institutional meal menu planning, dietary requirements, and dining attendance reports.
          </p>
        </div>
        {activeTab === 'menu' && (
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={openConfigModal}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', background: '#ffffff', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              <i className="fas fa-sliders-h" style={{ color: '#ea580c' }}></i>
              Configure Days &amp; Meals
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={handleSaveMenu}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', background: '#ea580c', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
            >
              <i className="fas fa-save"></i>
              {saving ? 'Publishing...' : 'Save & Publish Menu'}
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div
        className="portal-tabs" style={{ display: 'flex', flexWrap: 'nowrap', overflowX: 'auto', WebkitOverflowScrolling: 'touch', gap: '4px 8px', borderBottom: '2px solid #e2e8f0', marginBottom: '20px', background: '#fff', padding: '8px 12px 0 12px', borderRadius: '8px 8px 0 0' }}
      >
        <button
          type="button"
          onClick={() => handleTabChange('menu')}
          style={{
            padding: '10px 14px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'menu' ? 700 : 500,
            color: activeTab === 'menu' ? '#ea580c' : '#64748b',
            borderBottom: activeTab === 'menu' ? '3px solid #ea580c' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-calendar-alt"></i>
          Weekly Menu Planning
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('reports')}
          style={{
            padding: '10px 14px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontWeight: activeTab === 'reports' ? 700 : 500,
            color: activeTab === 'reports' ? '#ea580c' : '#64748b',
            borderBottom: activeTab === 'reports' ? '3px solid #ea580c' : '3px solid transparent',
            marginBottom: '-2px',
            fontSize: '0.88rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap', flexShrink: 0 }}><i className="fas fa-chart-pie"></i>
          Dietary Records & Meal Attendance
        </button>
      </div>

      {/* Tab Panels */}
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <SkeletonLoader type="stats" count={3} />
          <SkeletonLoader type="card" count={4} />
        </div>
      ) : activeTab === 'menu' ? (
        <div>
          {/* Week & Publish status bar */}
          <div style={{ background: '#fff', padding: '16px 20px', borderRadius: '8px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#475569' }}>Week Commencing:</label>
              <input
                type="date"
                value={weekStarting}
                onChange={e => setWeekStarting(e.target.value)}
                style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
              />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', fontWeight: 600, color: '#475569', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isPublished}
                onChange={e => setIsPublished(e.target.checked)}
              />
              Publish to Student & Parent Portals
            </label>
          </div>

          {/* Days Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: '16px' }}>
            {diningConfig.activeDays.map(day => (
              <div key={day} style={{ background: '#fff', borderRadius: '10px', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', border: '1px solid #e2e8f0' }}>
                <h3 style={{ margin: '0 0 14px 0', fontSize: '1.05rem', fontWeight: 700, color: '#1e293b', borderBottom: '1px solid #f1f5f9', paddingBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>{day}</span>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', background: '#f8fafc', padding: '2px 8px', borderRadius: 999, border: '1px solid #e2e8f0' }}>
                    {diningConfig.meals.length} {diningConfig.meals.length === 1 ? 'meal' : 'meals'}
                  </span>
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {diningConfig.meals.map(meal => (
                    <div key={meal.id}>
                      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', fontWeight: 700, color: meal.color || '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>
                        <span>
                          <i className={`fas ${meal.icon || 'fa-utensils'}`} style={{ marginRight: 6 }}></i>
                          {meal.label}
                        </span>
                        {meal.time && (
                          <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>{meal.time}</span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={weeklyMenu[day]?.[meal.id] || weeklyMenu[day.toLowerCase()]?.[meal.id] || ''}
                        onChange={e => handleMealChange(day, meal.id, e.target.value)}
                        placeholder={`Enter ${meal.label.toLowerCase()} menu...`}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Student Medical Allergies & Doctor's Notes Table */}
          <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="fas fa-allergies" style={{ color: '#e11d48' }}></i>
                  Student Allergies &amp; Affirming Doctor&apos;s Notes (From Medical Forms)
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  Verified student allergies and uploaded doctor&apos;s notes so kitchen staff can prepare allergen-free meals.
                </p>
              </div>
              <span style={{ background: '#fff1f2', color: '#be123c', border: '1px solid #fecdd3', padding: '4px 12px', borderRadius: 999, fontSize: '0.78rem', fontWeight: 700 }}>
                {dietaryRecords.length} Students with Allergy Alerts
              </span>
            </div>

            {dietaryRecords.length === 0 ? (
              <div style={{ padding: 36, textAlign: 'center', color: '#64748b' }}>
                <i className="fas fa-check-circle fa-2x" style={{ color: '#10b981', marginBottom: 10 }}></i>
                <p style={{ fontWeight: 600, margin: 0 }}>No student medical allergy restrictions currently on file</p>
              </div>
            ) : (
              <PaginatedTable className="portal-table" style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.82rem' }}>Student</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.82rem' }}>Class</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.82rem' }}>Medical Form Allergies</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.82rem' }}>Kitchen Dietary Instructions</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.82rem' }}>Affirming Doctor&apos;s Note</th>
                  </tr>
                </thead>
                <tbody>
                  {dietaryRecords.map((rec) => (
                    <tr key={rec.studentId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: '#0f172a' }}>
                        {rec.studentName}
                        <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 500 }}>{rec.admissionNumber}</div>
                      </td>
                      <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.85rem' }}>
                        {rec.className}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {Array.isArray(rec.allergies) && rec.allergies.length > 0 ? (
                            rec.allergies.map((a: string, i: number) => (
                              <span key={i} style={{ background: '#fff1f2', color: '#be123c', border: '1px solid #fda4af', padding: '2px 8px', borderRadius: 999, fontSize: '0.75rem', fontWeight: 700 }}>
                                {a}
                              </span>
                            ))
                          ) : (
                            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Dietary note only</span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px 16px', color: '#334155', fontSize: '0.84rem' }}>
                        {rec.dietaryNotes || 'Exclude listed allergens from meals'}
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: '0.82rem' }}>
                        {Array.isArray(rec.doctorNotes) && rec.doctorNotes.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {rec.doctorNotes.map((dn: DoctorNote) => (
                              <div key={dn.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ color: '#475569', fontWeight: 600 }}>{dn.doctorOrClinic}</span>
                                {dn.fileUrl && (
                                  <a
                                    href={resolveMediaUrl(dn.fileUrl)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ color: '#2563eb', fontWeight: 700, textDecoration: 'underline' }}
                                  >
                                    <i className="fas fa-file-medical" style={{ marginRight: 4 }}></i>
                                    View Note
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>No file attached</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PaginatedTable>
            )}
          </div>

          {/* Reports Table */}
          <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
            <div style={{ padding: '14px 20px', borderBottom: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                Daily Meal Service Attendance Reports
              </h3>
            </div>
            {reports.length === 0 ? (
              <div style={{ padding: 48, textAlign: 'center', color: '#64748b' }}>
                <i className="fas fa-utensils fa-3x" style={{ color: '#cbd5e1', marginBottom: 12 }}></i>
                <p style={{ fontWeight: 600 }}>No dietary reports recorded</p>
                <p style={{ fontSize: '0.85rem', marginTop: 4 }}>Daily meal service records will appear here.</p>
              </div>
            ) : (
              <PaginatedTable className="portal-table" style={{ width: '100%', minWidth: 600, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Meal Date</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Service</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Students Served</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Special Diets / Allergies</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: '#475569', fontSize: '0.85rem' }}>Supervisor</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r, idx) => (
                    <tr key={r.id || idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                        {new Date(r.date || r.createdAt || Date.now()).toLocaleDateString()}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#475569', fontSize: '0.9rem' }}>
                        {r.mealType || 'Lunch Service'}
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#059669' }}>
                        {r.headcount || 240} meals
                      </td>
                      <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.85rem' }}>
                        {r.specialDietNotes || 'Standard balanced menu served'}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.85rem' }}>
                        {r.supervisor?.name || 'Kitchen Staff'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PaginatedTable>
            )}
          </div>
        </div>
      )}

      {/* Configure Dining Days & Meals Modal */}
      {showConfigModal && (
        <div className="portal-modal-overlay">
          <div
            className="portal-modal"
            style={{
              maxWidth: 720,
              width: '95%',
              borderRadius: 18,
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.3)',
              background: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '90vh'
            }}
          >
            {/* Header */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              padding: '20px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexShrink: 0
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'rgba(234, 88, 12, 0.2)',
                  border: '1px solid rgba(251, 146, 60, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fb923c',
                  fontSize: '1.05rem'
                }}>
                  <i className="fas fa-utensils"></i>
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#ffffff' }}>
                    Configure Dining Days &amp; Meals
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                    Customize active feeding days and how many meals are served daily (2, 3, 4+)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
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

            {/* Body */}
            <div style={{ padding: '20px 24px', background: '#f8fafc', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Card 1: Active Feeding Days */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fas fa-calendar-week" style={{ color: '#ea580c', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Active Feeding Days
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setDraftConfig(prev => ({ ...prev, activeDays: ALL_DAYS.slice(0, 5) }))}
                      style={{ fontSize: '0.72rem', fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                    >
                      Mon – Fri
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftConfig(prev => ({ ...prev, activeDays: ALL_DAYS.slice(0, 6) }))}
                      style={{ fontSize: '0.72rem', fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                    >
                      Mon – Sat
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftConfig(prev => ({ ...prev, activeDays: [...ALL_DAYS] }))}
                      style={{ fontSize: '0.72rem', fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                    >
                      All 7 Days
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {ALL_DAYS.map(day => {
                    const active = draftConfig.activeDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => handleToggleDay(day)}
                        style={{
                          padding: '8px 13px',
                          borderRadius: 10,
                          border: active ? '1px solid #ea580c' : '1px solid #e2e8f0',
                          background: active ? '#fff7ed' : '#f8fafc',
                          color: active ? '#c2410c' : '#64748b',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6
                        }}
                      >
                        <i className={`fas ${active ? 'fa-check-circle' : 'fa-circle'}`} style={{ fontSize: '0.75rem' }}></i>
                        {day.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Card 2: Daily Meal Servings */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fas fa-concierge-bell" style={{ color: '#059669', fontSize: '0.85rem' }}></i>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Daily Meal Servings ({draftConfig.meals.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = draftConfig.meals.length + 1;
                      const preset = MEAL_STYLE_PRESETS[(idx - 1) % MEAL_STYLE_PRESETS.length];
                      setDraftConfig(prev => ({
                        ...prev,
                        meals: [
                          ...prev.meals,
                          {
                            id: `meal_${Date.now()}`,
                            label: `Meal ${idx}`,
                            time: '',
                            color: preset.color,
                            icon: preset.icon
                          }
                        ]
                      }));
                    }}
                    className="portal-btn-primary"
                    style={{ padding: '6px 12px', fontSize: '0.78rem', borderRadius: 8, fontWeight: 700 }}
                  >
                    + Add Meal
                  </button>
                </div>

                {/* Quick Meal Count Presets */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                  <button
                    type="button"
                    onClick={() => handleApplyMealPreset(2, 'am_lunch')}
                    style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 10px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                  >
                    2 Meals (Breakfast &amp; Lunch)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyMealPreset(2, 'lunch_dinner')}
                    style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 10px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                  >
                    2 Meals (Lunch &amp; Dinner)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyMealPreset(3)}
                    style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 10px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                  >
                    3 Meals (Standard)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyMealPreset(4)}
                    style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 10px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#334155', cursor: 'pointer' }}
                  >
                    4 Meals (+ Mid-Morning Tea)
                  </button>
                </div>

                {/* Meal Rows */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                  {draftConfig.meals.map((meal, idx) => (
                    <div key={meal.id} style={{
                      display: 'grid',
                      gridTemplateColumns: '1.5fr 0.9fr 1.1fr auto',
                      gap: 8,
                      alignItems: 'center',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      padding: '8px 10px'
                    }}>
                      <input
                        type="text"
                        className="portal-input"
                        placeholder="Meal name (e.g. Tea, Supper)"
                        style={{ padding: '6px 8px', fontSize: '0.84rem', fontWeight: 600 }}
                        value={meal.label}
                        onChange={e => setDraftConfig(prev => ({
                          ...prev,
                          meals: prev.meals.map((m, i) => (i === idx ? { ...m, label: e.target.value } : m))
                        }))}
                      />
                      <input
                        type="time"
                        className="portal-input"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        value={meal.time || ''}
                        onChange={e => setDraftConfig(prev => ({
                          ...prev,
                          meals: prev.meals.map((m, i) => (i === idx ? { ...m, time: e.target.value } : m))
                        }))}
                      />
                      <select
                        className="portal-input"
                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                        value={meal.icon}
                        onChange={e => {
                          const preset = MEAL_STYLE_PRESETS.find(p => p.icon === e.target.value) || MEAL_STYLE_PRESETS[0];
                          setDraftConfig(prev => ({
                            ...prev,
                            meals: prev.meals.map((m, i) => (i === idx ? { ...m, icon: preset.icon, color: preset.color } : m))
                          }));
                        }}
                      >
                        {MEAL_STYLE_PRESETS.map(p => (
                          <option key={p.icon} value={p.icon}>{p.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={draftConfig.meals.length <= 1}
                        onClick={() => setDraftConfig(prev => ({
                          ...prev,
                          meals: prev.meals.filter((_, i) => i !== idx)
                        }))}
                        style={{
                          background: '#fee2e2',
                          color: '#dc2626',
                          border: 'none',
                          borderRadius: 7,
                          width: 30,
                          height: 30,
                          cursor: draftConfig.meals.length <= 1 ? 'not-allowed' : 'pointer',
                          opacity: draftConfig.meals.length <= 1 ? 0.4 : 1
                        }}
                        title="Remove meal"
                      >
                        <i className="fas fa-trash-alt" style={{ fontSize: '0.75rem' }}></i>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div style={{
              padding: '14px 24px',
              background: '#ffffff',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              flexShrink: 0
            }}>
              <button
                type="button"
                className="portal-btn-secondary"
                style={{ borderRadius: 10, padding: '9px 18px', fontWeight: 600 }}
                onClick={() => setShowConfigModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="portal-btn-primary"
                disabled={savingConfig}
                style={{ borderRadius: 10, padding: '9px 20px', fontWeight: 700, background: '#ea580c', borderColor: '#ea580c' }}
                onClick={handleSaveConfig}
              >
                {savingConfig ? <i className="fas fa-spinner fa-spin" style={{ marginRight: 6 }}></i> : <i className="fas fa-check" style={{ marginRight: 6 }}></i>}
                Save Schedule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
