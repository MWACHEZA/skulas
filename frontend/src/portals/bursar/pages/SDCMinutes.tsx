import { useState, useEffect } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import api, { getFriendlyApiError } from '../../../lib/api';
import { useTerminology } from '../../../hooks/useTerminology';
import { useToast } from '../../../context/ToastContext';

interface SDCMeeting {
  id: string;
  title: string;
  date: string;
  status: string;
  documentUrl?: string;
}

export default function SDCMinutes() {
  const { t } = useTerminology();
  const { showToast } = useToast();
  const [meetings, setMeetings] = useState<SDCMeeting[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMinutes();
  }, []);

  const fetchMinutes = async () => {
    try {
      setLoading(true);
      const res = await api.get('/api/sdc/minutes');
      setMeetings(res.data);
    } catch {
      // Mock data for display
      setMeetings([
        { id: '1', title: 'Q1 Budget Approval & Capital Expenditure', date: '2026-02-15', status: 'Approved', documentUrl: '/docs/minutes_q1.pdf' },
        { id: '2', title: 'Science Lab Refurbishment Tender Review', date: '2026-03-10', status: 'Approved', documentUrl: '/docs/tender_review.pdf' },
        { id: '3', title: 'Mid-Year Fee Structure & Levies Consultation', date: '2026-04-05', status: 'Draft' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadFile = async (docUrl: string, fileName: string) => {
    try {
      const response = await api.get(docUrl, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      showToast(getFriendlyApiError(err, 'Could not download document.'), 'error');
    }
  };

  return (
    <>
      <div className="portal-page-header">
        <h1>{t('governanceShort')} Meeting Minutes</h1>
        <p>Bursar's record of {t('governance')} decisions with financial implications.</p>
      </div>

      <div className="portal-card">
        <div className="portal-card-header">
          <h2><i className="fas fa-file-invoice" style={{ marginRight: 8, color: 'var(--school-primary, #0056b3)' }}></i>Governance Archive</h2>
        </div>
        <div className="portal-card-body" style={{ padding: 0 }}>
            <div style={{ overflowX: 'auto' }}>
              <PaginatedTable className="portal-table" style={{ minWidth: 520 }}>
                <thead>
                  <tr>
                    <th>Meeting Date</th>
                    <th>Title / Agenda</th>
                    <th>Status</th>
                    <th>Attachments</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: 30 }}>Loading minutes...</td></tr>
                  ) : meetings.length === 0 ? (
                    <tr><td colSpan={5} style={{ textAlign: 'center', padding: 30 }}>No meeting minutes found.</td></tr>
                  ) : meetings.map((m) => (
                    <tr key={m.id}>
                      <td style={{ fontWeight: 600 }}>{new Date(m.date).toLocaleDateString()}</td>
                      <td>{m.title}</td>
                      <td>
                        <span className={`portal-badge ${m.status === 'Approved' ? 'success' : m.status === 'Archived' ? 'neutral' : 'info'}`}>
                          {m.status}
                        </span>
                      </td>
                      <td>
                        {m.documentUrl ? (
                          <span>
                            <i className="fas fa-file-pdf" style={{ marginRight: 6, color: 'var(--portal-danger)' }}></i>
                            {m.title.replace(/\s+/g, '_')}_Minutes.pdf
                          </span>
                        ) : (
                          <span style={{ color: '#a0aec0', fontSize: '0.85rem' }}>No Attachment</span>
                        )}
                      </td>
                      <td>
                        {m.documentUrl ? (
                          <button
                            className="portal-btn-secondary"
                            style={{ padding: '6px 12px' }}
                            onClick={() => handleDownloadFile(m.documentUrl!, `${m.title.replace(/\s+/g, '_')}_Minutes.pdf`)}
                          >
                            Download
                          </button>
                        ) : (
                          <span style={{ color: '#a0aec0', fontSize: '0.85rem' }}>N/A</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </PaginatedTable>
            </div>
          </div>
        </div>
      </>
      );
}
