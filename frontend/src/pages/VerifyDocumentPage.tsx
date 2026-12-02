import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import api from '../lib/api';

interface VerifyResult {
  valid: boolean;
  reason?: string;
  documentType?: string;
  reference?: string;
  schoolName?: string;
  schoolCode?: string;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  studentName?: string | null;
  studentId?: string | null;
  className?: string | null;
  amount?: string | null;
  verifiedAt?: string;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  INVOICE: 'Official Fee Invoice',
  RECEIPT: 'Official Payment Receipt',
  REPORT_CARD: 'Academic Report Card',
  CERTIFICATE: 'Official School Certificate',
  LETTER_OF_DEMAND: 'Formal Letter of Demand',
  ID_CARD: 'Student / Staff ID Card'
};

export default function VerifyDocumentPage() {
  const [searchParams] = useSearchParams();
  const qs = searchParams.toString();
  const [loading, setLoading] = useState(Boolean(qs));
  const [result, setResult] = useState<VerifyResult | null>(
    qs ? null : { valid: false, reason: 'Missing document verification parameters.' }
  );

  useEffect(() => {
    if (!qs) return;
    let active = true;
    api.get(`/api/qr/verify-document?${qs}`)
      .then(res => { if (active) setResult(res.data); })
      .catch(err => {
        if (active) {
          setResult({
            valid: false,
            reason: err?.response?.data?.reason || 'Could not verify document authenticity.'
          });
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [qs]);

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ width: '100%', maxWidth: 520, background: '#ffffff', borderRadius: 20, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
        <div style={{ background: '#0f172a', color: '#ffffff', padding: '20px 26px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              ACADEX Cryptographic Verification
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.25rem', fontWeight: 800 }}>Document Authenticity Check</h1>
          </div>
          <i className="fas fa-shield-alt" style={{ fontSize: '1.8rem', color: '#38bdf8' }} />
        </div>

        <div style={{ padding: '26px' }}>
          {loading ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#64748b', fontWeight: 600 }}>
              <i className="fas fa-spinner fa-spin" style={{ marginRight: 8 }} />
              Verifying cryptographic signature...
            </div>
          ) : result?.valid ? (
            <>
              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 14, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
                <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#059669', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.3rem', flexShrink: 0 }}>
                  <i className="fas fa-check" />
                </div>
                <div>
                  <div style={{ fontWeight: 900, color: '#065f46', fontSize: '1rem' }}>AUTHENTIC DOCUMENT VERIFIED</div>
                  <div style={{ fontSize: '0.8rem', color: '#047857', marginTop: 2 }}>
                    Cryptographic signature matched and confirmed genuine.
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gap: 10, fontSize: '0.88rem' }}>
                {[
                  { label: 'Issuing Institution', value: `${result.schoolName} (${result.schoolCode})` },
                  { label: 'Document Type', value: DOC_TYPE_LABELS[result.documentType || ''] || result.documentType },
                  { label: 'Reference Number', value: result.reference, mono: true },
                  ...(result.studentName ? [{ label: 'Student Name', value: result.studentName }] : []),
                  ...(result.studentId ? [{ label: 'Student ID', value: result.studentId, mono: true }] : []),
                  ...(result.className ? [{ label: 'Class / Grade', value: result.className }] : []),
                  ...(result.amount ? [{ label: 'Document Amount', value: `$${result.amount}`, bold: true }] : []),
                  { label: 'Verified At', value: result.verifiedAt ? new Date(result.verifiedAt).toLocaleString() : 'Now' }
                ].map(row => (
                  <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 12px', background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                    <span style={{ color: '#64748b', fontWeight: 600 }}>{row.label}</span>
                    <span style={{ color: '#0f172a', fontWeight: row.bold ? 900 : 700, fontFamily: row.mono ? 'monospace' : 'inherit', textAlign: 'right' }}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 14, padding: '20px', textAlign: 'center' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#dc2626', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem', marginBottom: 12 }}>
                <i className="fas fa-times" />
              </div>
              <div style={{ fontWeight: 900, color: '#991b1b', fontSize: '1.05rem', marginBottom: 6 }}>
                VERIFICATION FAILED
              </div>
              <div style={{ fontSize: '0.86rem', color: '#b91c1c' }}>
                {result?.reason || 'This QR code is invalid or the document has been tampered with.'}
              </div>
            </div>
          )}

          <div style={{ marginTop: 22, textAlign: 'center' }}>
            <Link to="/" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#2563eb', textDecoration: 'none' }}>
              &larr; Return to ACADEX
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
