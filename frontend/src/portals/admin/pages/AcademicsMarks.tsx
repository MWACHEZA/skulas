import { useSearchParams } from 'react-router-dom';
import MarksEntryPage from '../../shared/pages/MarksEntryPage';
import AdminReports from './Reports';
import TeacherAssignments from '../../teacher/pages/Assignments';
import ClassReleaseDesk from '../../../components/portals/shared/ClassReleaseDesk';
import '../../../styles/portal.css';

type MarksTab = 'marks' | 'release' | 'reports' | 'assignments';

export default function AcademicsMarks() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as MarksTab) || 'marks';

  const handleTabChange = (tab: MarksTab) => {
    setSearchParams({ tab });
  };

  return (
    <>
      <div className="portal-page-header" style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0 }}>Academic Marks Entry & Report Cards</h1>
        <p style={{ margin: 0, color: '#64748b' }}>
          Unified assessment desk: score assignments, continuous assessment, and term examinations, with instant report reflection.
        </p>
      </div>

      {/* Tabs */}
      <div className="portal-tabs" style={{ marginBottom: 24 }}>
        {[
          { id: 'marks', label: 'Marks Entry & Grading Grid', icon: 'fas fa-marker' },
          { id: 'release', label: 'Marks & Report Release', icon: 'fas fa-paper-plane' },
          { id: 'reports', label: 'Academic Reports & Card Generator', icon: 'fas fa-file-pdf' },
          { id: 'assignments', label: 'Homework & Assignments', icon: 'fas fa-tasks' }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => handleTabChange(t.id as MarksTab)}
            className={`portal-tab ${activeTab === t.id ? 'active' : ''}`}
          >
            <i className={t.icon}></i>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div>
        {activeTab === 'marks' && <MarksEntryPage />}
        {activeTab === 'release' && <ClassReleaseDesk />}
        {activeTab === 'reports' && <AdminReports />}
        {activeTab === 'assignments' && <TeacherAssignments />}
      </div>
    </>
  );
}
