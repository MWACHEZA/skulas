import React from 'react';
import { useSearchParams } from 'react-router-dom';
import AdminSubjects from './Subjects';
import AdminClasses from './Classes';
import GradingSettingsPage from '../../shared/pages/GradingSettingsPage';
import AcademicCalendarPage from './AcademicCalendarPage';
import StudentLifecyclePage from './StudentLifecyclePage';
import AdminDepartments from './Departments';
import '../../../styles/portal.css';

type SetupTab = 'subjects' | 'classes' | 'departments' | 'lifecycle' | 'grading' | 'academic-year';

const VALID_TABS: SetupTab[] = ['subjects', 'classes', 'departments', 'lifecycle', 'grading', 'academic-year'];

export default function AcademicsSetup() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') as SetupTab | null;
  const activeTab: SetupTab = requestedTab && VALID_TABS.includes(requestedTab) ? requestedTab : 'subjects';

  const handleTabChange = (tab: SetupTab) => {
    setSearchParams({ tab });
  };

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1440, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      {/* Executive Dark Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: 16,
        padding: '26px 30px',
        color: '#fff',
        marginBottom: 22,
        boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)'
      }}>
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
          <i className="fas fa-sitemap" /> Curricula &amp; Academic Governance
        </span>
        <h1 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0', color: '#f8fafc', letterSpacing: '-0.02em' }}>
          Academic Structure &amp; Setup
        </h1>
        <p style={{ margin: 0, fontSize: '0.92rem', color: '#94a3b8' }}>
          Configure institutional curricula: subjects, classes, academic departments, transfers &amp; promotions, grading scales, and flexible academic calendars.
        </p>
      </div>

      {/* Modern Pill Tabs */}
      <div style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: 14,
        padding: 6,
        marginBottom: 24,
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6
      }}>
        {[
          { id: 'subjects', label: 'Subjects Catalogue', icon: 'fas fa-book-open' },
          { id: 'classes', label: 'Classes & Sections', icon: 'fas fa-chalkboard' },
          { id: 'departments', label: 'Academic Departments', icon: 'fas fa-sitemap' },
          { id: 'lifecycle', label: 'Transfers & Promotions', icon: 'fas fa-exchange-alt' },
          { id: 'grading', label: 'Grading Scales', icon: 'fas fa-sliders-h' },
          { id: 'academic-year', label: 'Academic Calendar & Years', icon: 'fas fa-calendar-alt' }
        ].map(t => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabChange(t.id as SetupTab)}
              style={{
                padding: '9px 16px',
                border: 'none',
                borderRadius: 10,
                cursor: 'pointer',
                fontWeight: active ? 700 : 600,
                color: active ? '#1d4ed8' : '#64748b',
                background: active ? '#fff' : 'transparent',
                boxShadow: active ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                fontSize: '0.86rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                transition: 'all 0.15s ease'
              }}
            >
              <i className={t.icon} style={{ color: active ? '#2563eb' : '#94a3b8' }} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === 'subjects' && <AdminSubjects />}
        {activeTab === 'classes' && <AdminClasses />}
        {activeTab === 'departments' && <AdminDepartments />}
        {activeTab === 'lifecycle' && <StudentLifecyclePage />}
        {activeTab === 'grading' && <GradingSettingsPage />}
        {activeTab === 'academic-year' && <AcademicCalendarPage />}
      </div>
    </div>
  );
}
