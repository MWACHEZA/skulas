import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import ChartOfAccountsPage from '../../shared/pages/ChartOfAccountsPage';
import api from '../../../lib/api';
import {
  RefreshCw,
  RotateCcw,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import { toast } from '../../../context/ToastContext';
import { SearchInput, ExportButton, Pagination } from '../../../components/shared';
import type { ExportColumn } from '../../../utils/exportService';

interface LedgerEntry {
  id: string;
  journalEntryId?: string;
  date: string;
  entryNumber: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  description?: string;
  sourceType?: string;
  debit: number;
  credit: number;
  currency?: string;
  isReversed?: boolean;
}

interface CoaAccount {
  id: string;
  code: string;
  name: string;
  type?: string;
}

interface GeneralLedgerPageProps {
  readOnly?: boolean;
}

export default function GeneralLedgerPage({ readOnly = false }: GeneralLedgerPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeGlTab = searchParams.get('tab') === 'coa' ? 'coa' : 'ledger';
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<CoaAccount[]>([]);

  // Filters
  const [accountId, setAccountId] = useState('');
  const [sourceType, setSourceType] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fromDate, setFromDate] = useState(`${new Date().getFullYear()}-01-01`);
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalDebit, setTotalDebit] = useState(0);
  const [totalCredit, setTotalCredit] = useState(0);

  // Reversal Modal
  const [reversingEntry, setReversingEntry] = useState<LedgerEntry | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [isReversing, setIsReversing] = useState(false);

  const fetchAccounts = async () => {
    try {
      const res = await api.get('/api/accounts/coa');
      setAccounts(res.data || []);
    } catch (e) {
      console.error('Failed to load accounts', e);
    }
  };

  const fetchLedger = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (accountId) params.append('accountId', accountId);
      if (sourceType) params.append('sourceType', sourceType);
      if (debouncedSearch) params.append('search', debouncedSearch);
      if (fromDate) params.append('from', fromDate);
      if (toDate) params.append('to', toDate);
      params.append('page', String(page));
      params.append('limit', '50');

      const res = await api.get(`/api/accounts/gl?${params.toString()}`);
      setEntries(res.data.entries || []);
      setTotal(res.data.total || 0);
      setTotalDebit(res.data.totalDebit || 0);
      setTotalCredit(res.data.totalCredit || 0);
    } catch {
      toast.error('Failed to fetch general ledger');
    } finally {
      setLoading(false);
    }
  }, [accountId, sourceType, debouncedSearch, fromDate, toDate, page]);

  useEffect(() => {
    fetchAccounts();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchLedger();
  };

  const handleReverse = async () => {
    if (!reversingEntry) return;
    if (!reversalReason.trim()) {
      toast.error('Please enter a reason for reversing this journal entry');
      return;
    }

    try {
      setIsReversing(true);
      const entryId = reversingEntry.journalEntryId || reversingEntry.id;
      await api.post(`/api/accounts/journal/${entryId}/reverse`, {
        reason: reversalReason
      });
      toast.success(`Entry ${reversingEntry.entryNumber} reversed successfully!`);
      setReversingEntry(null);
      setReversalReason('');
      fetchLedger();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      toast.error(apiErr.response?.data?.error || 'Failed to reverse entry');
    } finally {
      setIsReversing(false);
    }
  };

  const ledgerExportColumns: ExportColumn[] = [
    { header: 'Date', formatter: e => new Date(e.date).toLocaleDateString() },
    { header: 'Entry #', key: 'entryNumber' },
    { header: 'Account Code', key: 'accountCode' },
    { header: 'Account Name', key: 'accountName' },
    { header: 'Type', key: 'accountType' },
    { header: 'Description', key: 'description' },
    { header: 'Source', key: 'sourceType' },
    { header: 'Debit ($)', formatter: e => (e.debit || 0).toLocaleString(undefined, { minimumFractionDigits: 2 }) },
    { header: 'Credit ($)', formatter: e => (e.credit || 0).toLocaleString(undefined, { minimumFractionDigits: 2 }) },
    { header: 'Currency', formatter: e => e.currency || 'USD' },
  ];

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      <div style={{ display: 'flex', gap: 8, borderBottom: '2px solid #e2e8f0', marginBottom: 20 }}>
        <button
          type="button"
          onClick={() => setSearchParams({})}
          style={{
            padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer',
            fontWeight: activeGlTab === 'ledger' ? 700 : 500,
            color: activeGlTab === 'ledger' ? '#2563eb' : '#64748b',
            borderBottom: activeGlTab === 'ledger' ? '3px solid #2563eb' : '3px solid transparent',
            marginBottom: -2, fontSize: '0.9rem'
          }}
        >
          General Ledger &amp; Journal Entries
        </button>
        <button
          type="button"
          onClick={() => setSearchParams({ tab: 'coa' })}
          style={{
            padding: '10px 16px', border: 'none', background: 'none', cursor: 'pointer',
            fontWeight: activeGlTab === 'coa' ? 700 : 500,
            color: activeGlTab === 'coa' ? '#2563eb' : '#64748b',
            borderBottom: activeGlTab === 'coa' ? '3px solid #2563eb' : '3px solid transparent',
            marginBottom: -2, fontSize: '0.9rem'
          }}
        >
          Chart of Accounts (COA)
        </button>
      </div>
      {activeGlTab === 'coa' ? <ChartOfAccountsPage /> : <>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 'bold', margin: 0, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '10px' }}>
              General Ledger (GL)
              {readOnly && (
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569', background: '#f1f5f9', border: '1px solid #cbd5e1', padding: '2px 8px', borderRadius: 6 }}>
                  Read-Only Audit View
                </span>
              )}
            </h1>
            <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: '14px' }}>
              {readOnly
                ? 'Institutional General Ledger transaction audit viewer for Administrative governance'
                : 'Complete immutable transaction audit trail across all Chart of Accounts'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            <ExportButton
              filename="general_ledger_audit"
              title="General Ledger (GL) Transaction Report"
              subtitle={`Period: ${fromDate} to ${toDate}   |   Total Debit: $${totalDebit.toFixed(2)}   |   Total Credit: $${totalCredit.toFixed(2)}`}
              columns={ledgerExportColumns}
              data={entries}
              orientation="landscape"
            />
            <button
              onClick={() => fetchLedger()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                borderRadius: '6px',
                border: '1px solid #2563eb',
                backgroundColor: '#2563eb',
                color: '#fff',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh Ledger
            </button>
          </div>
        </div>

        {/* Summary Stats Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '24px' }}>
          <div style={{ backgroundColor: '#fff', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>TOTAL POSTED DEBITS (DR)</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>
              ${totalDebit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>

          <div style={{ backgroundColor: '#fff', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>TOTAL POSTED CREDITS (CR)</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>
              ${totalCredit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>

          <div style={{ backgroundColor: '#fff', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>TRANSACTION INTEGRITY</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', fontSize: '15px', fontWeight: 700, color: Math.abs(totalDebit - totalCredit) < 0.05 ? '#16a34a' : '#dc2626' }}>
              {Math.abs(totalDebit - totalCredit) < 0.05 ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              {Math.abs(totalDebit - totalCredit) < 0.05 ? 'Balanced (Zero-Sum)' : `Variance: $${Math.abs(totalDebit - totalCredit).toFixed(2)}`}
            </div>
          </div>

          <div style={{ backgroundColor: '#fff', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>TOTAL JOURNAL LINES</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: '#2563eb', marginTop: '4px' }}>
              {total.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Filter Toolbar */}
        <form onSubmit={handleSearchSubmit} style={{ backgroundColor: '#fff', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '20px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Search */}
          <div style={{ minWidth: '220px', flex: 1 }}>
            <SearchInput
              placeholder="Search entry # or description..."
              value={search}
              onChange={setSearch}
              loading={loading}
            />
          </div>

          {/* Account Filter */}
          <select
            value={accountId}
            onChange={e => { setAccountId(e.target.value); setPage(1); }}
            style={{ padding: '7px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', minWidth: '180px' }}
          >
            <option value="">All Accounts</option>
            {accounts.map(a => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.name}
              </option>
            ))}
          </select>

          {/* Source Type Filter */}
          <select
            value={sourceType}
            onChange={e => { setSourceType(e.target.value); setPage(1); }}
            style={{ padding: '7px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
          >
            <option value="">All Source Modules</option>
            <option value="fees">Fees & Invoices</option>
            <option value="tuckshop">Tuckshop</option>
            <option value="payroll">Payroll</option>
            <option value="procurement">Procurement</option>
            <option value="income">Direct Income</option>
            <option value="expense">Direct Expense</option>
            <option value="manual_journal">Manual Journal</option>
            <option value="year_end_close">Year-End Close</option>
          </select>

          {/* Date Range */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <input
              type="date"
              value={fromDate}
              onChange={e => { setFromDate(e.target.value); setPage(1); }}
              style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
            />
            <span style={{ color: '#94a3b8' }}>to</span>
            <input
              type="date"
              value={toDate}
              onChange={e => { setToDate(e.target.value); setPage(1); }}
              style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px' }}
            />
          </div>

          <button
            type="submit"
            style={{
              padding: '7px 16px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: '#0f172a',
              color: '#fff',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Apply Filters
          </button>
        </form>

        {/* Ledger Table */}
        <div style={{ backgroundColor: '#fff', borderRadius: '8px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
          {loading ? (
            <div style={{ padding: '50px', textAlign: 'center', color: '#64748b' }}>Loading general ledger entries...</div>
          ) : entries.length === 0 ? (
            <div style={{ padding: '50px', textAlign: 'center', color: '#64748b' }}>No transactions found matching criteria.</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                  <th style={{ padding: '12px 14px' }}>Date</th>
                  <th style={{ padding: '12px 14px' }}>Entry #</th>
                  <th style={{ padding: '12px 14px' }}>Account</th>
                  <th style={{ padding: '12px 14px' }}>Description</th>
                  <th style={{ padding: '12px 14px' }}>Module</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Debit (DR)</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Credit (CR)</th>
                  {!readOnly && <th style={{ padding: '12px 14px', textAlign: 'center' }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {entries.map((e, idx) => {
                  const isFirstOfEntry = idx === 0 || entries[idx - 1]?.entryNumber !== e.entryNumber;
                  const isNextSameEntry = idx < entries.length - 1 && entries[idx + 1]?.entryNumber === e.entryNumber;
                  return (
                    <tr
                      key={e.id || idx}
                      style={{
                        borderTop: isFirstOfEntry && idx > 0 ? '2px solid #cbd5e1' : undefined,
                        borderBottom: isNextSameEntry ? '1px dashed #f1f5f9' : '1px solid #e2e8f0',
                        backgroundColor: isFirstOfEntry ? '#ffffff' : '#fcfdff'
                      }}
                    >
                      <td style={{ padding: '10px 14px', color: isFirstOfEntry ? '#334155' : '#94a3b8', fontWeight: isFirstOfEntry ? 600 : 400, whiteSpace: 'nowrap' }}>
                        {isFirstOfEntry ? new Date(e.date).toLocaleDateString() : ''}
                      </td>
                      <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontWeight: isFirstOfEntry ? 700 : 500, color: isFirstOfEntry ? '#0f172a' : '#94a3b8' }}>
                        {isFirstOfEntry ? e.entryNumber : '↳'}
                      </td>
                      <td style={{ padding: '10px 14px', paddingLeft: isFirstOfEntry ? '14px' : '26px' }}>
                        <strong style={{ fontFamily: 'monospace', color: e.debit > 0 ? '#1e40af' : '#047857' }}>{e.accountCode}</strong> — {e.accountName}
                      </td>
                      <td style={{ padding: '10px 14px', color: isFirstOfEntry ? '#0f172a' : '#475569', fontWeight: isFirstOfEntry ? 600 : 400 }}>
                        {!isFirstOfEntry && <span style={{ color: '#94a3b8', marginRight: 6 }}>↳</span>}
                        {e.description}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        {isFirstOfEntry && (
                          <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', backgroundColor: '#f1f5f9', color: '#475569' }}>
                            {e.sourceType}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px', textAlign: 'right', fontFamily: 'monospace', fontWeight: e.debit > 0 ? 700 : 400, color: e.debit > 0 ? '#0f172a' : '#94a3b8' }}>
                        {e.debit > 0 ? `${Number(e.debit).toFixed(2)}` : '—'}
                      </td>
                      <td style={{ padding: '10px 14px', textAlign: 'right', fontFamily: 'monospace', fontWeight: e.credit > 0 ? 600 : 400, color: e.credit > 0 ? '#047857' : '#94a3b8' }}>
                        {e.credit > 0 ? `${Number(e.credit).toFixed(2)}` : '—'}
                      </td>
                      {!readOnly && (
                        <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                          {isFirstOfEntry && (
                            <button
                              onClick={() => setReversingEntry(e)}
                              title="Post Reversal Entry"
                              style={{
                                padding: '4px 8px',
                                borderRadius: '4px',
                                border: '1px solid #e2e8f0',
                                backgroundColor: '#fff',
                                cursor: 'pointer',
                                color: '#b91c1c',
                                fontSize: '11px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <RotateCcw size={12} /> Reverse
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {/* Pagination Footer */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', fontSize: '13px', color: '#64748b' }}>
            <Pagination currentPage={page} totalItems={total} pageSize={50} onPageChange={setPage} itemLabel="transactions" />
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                style={{ padding: '6px 12px', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#fff', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}
              >
                Previous
              </button>
              <button
                disabled={page * 50 >= total}
                onClick={() => setPage(p => p + 1)}
                style={{ padding: '6px 12px', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#fff', cursor: page * 50 >= total ? 'not-allowed' : 'pointer' }}
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {/* Reversal Confirmation Modal */}
        {reversingEntry && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(0,0,0,0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1000
            }}
          >
            <div style={{ backgroundColor: '#fff', borderRadius: '10px', padding: '24px', width: '460px', maxWidth: '90%' }}>
              <h3 style={{ margin: '0 0 12px', color: '#0f172a', fontSize: '18px' }}>
                Reverse Journal Entry: {reversingEntry.entryNumber}
              </h3>
              <p style={{ margin: '0 0 16px', color: '#64748b', fontSize: '13px' }}>
                Double-entry accounting principles prohibit modifying posted transactions. A reversing entry swapping Debits and Credits will be posted to the ledger with an audit trail.
              </p>

              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                Reason for Reversal:
              </label>
              <textarea
                rows={3}
                value={reversalReason}
                onChange={e => setReversalReason(e.target.value)}
                placeholder="e.g. Correcting billing amount / Duplicate receipt entry..."
                style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', marginBottom: '20px' }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setReversingEntry(null)}
                  style={{ padding: '8px 16px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#fff', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReverse}
                  disabled={isReversing}
                  style={{ padding: '8px 16px', borderRadius: '6px', border: 'none', backgroundColor: '#dc2626', color: '#fff', fontWeight: 600, cursor: isReversing ? 'not-allowed' : 'pointer' }}
                >
                  {isReversing ? 'Posting Reversal...' : 'Confirm Reversal'}
                </button>
              </div>
            </div>
          </div>
        )}
      </>}
    </div>
  );
}
