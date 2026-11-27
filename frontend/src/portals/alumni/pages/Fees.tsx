import { useState, useEffect } from 'react';
import { formatCurrency } from '../../../utils/formatters';
import { useToast } from '../../../context/ToastContext';
import api from '../../../lib/api';

export default function AlumniFees() {
  const { showToast } = useToast();
  const [customAmount, setCustomAmount] = useState('');
  const [selectedFund, setSelectedFund] = useState('Legacy Scholarship Endowment');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);
  const [myDonations, setMyDonations] = useState<any[]>([]);

  useEffect(() => {
    fetchDonations();
  }, []);

  const fetchDonations = async () => {
    try {
      const { data } = await api.get('/api/alumni/donations');
      setMyDonations(Array.isArray(data) ? data : []);
    } catch {
      // Non-blocking
    }
  };

  const handleDonate = async (amount: number) => {
    setLoading(true);
    try {
      const { data } = await api.post('/api/alumni/donations', {
        amount,
        fund: selectedFund,
        isAnonymous,
        paymentMethod: 'ONLINE'
      });
      showToast(`Donation of ${formatCurrency(data.amount)} processed successfully! Receipt: ${data.reference}`, 'success');
      setCustomAmount('');
      fetchDonations();
    } catch (error: any) {
      showToast(error.response?.data?.error || 'Failed to process donation', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadReceipt = (donation: any) => {
    showToast(`Downloading official endowment receipt for ${donation.reference}...`, 'info');
  };

  const totalGiven = myDonations.reduce((acc, d) => acc + (d.amount || 0), 0);

  return (
    <>
      <div className="portal-page-header">
        <h1>Giving & Endowment</h1>
        <p>Support your alma mater through contributions, capital projects, and the Legacy Scholarship Fund.</p>
      </div>

      <div className="portal-stats-grid" style={{ marginBottom: 20 }}>
        <div className="portal-stat-card">
          <div className="portal-stat-icon green"><i className="fas fa-hand-holding-heart" /></div>
          <div className="portal-stat-info">
            <h3>{formatCurrency(totalGiven)}</h3>
            <p>Your Total Giving</p>
          </div>
        </div>
        <div className="portal-stat-card">
          <div className="portal-stat-icon blue"><i className="fas fa-receipt" /></div>
          <div className="portal-stat-info">
            <h3>{myDonations.length}</h3>
            <p>Endowment Contributions</p>
          </div>
        </div>
      </div>

      <div className="portal-grid-2">
        {/* Donation Form */}
        <div className="portal-card">
          <div className="portal-card-header">
            <h2><i className="fas fa-donate" style={{ marginRight: 8, color: '#16a34a' }} /> Make a Contribution</h2>
          </div>
          <div className="portal-card-body">
            <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: 16 }}>
              Contributions are recorded into the institutional General Ledger under GL Account 5300 (Grants & Donations) and disbursed directly to targeted funds.
            </p>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Designated Fund / Initiative *</label>
              <select
                className="portal-input"
                value={selectedFund}
                onChange={e => setSelectedFund(e.target.value)}
              >
                <option value="Legacy Scholarship Endowment">Legacy Scholarship Endowment</option>
                <option value="STEM Lab & Science Equipment">STEM Lab & Science Equipment</option>
                <option value="Sports Complex & Pavilion">Sports Complex & Pavilion</option>
                <option value="School Library & Digital Books">School Library & Digital Books</option>
                <option value="Principal Discretionary Relief Fund">Principal Discretionary Relief Fund</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
              {[25, 50, 100, 250].map(a => (
                <button
                  key={a}
                  style={{ padding: '12px', background: '#f8faff', border: '2px solid #e2e8f0', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: '1rem', color: '#0284c7' }}
                  onClick={() => handleDonate(a)}
                  disabled={loading}
                >
                  {formatCurrency(a)}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
              <input
                type="number"
                min="1"
                placeholder="Custom Amount ($ USD)"
                className="portal-input"
                value={customAmount}
                onChange={e => setCustomAmount(e.target.value)}
              />
              <button
                className="portal-btn-primary"
                onClick={() => customAmount && handleDonate(Number(customAmount))}
                disabled={loading || !customAmount}
              >
                Donate
              </button>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', color: '#475569', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={e => setIsAnonymous(e.target.checked)}
              />
              Make this contribution anonymous on public leaderboards
            </label>
          </div>
        </div>

        {/* History Ledger */}
        <div className="portal-card">
          <div className="portal-card-header">
            <h2><i className="fas fa-history" style={{ marginRight: 8, color: '#0284c7' }} /> Contribution History</h2>
          </div>
          <div className="portal-card-body" style={{ padding: 0 }}>
            {myDonations.length === 0 ? (
              <div style={{ padding: 30, textAlign: 'center', color: '#64748b' }}>
                <p>No contributions recorded yet. Your support helps shape the future of the school.</p>
              </div>
            ) : (
              <div className="portal-table-container">
                <table className="portal-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Fund</th>
                      <th>Amount</th>
                      <th>Reference</th>
                      <th>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myDonations.map(d => (
                      <tr key={d.id}>
                        <td>{new Date(d.createdAt).toLocaleDateString()}</td>
                        <td style={{ fontSize: '0.82rem' }}>{d.fund}</td>
                        <td style={{ fontWeight: 700, color: '#16a34a' }}>{formatCurrency(d.amount)}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{d.reference}</td>
                        <td>
                          <button
                            className="portal-btn-sm neutral"
                            onClick={() => handleDownloadReceipt(d)}
                            title="Download Receipt"
                          >
                            <i className="fas fa-file-invoice" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
