import { useState, useEffect, useMemo, useCallback } from 'react';
import api from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { SearchInput, ExportButton } from '../../../components/shared';
import { Pagination } from '../../../components/shared/Pagination';
import { formatCurrency } from '../../../utils/formatters';
import '../../../styles/portal.css';

type TabType = 'directory' | 'stories' | 'events' | 'mentorship' | 'careers' | 'giving' | 'chapters';

interface AlumniDirectoryRecord {
  id: string;
  name: string;
  regNumber?: string | null;
  email?: string | null;
  phone?: string | null;
  graduationYear: number;
  lastClass?: string | null;
  house?: string | null;
  currentCity?: string | null;
  currentCountry?: string | null;
  employer?: string | null;
  jobTitle?: string | null;
  industry?: string | null;
  bio?: string | null;
  status?: string;
  isClaimed?: boolean;
  consentGiven?: boolean;
  consentDate?: string | null;
  isPublic?: boolean;
}

interface AlumniStoryRecord {
  id: string;
  title: string;
  content: string;
  category: string;
  imageUrl?: string | null;
  authorName?: string | null;
  isApproved: boolean;
  createdAt: string;
}

interface AlumniEventAttendee {
  id?: string;
  name?: string;
  gradYear?: number;
}

interface AlumniEventRecord {
  id: string;
  title: string;
  description?: string | null;
  date: string;
  endDate?: string | null;
  venue: string;
  type: string;
  ticketFee: number;
  capacity?: number | null;
  attendeeCount?: number;
  attendees?: AlumniEventAttendee[];
}

interface AlumniMentorshipRecord {
  id: string;
  field: string;
  menteeName: string;
  status: string;
  notes?: string | null;
  mentor?: {
    name?: string;
    jobTitle?: string | null;
    employer?: string | null;
  } | null;
}

interface AlumniJobRecord {
  id: string;
  title: string;
  company: string;
  location: string;
  jobType: string;
  description: string;
  requirements?: string | null;
  contactEmail?: string | null;
  applyUrl?: string | null;
  salaryRange?: string | null;
  expiryDate: string;
  isApproved: boolean;
  postedBy?: {
    name?: string;
  } | null;
}

interface AlumniDonationRecord {
  id: string;
  donorName: string;
  fund: string;
  amount: number;
  paymentMethod: string;
  reference?: string | null;
  ledgerEntryId?: string | null;
  createdAt: string;
}

interface AlumniChapterRecord {
  id: string;
  name: string;
  region: string;
  city?: string | null;
  description?: string | null;
  contactPerson: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  meetingSchedule?: string | null;
  memberCount?: number;
}

function getApiErrorMessage(err: unknown, fallback: string): string {
  const error = err as { response?: { data?: { error?: string } }; message?: string };
  return error.response?.data?.error || error.message || fallback;
}

export default function AlumniManagement() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<TabType>('directory');
  const [loading, setLoading] = useState(false);

  // ──────────────────────────────────────────────────────────────────────────
  // TAB 1: DIRECTORY STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [directory, setDirectory] = useState<AlumniDirectoryRecord[]>([]);
  const [dirSearch, setDirSearch] = useState('');
  const [dirGradYear, setDirGradYear] = useState('');
  const [dirHouse, setDirHouse] = useState('');
  const [dirCity, setDirCity] = useState('');
  const [dirEmployer, setDirEmployer] = useState('');
  const [dirStatus, setDirStatus] = useState('');
  const [dirPage, setDirPage] = useState(1);
  const itemsPerPage = 10;

  // Add Legacy Alumnus Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newAlumnus, setNewAlumnus] = useState({
    name: '',
    regNumber: '',
    email: '',
    phone: '',
    graduationYear: new Date().getFullYear(),
    lastClass: '',
    house: '',
    currentCity: '',
    currentCountry: 'Zimbabwe',
    employer: '',
    jobTitle: '',
    industry: '',
    bio: ''
  });

  // Detail Modal
  const [selectedAlumnus, setSelectedAlumnus] = useState<AlumniDirectoryRecord | null>(null);

  // ──────────────────────────────────────────────────────────────────────────
  // TAB 2: NEWS & STORIES STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [stories, setStories] = useState<AlumniStoryRecord[]>([]);
  const [isCreateStoryOpen, setIsCreateStoryOpen] = useState(false);
  const [newStory, setNewStory] = useState({
    title: '',
    content: '',
    category: 'ACHIEVEMENT',
    imageUrl: ''
  });

  // ──────────────────────────────────────────────────────────────────────────
  // TAB 3: EVENTS & REUNIONS STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [events, setEvents] = useState<AlumniEventRecord[]>([]);
  const [isCreateEventOpen, setIsCreateEventOpen] = useState(false);
  const [selectedEventForRsvps, setSelectedEventForRsvps] = useState<AlumniEventRecord | null>(null);
  const [newEvent, setNewEvent] = useState({
    title: '',
    description: '',
    date: '',
    endDate: '',
    venue: '',
    type: 'Reunion',
    ticketFee: 0,
    capacity: ''
  });

  // ──────────────────────────────────────────────────────────────────────────
  // TAB 4: MENTORSHIP STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [mentorships, setMentorships] = useState<AlumniMentorshipRecord[]>([]);

  // ──────────────────────────────────────────────────────────────────────────
  // TAB 5: CAREERS & JOBS STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [jobs, setJobs] = useState<AlumniJobRecord[]>([]);
  const [isCreateJobOpen, setIsCreateJobOpen] = useState(false);
  const [newJob, setNewJob] = useState({
    title: '',
    company: '',
    location: '',
    jobType: 'FULL_TIME',
    description: '',
    requirements: '',
    contactEmail: '',
    applyUrl: '',
    salaryRange: '',
    expiryDate: ''
  });

  // ──────────────────────────────────────────────────────────────────────────
  // TAB 6: GIVING & DONATIONS STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [donations, setDonations] = useState<AlumniDonationRecord[]>([]);

  // ──────────────────────────────────────────────────────────────────────────
  // TAB 7: GROUPS & CHAPTERS STATE
  // ──────────────────────────────────────────────────────────────────────────
  const [chapters, setChapters] = useState<AlumniChapterRecord[]>([]);
  const [isCreateChapterOpen, setIsCreateChapterOpen] = useState(false);
  const [newChapter, setNewChapter] = useState({
    name: '',
    region: 'Zimbabwe',
    city: '',
    description: '',
    contactPerson: '',
    contactEmail: '',
    contactPhone: '',
    meetingSchedule: ''
  });

  const loadTabData = useCallback(async (tab: TabType) => {
    setLoading(true);
    try {
      if (tab === 'directory') {
        const { data } = await api.get('/api/alumni/admin-directory');
        setDirectory(Array.isArray(data) ? data : []);
      } else if (tab === 'stories') {
        const { data } = await api.get('/api/alumni/stories');
        setStories(Array.isArray(data) ? data : []);
      } else if (tab === 'events') {
        const { data } = await api.get('/api/alumni/events');
        setEvents(Array.isArray(data) ? data : []);
      } else if (tab === 'mentorship') {
        const { data } = await api.get('/api/alumni/mentorships');
        setMentorships(Array.isArray(data) ? data : []);
      } else if (tab === 'careers') {
        const { data } = await api.get('/api/alumni/jobs');
        setJobs(Array.isArray(data) ? data : []);
      } else if (tab === 'giving') {
        const { data } = await api.get('/api/alumni/donations');
        setDonations(Array.isArray(data) ? data : []);
      } else if (tab === 'chapters') {
        const { data } = await api.get('/api/alumni/chapters');
        setChapters(Array.isArray(data) ? data : []);
      }
    } catch {
      showToast(`Failed to load ${tab} records`, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Initial tab loading
  useEffect(() => {
    loadTabData(activeTab);
  }, [activeTab, loadTabData]);

  // ──────────────────────────────────────────────────────────────────────────
  // DIRECTORY FILTERING & PAGINATION
  // ──────────────────────────────────────────────────────────────────────────
  const filteredDirectory = useMemo(() => {
    return directory.filter(item => {
      const q = dirSearch.toLowerCase();
      const matchSearch =
        !dirSearch ||
        (item.name || '').toLowerCase().includes(q) ||
        (item.regNumber || '').toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q) ||
        (item.currentCity || '').toLowerCase().includes(q) ||
        (item.employer || '').toLowerCase().includes(q);

      const matchYear = !dirGradYear || String(item.graduationYear) === dirGradYear;
      const matchHouse = !dirHouse || (item.house || '').toLowerCase().includes(dirHouse.toLowerCase());
      const matchCity = !dirCity || (item.currentCity || '').toLowerCase().includes(dirCity.toLowerCase());
      const matchEmployer = !dirEmployer || (item.employer || '').toLowerCase().includes(dirEmployer.toLowerCase());
      const matchStatus = !dirStatus || item.status === dirStatus;

      return matchSearch && matchYear && matchHouse && matchCity && matchEmployer && matchStatus;
    });
  }, [directory, dirSearch, dirGradYear, dirHouse, dirCity, dirEmployer, dirStatus]);

  const paginatedDirectory = useMemo(() => {
    const start = (dirPage - 1) * itemsPerPage;
    return filteredDirectory.slice(start, start + itemsPerPage);
  }, [filteredDirectory, dirPage]);

  // Unique filter sets
  const availableYears = useMemo(() => {
    const years = Array.from(new Set(directory.map(d => d.graduationYear).filter(Boolean)));
    return years.sort((a, b) => b - a);
  }, [directory]);

  // Add Legacy Alumnus Submit
  const handleAddAlumnus = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/alumni/admin-record', newAlumnus);
      showToast('Legacy alumnus record created successfully.', 'success');
      setIsAddModalOpen(false);
      loadTabData('directory');
    } catch (err: unknown) {
      showToast(getApiErrorMessage(err, 'Failed to add alumnus'), 'error');
    }
  };

  // Moderate Story
  const handleModerateStory = async (id: string, isApproved: boolean) => {
    try {
      await api.patch(`/api/alumni/stories/${id}/moderate`, { isApproved });
      showToast(isApproved ? 'Story approved and published.' : 'Story set to pending/rejected.', 'success');
      loadTabData('stories');
    } catch {
      showToast('Failed to update story status.', 'error');
    }
  };

  // Create Story
  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/alumni/stories', newStory);
      showToast('Alumni story created and published to announcements.', 'success');
      setIsCreateStoryOpen(false);
      loadTabData('stories');
    } catch (err: unknown) {
      showToast(getApiErrorMessage(err, 'Failed to post story'), 'error');
    }
  };

  // Create Event
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/alumni/events', newEvent);
      showToast('Event created and automatically synced with school calendar.', 'success');
      setIsCreateEventOpen(false);
      loadTabData('events');
    } catch (err: unknown) {
      showToast(getApiErrorMessage(err, 'Failed to create event'), 'error');
    }
  };

  // Moderate Job
  const handleModerateJob = async (id: string, isApproved: boolean) => {
    try {
      await api.patch(`/api/alumni/jobs/${id}/moderate`, { isApproved });
      showToast(isApproved ? 'Job approved and published to alumni board.' : 'Job rejected.', 'success');
      loadTabData('careers');
    } catch {
      showToast('Failed to moderate job posting.', 'error');
    }
  };

  // Create Job
  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/alumni/jobs', newJob);
      showToast('Career opportunity published successfully.', 'success');
      setIsCreateJobOpen(false);
      loadTabData('careers');
    } catch (err: unknown) {
      showToast(getApiErrorMessage(err, 'Failed to post job'), 'error');
    }
  };

  // Update Mentorship
  const handleUpdateMentorship = async (id: string, status: string) => {
    try {
      await api.patch(`/api/alumni/mentorships/${id}`, { status });
      showToast(`Mentorship marked as ${status}.`, 'success');
      loadTabData('mentorship');
    } catch {
      showToast('Failed to update mentorship pairing.', 'error');
    }
  };

  // Create Chapter
  const handleCreateChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/alumni/chapters', newChapter);
      showToast('Alumni Chapter established successfully.', 'success');
      setIsCreateChapterOpen(false);
      loadTabData('chapters');
    } catch (err: unknown) {
      showToast(getApiErrorMessage(err, 'Failed to create chapter'), 'error');
    }
  };

  return (
    <div className="portal-page-container">
      {/* Header */}
      <div className="portal-page-header">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1>Alumni Network & Directory</h1>
            <p>Maintain institutional relationships with former students, track careers, reunions, and endowments</p>
          </div>
          {activeTab === 'directory' && (
            <button className="portal-btn-primary" onClick={() => setIsAddModalOpen(true)}>
              <i className="fas fa-user-plus" style={{ marginRight: 8 }} />
              Add Legacy Alumnus
            </button>
          )}
          {activeTab === 'stories' && (
            <button className="portal-btn-primary" onClick={() => setIsCreateStoryOpen(true)}>
              <i className="fas fa-plus" style={{ marginRight: 8 }} />
              Publish Alumni News
            </button>
          )}
          {activeTab === 'events' && (
            <button className="portal-btn-primary" onClick={() => setIsCreateEventOpen(true)}>
              <i className="fas fa-calendar-plus" style={{ marginRight: 8 }} />
              Schedule Event / Reunion
            </button>
          )}
          {activeTab === 'careers' && (
            <button className="portal-btn-primary" onClick={() => setIsCreateJobOpen(true)}>
              <i className="fas fa-briefcase" style={{ marginRight: 8 }} />
              Post Job / Internship
            </button>
          )}
          {activeTab === 'chapters' && (
            <button className="portal-btn-primary" onClick={() => setIsCreateChapterOpen(true)}>
              <i className="fas fa-globe-africa" style={{ marginRight: 8 }} />
              Establish Chapter
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="portal-tabs" style={{ marginBottom: 20 }}>
        <button
          className={`portal-tab ${activeTab === 'directory' ? 'active' : ''}`}
          onClick={() => setActiveTab('directory')}
        >
          <i className="fas fa-users" style={{ marginRight: 8 }} /> Directory
        </button>
        <button
          className={`portal-tab ${activeTab === 'stories' ? 'active' : ''}`}
          onClick={() => setActiveTab('stories')}
        >
          <i className="fas fa-newspaper" style={{ marginRight: 8 }} /> News & Stories
        </button>
        <button
          className={`portal-tab ${activeTab === 'events' ? 'active' : ''}`}
          onClick={() => setActiveTab('events')}
        >
          <i className="fas fa-calendar-alt" style={{ marginRight: 8 }} /> Events & Reunions
        </button>
        <button
          className={`portal-tab ${activeTab === 'mentorship' ? 'active' : ''}`}
          onClick={() => setActiveTab('mentorship')}
        >
          <i className="fas fa-chalkboard-teacher" style={{ marginRight: 8 }} /> Mentorship
        </button>
        <button
          className={`portal-tab ${activeTab === 'careers' ? 'active' : ''}`}
          onClick={() => setActiveTab('careers')}
        >
          <i className="fas fa-briefcase" style={{ marginRight: 8 }} /> Careers & Jobs
        </button>
        <button
          className={`portal-tab ${activeTab === 'giving' ? 'active' : ''}`}
          onClick={() => setActiveTab('giving')}
        >
          <i className="fas fa-hand-holding-usd" style={{ marginRight: 8 }} /> Giving & Endowment
        </button>
        <button
          className={`portal-tab ${activeTab === 'chapters' ? 'active' : ''}`}
          onClick={() => setActiveTab('chapters')}
        >
          <i className="fas fa-globe" style={{ marginRight: 8 }} /> Groups & Chapters
        </button>
      </div>

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TAB 1: DIRECTORY */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {activeTab === 'directory' && (
        <>
          {/* Filter Bar */}
          <div className="portal-card" style={{ marginBottom: 20, padding: 16 }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ flex: '1 1 240px', minWidth: 200 }}>
                <SearchInput
                  value={dirSearch}
                  onChange={(val) => { setDirSearch(val); setDirPage(1); }}
                  placeholder="Search by name, reg #, email, city, company..."
                />
              </div>

              {/* Graduation Year */}
              <select
                className="portal-input"
                style={{ flex: '1 1 130px', minWidth: 120, padding: '8px 10px' }}
                value={dirGradYear}
                onChange={e => { setDirGradYear(e.target.value); setDirPage(1); }}
              >
                <option value="">All Years</option>
                {availableYears.map(yr => (
                  <option key={yr} value={yr}>Class of {yr}</option>
                ))}
              </select>

              {/* Status */}
              <select
                className="portal-input"
                style={{ flex: '1 1 130px', minWidth: 120, padding: '8px 10px' }}
                value={dirStatus}
                onChange={e => { setDirStatus(e.target.value); setDirPage(1); }}
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="ARCHIVED">Archived</option>
                <option value="DECEASED">Deceased</option>
              </select>

              {/* House filter */}
              <input
                type="text"
                placeholder="Filter House..."
                className="portal-input"
                style={{ flex: '1 1 130px', minWidth: 120, padding: '8px 10px' }}
                value={dirHouse}
                onChange={e => { setDirHouse(e.target.value); setDirPage(1); }}
              />

              {/* City filter */}
              <input
                type="text"
                placeholder="Filter City..."
                className="portal-input"
                style={{ flex: '1 1 130px', minWidth: 120, padding: '8px 10px' }}
                value={dirCity}
                onChange={e => { setDirCity(e.target.value); setDirPage(1); }}
              />

              {/* Employer filter */}
              <input
                type="text"
                placeholder="Filter Employer..."
                className="portal-input"
                style={{ flex: '1 1 130px', minWidth: 120, padding: '8px 10px' }}
                value={dirEmployer}
                onChange={e => { setDirEmployer(e.target.value); setDirPage(1); }}
              />

              {/* Export */}
              <ExportButton
                data={filteredDirectory.map(a => ({
                  'Reg #': a.regNumber,
                  'Name': a.name,
                  'Class of': a.graduationYear,
                  'Last Class': a.lastClass || '-',
                  'House': a.house || '-',
                  'Current City': a.currentCity || '-',
                  'Employer': a.employer || '-',
                  'Job Title': a.jobTitle || '-',
                  'Email': a.email || '-',
                  'Phone': a.phone || '-',
                  'Account Claimed': a.isClaimed ? 'Yes' : 'No',
                  'Consent Given': a.consentGiven ? 'Yes' : 'No',
                  'Public in Directory': a.isPublic ? 'Yes' : 'No'
                }))}
                columns={[
                  { header: 'Reg #', key: 'Reg #', width: 14 },
                  { header: 'Name', key: 'Name', width: 22 },
                  { header: 'Class of', key: 'Class of', width: 12 },
                  { header: 'Last Class', key: 'Last Class', width: 14 },
                  { header: 'House', key: 'House', width: 12 },
                  { header: 'City', key: 'Current City', width: 16 },
                  { header: 'Employer', key: 'Employer', width: 20 },
                  { header: 'Job Title', key: 'Job Title', width: 18 },
                  { header: 'Email', key: 'Email', width: 22 },
                  { header: 'Claimed', key: 'Account Claimed', width: 10 },
                  { header: 'Consent', key: 'Consent Given', width: 10 }
                ]}
                filename="alumni-directory-admin"
                title="Institutional Alumni Registry"
                subtitle={`Total Records: ${filteredDirectory.length}`}
              />
            </div>
          </div>

          {/* Directory Table */}
          <div className="portal-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="portal-table-container">
              <table className="portal-table" style={{ minWidth: 740 }}>
                <thead>
                  <tr>
                    <th>Alumnus</th>
                    <th>Reg #</th>
                    <th>Class / Year</th>
                    <th>House</th>
                    <th>Current Occupation</th>
                    <th>Location</th>
                    <th>Claim & Consent Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={8} style={{ textAlign: 'center', padding: 40 }}><i className="fas fa-spinner fa-spin" /> Loading alumni records...</td></tr>
                  ) : paginatedDirectory.length === 0 ? (
                    <tr><td colSpan={8} style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>No alumni records matching criteria.</td></tr>
                  ) : (
                    paginatedDirectory.map(a => (
                      <tr key={a.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div style={{
                              width: 38,
                              height: 38,
                              borderRadius: '50%',
                              background: '#e0f2fe',
                              color: '#0369a1',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: '0.9rem'
                            }}>
                              {a.name ? a.name.charAt(0).toUpperCase() : 'A'}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, color: '#0f172a' }}>{a.name}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{a.email || 'No email on file'}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#334155' }}>
                            {a.regNumber}
                          </span>
                        </td>
                        <td>
                          <span className="portal-badge primary" style={{ fontWeight: 600 }}>
                            {a.graduationYear}
                          </span>
                          {a.lastClass && <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>{a.lastClass}</span>}
                        </td>
                        <td>{a.house || '-'}</td>
                        <td>
                          <div style={{ fontWeight: 500, fontSize: '0.85rem' }}>{a.jobTitle || a.employer || 'Undeclared'}</div>
                          {a.employer && a.jobTitle && <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{a.employer}</div>}
                        </td>
                        <td>
                          {a.currentCity ? `${a.currentCity}, ${a.currentCountry || ''}` : '-'}
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            <span className={`portal-badge ${a.isClaimed ? 'success' : 'neutral'}`} style={{ fontSize: '0.7rem' }}>
                              <i className={a.isClaimed ? "fas fa-check-circle" : "fas fa-clock"} style={{ marginRight: 4 }} />
                              {a.isClaimed ? 'Claimed Account' : 'Unclaimed'}
                            </span>
                            <span className={`portal-badge ${a.isPublic ? 'info' : 'warning'}`} style={{ fontSize: '0.68rem' }}>
                              <i className={a.isPublic ? "fas fa-eye" : "fas fa-eye-slash"} style={{ marginRight: 4 }} />
                              {a.isPublic ? 'Opted In (Public)' : 'Hidden (Private)'}
                            </span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            className="portal-btn-sm neutral"
                            onClick={() => setSelectedAlumnus(a)}
                            title="View Full Profile"
                          >
                            <i className="fas fa-id-badge" /> View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <Pagination
              currentPage={dirPage}
              totalItems={filteredDirectory.length}
              pageSize={itemsPerPage}
              onPageChange={setDirPage}
              itemLabel="alumni"
            />
          </div>
        </>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TAB 2: NEWS & STORIES */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {activeTab === 'stories' && (
        <div className="portal-grid-3">
          {stories.length === 0 ? (
            <div className="portal-card" style={{ gridColumn: '1 / -1', padding: 60, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-newspaper fa-3x" style={{ marginBottom: 16, color: '#cbd5e1' }} />
              <h3>No Alumni Stories Recorded</h3>
              <p>Publish inspiring alumni testimonials, memoirs, or milestone achievements.</p>
            </div>
          ) : (
            stories.map(s => (
              <div key={s.id} className="portal-card" style={{ borderTop: `4px solid ${s.isApproved ? '#10b981' : '#f59e0b'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <span className="portal-badge info">{s.category}</span>
                  <span className={`portal-badge ${s.isApproved ? 'success' : 'warning'}`}>
                    {s.isApproved ? 'Approved' : 'Pending Approval'}
                  </span>
                </div>
                <h3 style={{ margin: '0 0 10px', fontSize: '1.05rem', color: '#0f172a' }}>{s.title}</h3>
                <p style={{ fontSize: '0.88rem', color: '#475569', lineHeight: 1.5, maxHeight: 90, overflow: 'hidden' }}>
                  {s.content}
                </p>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 12, paddingTop: 10, borderTop: '1px solid #f1f5f9' }}>
                  Author: <strong>{s.authorName || 'Alumnus'}</strong> &bull; {new Date(s.createdAt).toLocaleDateString()}
                </div>
                <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
                  {!s.isApproved ? (
                    <button
                      className="portal-btn-sm success"
                      style={{ flex: 1 }}
                      onClick={() => handleModerateStory(s.id, true)}
                    >
                      <i className="fas fa-check" style={{ marginRight: 4 }} /> Approve Post
                    </button>
                  ) : (
                    <button
                      className="portal-btn-sm danger"
                      style={{ flex: 1 }}
                      onClick={() => handleModerateStory(s.id, false)}
                    >
                      <i className="fas fa-ban" style={{ marginRight: 4 }} /> Unpublish
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TAB 3: EVENTS & REUNIONS */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {activeTab === 'events' && (
        <div className="portal-grid-3">
          {events.length === 0 ? (
            <div className="portal-card" style={{ gridColumn: '1 / -1', padding: 60, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-calendar-alt fa-3x" style={{ marginBottom: 16, color: '#cbd5e1' }} />
              <h3>No Events Scheduled</h3>
              <p>Schedule an alumni reunion, career lecture, or annual homecoming gala.</p>
            </div>
          ) : (
            events.map(e => (
              <div key={e.id} className="portal-card" style={{ borderTop: '4px solid #2563eb' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                  <span className="portal-badge primary">{e.type}</span>
                  <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700 }}>
                    <i className="fas fa-sync-alt" style={{ marginRight: 4 }} /> Synced to Calendar
                  </span>
                </div>
                <h3 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>{e.title}</h3>
                <div style={{ fontSize: '0.85rem', color: '#475569', display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                  <div><i className="fas fa-calendar-day" style={{ width: 20, color: '#2563eb' }} /> {new Date(e.date).toLocaleDateString()}</div>
                  <div><i className="fas fa-map-marker-alt" style={{ width: 20, color: '#dc2626' }} /> {e.venue}</div>
                  <div><i className="fas fa-ticket-alt" style={{ width: 20, color: '#16a34a' }} /> {e.ticketFee > 0 ? formatCurrency(e.ticketFee) : 'Free Admission'}</div>
                  <div><i className="fas fa-user-check" style={{ width: 20, color: '#7c3aed' }} /> {e.attendeeCount} Confirmed Attendees</div>
                </div>
                <button
                  className="portal-btn-sm neutral"
                  style={{ width: '100%' }}
                  onClick={() => setSelectedEventForRsvps(e)}
                >
                  <i className="fas fa-users" style={{ marginRight: 6 }} /> View RSVP & Attendee Roster
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TAB 4: MENTORSHIP */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {activeTab === 'mentorship' && (
        <div className="portal-card" style={{ padding: 0 }}>
          <div className="portal-table-container">
            <table className="portal-table" style={{ minWidth: 740 }}>
              <thead>
                <tr>
                  <th>Field / Specialization</th>
                  <th>Designated Mentor</th>
                  <th>Mentee (Student / Alumnus)</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {mentorships.length === 0 ? (
                  <tr><td colSpan={6} style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>No active mentorship pairings.</td></tr>
                ) : (
                  mentorships.map(m => (
                    <tr key={m.id}>
                      <td style={{ fontWeight: 600 }}>{m.field}</td>
                      <td>
                        <strong>{m.mentor?.name || 'Unassigned'}</strong>
                        {m.mentor?.jobTitle && <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>{m.mentor.jobTitle} &bull; {m.mentor.employer}</span>}
                      </td>
                      <td>{m.menteeName}</td>
                      <td>
                        <span className={`portal-badge ${m.status === 'ACTIVE' ? 'success' : m.status === 'COMPLETED' ? 'primary' : 'warning'}`}>
                          {m.status}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.85rem', color: '#475569' }}>{m.notes || '-'}</td>
                      <td style={{ textAlign: 'right' }}>
                        {m.status === 'REQUESTED' && (
                          <button className="portal-btn-sm success" onClick={() => handleUpdateMentorship(m.id, 'ACTIVE')}>
                            Activate Match
                          </button>
                        )}
                        {m.status === 'ACTIVE' && (
                          <button className="portal-btn-sm neutral" onClick={() => handleUpdateMentorship(m.id, 'COMPLETED')}>
                            Mark Completed
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TAB 5: CAREERS & JOBS */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {activeTab === 'careers' && (
        <div className="portal-card" style={{ padding: 0 }}>
          <div className="portal-table-container">
            <table className="portal-table" style={{ minWidth: 740 }}>
              <thead>
                <tr>
                  <th>Role & Title</th>
                  <th>Company & Location</th>
                  <th>Job Type</th>
                  <th>Expiry Date</th>
                  <th>Posted By</th>
                  <th>Approval Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobs.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>No career postings recorded.</td></tr>
                ) : (
                  jobs.map(j => {
                    const isExpired = new Date(j.expiryDate) < new Date();
                    return (
                      <tr key={j.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{j.title}</div>
                          {j.salaryRange && <span style={{ fontSize: '0.75rem', color: '#16a34a' }}>{j.salaryRange}</span>}
                        </td>
                        <td>
                          <div>{j.company}</div>
                          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{j.location}</span>
                        </td>
                        <td><span className="portal-badge primary">{j.jobType}</span></td>
                        <td>
                          <span style={{ color: isExpired ? '#dc2626' : '#334155', fontWeight: isExpired ? 700 : 500 }}>
                            {new Date(j.expiryDate).toLocaleDateString()}
                          </span>
                          {isExpired && <span style={{ fontSize: '0.7rem', color: '#dc2626', display: 'block' }}>Expired</span>}
                        </td>
                        <td>{j.postedBy?.name || 'School Office'}</td>
                        <td>
                          <span className={`portal-badge ${j.isApproved ? 'success' : 'warning'}`}>
                            {j.isApproved ? 'Live / Approved' : 'Pending Review'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {!j.isApproved ? (
                            <button className="portal-btn-sm success" onClick={() => handleModerateJob(j.id, true)}>
                              Approve
                            </button>
                          ) : (
                            <button className="portal-btn-sm danger" onClick={() => handleModerateJob(j.id, false)}>
                              Archive
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TAB 6: GIVING & ENDOWMENT */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {activeTab === 'giving' && (
        <div>
          {/* Summary Cards */}
          <div className="portal-stats-grid" style={{ marginBottom: 20 }}>
            <div className="portal-stat-card">
              <div className="portal-stat-icon green"><i className="fas fa-hand-holding-usd" /></div>
              <div className="portal-stat-info">
                <h3>{formatCurrency(donations.reduce((acc, d) => acc + (d.amount || 0), 0))}</h3>
                <p>Total Endowment Raised</p>
              </div>
            </div>
            <div className="portal-stat-card">
              <div className="portal-stat-icon blue"><i className="fas fa-receipt" /></div>
              <div className="portal-stat-info">
                <h3>{donations.length}</h3>
                <p>Processed Contributions</p>
              </div>
            </div>
            <div className="portal-stat-card">
              <div className="portal-stat-icon purple"><i className="fas fa-university" /></div>
              <div className="portal-stat-info">
                <h3>GL Account 5300</h3>
                <p>Grants & Donations Ledger</p>
              </div>
            </div>
          </div>

          <div className="portal-card" style={{ padding: 0 }}>
            <div className="portal-table-container">
              <table className="portal-table" style={{ minWidth: 740 }}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Donor</th>
                    <th>Fund / Campaign</th>
                    <th>Amount</th>
                    <th>Payment Method</th>
                    <th>Receipt / Reference</th>
                    <th>General Ledger Entry</th>
                  </tr>
                </thead>
                <tbody>
                  {donations.length === 0 ? (
                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>No alumni donations logged.</td></tr>
                  ) : (
                    donations.map(d => (
                      <tr key={d.id}>
                        <td>{new Date(d.createdAt).toLocaleDateString()}</td>
                        <td style={{ fontWeight: 600 }}>{d.donorName}</td>
                        <td><span className="portal-badge primary">{d.fund}</span></td>
                        <td style={{ fontWeight: 700, color: '#16a34a' }}>{formatCurrency(d.amount)}</td>
                        <td>{d.paymentMethod}</td>
                        <td style={{ fontFamily: 'monospace' }}>{d.reference || '-'}</td>
                        <td>
                          {d.ledgerEntryId ? (
                            <span className="portal-badge success" title={`JE ID: ${d.ledgerEntryId}`}>
                              <i className="fas fa-check-double" style={{ marginRight: 4 }} /> Posted to GL (5300)
                            </span>
                          ) : (
                            <span className="portal-badge neutral">Direct</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* TAB 7: GROUPS & CHAPTERS */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {activeTab === 'chapters' && (
        <div className="portal-grid-3">
          {chapters.length === 0 ? (
            <div className="portal-card" style={{ gridColumn: '1 / -1', padding: 60, textAlign: 'center', color: '#64748b' }}>
              <i className="fas fa-globe-africa fa-3x" style={{ marginBottom: 16, color: '#cbd5e1' }} />
              <h3>No Regional Chapters Established</h3>
              <p>Set up geographical alumni groups in cities or countries around the world.</p>
            </div>
          ) : (
            chapters.map(ch => (
              <div key={ch.id} className="portal-card" style={{ borderTop: '4px solid #0891b2' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <span className="portal-badge info">{ch.region}</span>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0891b2' }}>
                    <i className="fas fa-users" style={{ marginRight: 4 }} /> {ch.memberCount} Members
                  </span>
                </div>
                <h3 style={{ margin: '0 0 10px', fontSize: '1.1rem' }}>{ch.name}</h3>
                <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: 14 }}>
                  {ch.description || 'Regional community network.'}
                </p>
                <div style={{ fontSize: '0.82rem', color: '#334155', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div><i className="fas fa-user-tie" style={{ width: 20, color: '#0891b2' }} /> Lead: {ch.contactPerson}</div>
                  {ch.contactEmail && <div><i className="fas fa-envelope" style={{ width: 20, color: '#64748b' }} /> {ch.contactEmail}</div>}
                  {ch.contactPhone && <div><i className="fas fa-phone" style={{ width: 20, color: '#64748b' }} /> {ch.contactPhone}</div>}
                  {ch.meetingSchedule && <div><i className="fas fa-clock" style={{ width: 20, color: '#64748b' }} /> {ch.meetingSchedule}</div>}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MODAL: ADD LEGACY ALUMNUS */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {isAddModalOpen && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 640 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-user-plus" style={{ marginRight: 8, color: '#2563eb' }} /> Add Legacy Alumnus Record</h2>
              <button className="portal-modal-close" onClick={() => setIsAddModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleAddAlumnus} style={{ padding: 20 }}>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Full Name *</label>
                  <input
                    type="text"
                    required
                    className="portal-input"
                    value={newAlumnus.name}
                    onChange={e => setNewAlumnus({ ...newAlumnus, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Registration Number (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. STU-1998-04"
                    className="portal-input"
                    value={newAlumnus.regNumber}
                    onChange={e => setNewAlumnus({ ...newAlumnus, regNumber: e.target.value })}
                  />
                </div>
              </div>

              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Graduation Year *</label>
                  <input
                    type="number"
                    required
                    className="portal-input"
                    value={newAlumnus.graduationYear}
                    onChange={e => setNewAlumnus({ ...newAlumnus, graduationYear: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group">
                  <label>Last Class / Grade Completed</label>
                  <input
                    type="text"
                    placeholder="e.g. Form 4A or Grade 7"
                    className="portal-input"
                    value={newAlumnus.lastClass}
                    onChange={e => setNewAlumnus({ ...newAlumnus, lastClass: e.target.value })}
                  />
                </div>
              </div>

              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>School House</label>
                  <input
                    type="text"
                    placeholder="e.g. Rhodes, Chitepo"
                    className="portal-input"
                    value={newAlumnus.house}
                    onChange={e => setNewAlumnus({ ...newAlumnus, house: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Current City & Country</label>
                  <input
                    type="text"
                    placeholder="e.g. Harare, Zimbabwe"
                    className="portal-input"
                    value={newAlumnus.currentCity}
                    onChange={e => setNewAlumnus({ ...newAlumnus, currentCity: e.target.value })}
                  />
                </div>
              </div>

              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Employer / Company</label>
                  <input
                    type="text"
                    placeholder="e.g. Econet Wireless"
                    className="portal-input"
                    value={newAlumnus.employer}
                    onChange={e => setNewAlumnus({ ...newAlumnus, employer: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Job Title</label>
                  <input
                    type="text"
                    placeholder="e.g. Finance Manager"
                    className="portal-input"
                    value={newAlumnus.jobTitle}
                    onChange={e => setNewAlumnus({ ...newAlumnus, jobTitle: e.target.value })}
                  />
                </div>
              </div>

              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Email Address</label>
                  <input
                    type="email"
                    className="portal-input"
                    value={newAlumnus.email}
                    onChange={e => setNewAlumnus({ ...newAlumnus, email: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Phone Number</label>
                  <input
                    type="tel"
                    className="portal-input"
                    value={newAlumnus.phone}
                    onChange={e => setNewAlumnus({ ...newAlumnus, phone: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setIsAddModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="portal-btn-primary">
                  Save Alumnus Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MODAL: VIEW ALUMNUS DETAIL */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {selectedAlumnus && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 560 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-id-card" style={{ marginRight: 8, color: '#2563eb' }} /> Alumnus Profile & Consent Audit</h2>
              <button className="portal-modal-close" onClick={() => setSelectedAlumnus(null)}>&times;</button>
            </div>
            <div style={{ padding: 20 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 20 }}>
                <div style={{
                  width: 54,
                  height: 54,
                  borderRadius: '50%',
                  background: '#0ea5e9',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.4rem',
                  fontWeight: 700
                }}>
                  {selectedAlumnus.name?.charAt(0)}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem' }}>{selectedAlumnus.name}</h3>
                  <div style={{ color: '#64748b', fontSize: '0.85rem' }}>Reg #: {selectedAlumnus.regNumber}</div>
                </div>
              </div>

              <div className="portal-grid-2" style={{ gap: 12, marginBottom: 16 }}>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Graduation Year</div>
                  <div style={{ fontWeight: 700 }}>Class of {selectedAlumnus.graduationYear}</div>
                </div>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>House</div>
                  <div style={{ fontWeight: 700 }}>{selectedAlumnus.house || 'Unassigned'}</div>
                </div>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Current Location</div>
                  <div style={{ fontWeight: 700 }}>{selectedAlumnus.currentCity || 'Undeclared'}</div>
                </div>
                <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Occupation</div>
                  <div style={{ fontWeight: 700 }}>{selectedAlumnus.jobTitle || selectedAlumnus.employer || 'Undeclared'}</div>
                </div>
              </div>

              <h4 style={{ margin: '16px 0 8px', fontSize: '0.9rem', color: '#1e293b' }}>
                <i className="fas fa-shield-alt" style={{ marginRight: 6, color: '#3b82f6' }} />
                Privacy & Data Consent Audit
              </h4>
              <div style={{ background: '#f1f5f9', padding: 14, borderRadius: 8, fontSize: '0.85rem' }}>
                <div>Opt-in Consent Status: <strong>{selectedAlumnus.consentGiven ? 'Granted' : 'Withheld / Not Given'}</strong></div>
                {selectedAlumnus.consentDate && (
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Consent Timestamp: {new Date(selectedAlumnus.consentDate).toLocaleString()}
                  </div>
                )}
                <div style={{ marginTop: 6 }}>Directory Visibility: <strong>{selectedAlumnus.isPublic ? 'Publicly Listed' : 'Hidden from Directory'}</strong></div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
                <button className="portal-btn-secondary" onClick={() => setSelectedAlumnus(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MODAL: CREATE STORY */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {isCreateStoryOpen && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 560 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-newspaper" style={{ marginRight: 8, color: '#2563eb' }} /> Publish Alumni Story</h2>
              <button className="portal-modal-close" onClick={() => setIsCreateStoryOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleCreateStory} style={{ padding: 20 }}>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Story Headline / Title *</label>
                <input
                  type="text"
                  required
                  className="portal-input"
                  value={newStory.title}
                  onChange={e => setNewStory({ ...newStory, title: e.target.value })}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Category *</label>
                <select
                  className="portal-input"
                  value={newStory.category}
                  onChange={e => setNewStory({ ...newStory, category: e.target.value })}
                >
                  <option value="ACHIEVEMENT">Milestone Achievement</option>
                  <option value="TESTIMONIAL">Alumni Testimonial</option>
                  <option value="NEWS">General Alumni News</option>
                  <option value="MEMOIR">School Memory / Memoir</option>
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Story Body / Content *</label>
                <textarea
                  rows={5}
                  required
                  className="portal-input"
                  value={newStory.content}
                  onChange={e => setNewStory({ ...newStory, content: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setIsCreateStoryOpen(false)}>Cancel</button>
                <button type="submit" className="portal-btn-primary">Publish Story</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MODAL: CREATE EVENT */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {isCreateEventOpen && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 580 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-calendar-plus" style={{ marginRight: 8, color: '#2563eb' }} /> Schedule Event / Reunion</h2>
              <button className="portal-modal-close" onClick={() => setIsCreateEventOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleCreateEvent} style={{ padding: 20 }}>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Event Title *</label>
                <input
                  type="text"
                  required
                  className="portal-input"
                  value={newEvent.title}
                  onChange={e => setNewEvent({ ...newEvent, title: e.target.value })}
                />
              </div>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Date & Time *</label>
                  <input
                    type="datetime-local"
                    required
                    className="portal-input"
                    value={newEvent.date}
                    onChange={e => setNewEvent({ ...newEvent, date: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Venue / Location *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. School Great Hall"
                    className="portal-input"
                    value={newEvent.venue}
                    onChange={e => setNewEvent({ ...newEvent, venue: e.target.value })}
                  />
                </div>
              </div>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Event Type</label>
                  <select
                    className="portal-input"
                    value={newEvent.type}
                    onChange={e => setNewEvent({ ...newEvent, type: e.target.value })}
                  >
                    <option value="Reunion">Alumni Reunion</option>
                    <option value="Fundraiser">Charity & Fundraiser</option>
                    <option value="Career">Career Guidance & Networking</option>
                    <option value="AGM">Annual General Meeting (AGM)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Ticket Fee (USD)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0 for free"
                    className="portal-input"
                    value={newEvent.ticketFee}
                    onChange={e => setNewEvent({ ...newEvent, ticketFee: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Description</label>
                <textarea
                  rows={3}
                  className="portal-input"
                  value={newEvent.description}
                  onChange={e => setNewEvent({ ...newEvent, description: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setIsCreateEventOpen(false)}>Cancel</button>
                <button type="submit" className="portal-btn-primary">Schedule & Sync to Calendar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MODAL: VIEW RSVP ROSTER */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {selectedEventForRsvps && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 540 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-users" style={{ marginRight: 8, color: '#2563eb' }} /> RSVP Attendees: {selectedEventForRsvps.title}</h2>
              <button className="portal-modal-close" onClick={() => setSelectedEventForRsvps(null)}>&times;</button>
            </div>
            <div style={{ padding: 20 }}>
              <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                {selectedEventForRsvps.attendees?.length === 0 ? (
                  <p style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>No alumni have registered yet.</p>
                ) : (
                  selectedEventForRsvps.attendees?.map((att, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
                      <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#e0f2fe', color: '#0369a1', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
                        {att.name?.charAt(0)}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600 }}>{att.name}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Class of {att.gradYear}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
                <button className="portal-btn-secondary" onClick={() => setSelectedEventForRsvps(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MODAL: CREATE JOB POST */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {isCreateJobOpen && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 600 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-briefcase" style={{ marginRight: 8, color: '#2563eb' }} /> Post Career Opportunity</h2>
              <button className="portal-modal-close" onClick={() => setIsCreateJobOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleCreateJob} style={{ padding: 20 }}>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Job Title *</label>
                  <input
                    type="text"
                    required
                    className="portal-input"
                    value={newJob.title}
                    onChange={e => setNewJob({ ...newJob, title: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Hiring Organization / Company *</label>
                  <input
                    type="text"
                    required
                    className="portal-input"
                    value={newJob.company}
                    onChange={e => setNewJob({ ...newJob, company: e.target.value })}
                  />
                </div>
              </div>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Location *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Bulawayo / Remote"
                    className="portal-input"
                    value={newJob.location}
                    onChange={e => setNewJob({ ...newJob, location: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Job Type</label>
                  <select
                    className="portal-input"
                    value={newJob.jobType}
                    onChange={e => setNewJob({ ...newJob, jobType: e.target.value })}
                  >
                    <option value="FULL_TIME">Full Time</option>
                    <option value="PART_TIME">Part Time</option>
                    <option value="INTERNSHIP">Internship</option>
                    <option value="CONTRACT">Contract</option>
                    <option value="REMOTE">Remote</option>
                  </select>
                </div>
              </div>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Application Expiry Date *</label>
                  <input
                    type="date"
                    required
                    className="portal-input"
                    value={newJob.expiryDate}
                    onChange={e => setNewJob({ ...newJob, expiryDate: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Application Email or URL</label>
                  <input
                    type="text"
                    placeholder="jobs@company.com or https://..."
                    className="portal-input"
                    value={newJob.applyUrl}
                    onChange={e => setNewJob({ ...newJob, applyUrl: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Job Description *</label>
                <textarea
                  rows={4}
                  required
                  className="portal-input"
                  value={newJob.description}
                  onChange={e => setNewJob({ ...newJob, description: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setIsCreateJobOpen(false)}>Cancel</button>
                <button type="submit" className="portal-btn-primary">Post Opportunity</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────────── */}
      {/* MODAL: ESTABLISH CHAPTER */}
      {/* ───────────────────────────────────────────────────────────────────── */}
      {isCreateChapterOpen && (
        <div className="portal-modal-overlay">
          <div className="portal-modal-card" style={{ maxWidth: 540 }}>
            <div className="portal-modal-header">
              <h2><i className="fas fa-globe-africa" style={{ marginRight: 8, color: '#2563eb' }} /> Establish Alumni Chapter</h2>
              <button className="portal-modal-close" onClick={() => setIsCreateChapterOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleCreateChapter} style={{ padding: 20 }}>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Chapter Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Harare Regional Chapter"
                  className="portal-input"
                  value={newChapter.name}
                  onChange={e => setNewChapter({ ...newChapter, name: e.target.value })}
                />
              </div>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Region / Country *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Zimbabwe / UK"
                    className="portal-input"
                    value={newChapter.region}
                    onChange={e => setNewChapter({ ...newChapter, region: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Designated Contact Person *</label>
                  <input
                    type="text"
                    required
                    placeholder="Chapter Lead name"
                    className="portal-input"
                    value={newChapter.contactPerson}
                    onChange={e => setNewChapter({ ...newChapter, contactPerson: e.target.value })}
                  />
                </div>
              </div>
              <div className="portal-grid-2" style={{ gap: 14, marginBottom: 14 }}>
                <div className="form-group">
                  <label>Contact Email</label>
                  <input
                    type="email"
                    className="portal-input"
                    value={newChapter.contactEmail}
                    onChange={e => setNewChapter({ ...newChapter, contactEmail: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Meeting Schedule</label>
                  <input
                    type="text"
                    placeholder="e.g. Monthly last Saturday"
                    className="portal-input"
                    value={newChapter.meetingSchedule}
                    onChange={e => setNewChapter({ ...newChapter, meetingSchedule: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="portal-btn-secondary" onClick={() => setIsCreateChapterOpen(false)}>Cancel</button>
                <button type="submit" className="portal-btn-primary">Establish Chapter</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
