import { useState, useEffect, useMemo } from 'react';
import { useToast } from '../../../context/ToastContext';
import { SearchInput, ExportButton } from '../../../components/shared';
import api from '../../../lib/api';

export default function AlumniNetworkDirectory() {
  const { showToast } = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedYear, setSelectedYear] = useState('All Years');
  const [alumni, setAlumni] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDirectory();
  }, []);

  const fetchDirectory = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/alumni/directory');
      setAlumni(Array.isArray(data) ? data : []);
    } catch {
      showToast('Failed to load alumni directory', 'error');
    } finally {
      setLoading(false);
    }
  };

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(alumni.map(a => a.graduationYear).filter(Boolean)));
    return ['All Years', ...years.sort((a, b) => b - a).map(String)];
  }, [alumni]);

  const filteredAlumni = useMemo(() => {
    return alumni.filter(a => {
      const term = searchTerm.toLowerCase();
      const matchSearch =
        !searchTerm ||
        (a.name || '').toLowerCase().includes(term) ||
        (a.employer || '').toLowerCase().includes(term) ||
        (a.jobTitle || '').toLowerCase().includes(term) ||
        (a.currentCity || '').toLowerCase().includes(term);

      const matchYear =
        selectedYear === 'All Years' ||
        String(a.graduationYear) === selectedYear;

      return matchSearch && matchYear;
    });
  }, [alumni, searchTerm, selectedYear]);

  return (
    <>
      <div className="portal-page-header">
        <h1>Global Alumni Directory</h1>
        <p>Explore verified alumni who have consented to appear in the school network. Details are filtered by member privacy preferences.</p>
      </div>

      <div style={{ marginBottom: 20, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 260, maxWidth: 450 }}>
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search verified alumni by name, city, employer..."
          />
        </div>
        <select
          className="portal-input"
          value={selectedYear}
          onChange={e => setSelectedYear(e.target.value)}
          style={{ width: 140, padding: '8px 12px' }}
        >
          {availableYears.map(yr => (
            <option key={yr} value={yr}>{yr === 'All Years' ? 'All Classes' : `Class of ${yr}`}</option>
          ))}
        </select>
        <ExportButton
          data={filteredAlumni.map(a => ({
            'Name': a.name,
            'Class of': a.graduationYear || 'Protected',
            'House': a.house || '-',
            'Occupation': a.jobTitle || a.employer || '-',
            'City': a.currentCity || '-',
            'Email': a.email || 'Protected',
            'Phone': a.phone || 'Protected'
          }))}
          columns={[
            { header: 'Alumnus Name', key: 'Name', width: 24 },
            { header: 'Class of', key: 'Class of', width: 14 },
            { header: 'House', key: 'House', width: 14 },
            { header: 'Occupation', key: 'Occupation', width: 22 },
            { header: 'City', key: 'City', width: 18 },
            { header: 'Email', key: 'Email', width: 24 }
          ]}
          filename="alumni-network-directory"
          title="Consented Alumni Network Directory"
          subtitle={`Total Members: ${filteredAlumni.length}`}
        />
      </div>

      {loading ? (
        <div className="portal-card" style={{ padding: 60, textAlign: 'center' }}>
          <i className="fas fa-spinner fa-spin fa-2x" style={{ color: '#0284c7', marginBottom: 16 }} />
          <p>Loading alumni directory...</p>
        </div>
      ) : filteredAlumni.length === 0 ? (
        <div className="portal-card" style={{ padding: 60, textAlign: 'center', color: '#64748b' }}>
          <i className="fas fa-user-friends fa-3x" style={{ color: '#cbd5e1', marginBottom: 16 }} />
          <h3>No alumni found</h3>
          <p>No verified alumni matching "{searchTerm}" have opted into public directory listing.</p>
        </div>
      ) : (
        <div className="portal-grid-2">
          {filteredAlumni.map(a => (
            <div key={a.id} className="portal-card" style={{ marginBottom: 0 }}>
              <div className="portal-card-body" style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <div style={{
                  width: 56,
                  height: 56,
                  borderRadius: 12,
                  background: '#f0f4f8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.25rem',
                  color: '#0284c7',
                  fontWeight: 700,
                  flexShrink: 0
                }}>
                  {a.name ? a.name.charAt(0).toUpperCase() : 'A'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>{a.name}</h4>
                    {a.graduationYear && (
                      <span className="portal-badge primary" style={{ fontSize: '0.72rem' }}>
                        Class of {a.graduationYear}
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: 4 }}>
                    {a.jobTitle || a.employer ? (
                      <div><i className="fas fa-briefcase" style={{ width: 16, color: '#64748b' }} /> {a.jobTitle ? `${a.jobTitle}${a.employer ? ` at ${a.employer}` : ''}` : a.employer}</div>
                    ) : null}
                    {a.currentCity && (
                      <div style={{ marginTop: 2 }}><i className="fas fa-map-marker-alt" style={{ width: 16, color: '#64748b' }} /> {a.currentCity}{a.currentCountry ? `, ${a.currentCountry}` : ''}</div>
                    )}
                    {a.house && (
                      <div style={{ marginTop: 2 }}><i className="fas fa-shield-alt" style={{ width: 16, color: '#64748b' }} /> {a.house} House</div>
                    )}
                  </div>

                  {(a.email || a.phone) && (
                    <div style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: '0.75rem' }}>
                      {a.email && (
                        <a href={`mailto:${a.email}`} style={{ color: '#0284c7', textDecoration: 'none' }}>
                          <i className="fas fa-envelope" style={{ marginRight: 4 }} /> Contact
                        </a>
                      )}
                      {a.phone && (
                        <a href={`tel:${a.phone}`} style={{ color: '#16a34a', textDecoration: 'none' }}>
                          <i className="fas fa-phone" style={{ marginRight: 4 }} /> Call
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
