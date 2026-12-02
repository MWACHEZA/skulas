import crypto from 'crypto';
import QRCode from 'qrcode';

export interface DocumentQrParams {
  type: string;     // INVOICE | RECEIPT | REPORT_CARD | CERTIFICATE | LETTER_OF_DEMAND | ID_CARD
  ref: string;      // e.g. INV-2026-001, LOD-AXGOXN5P-000023-2026
  school: string;   // School code e.g. AX-GOXN5P
  student?: string; // Student ID e.g. STU-26000023
  amount?: string;  // Optional monetary amount e.g. 790.00
}

function getSigningSecret(): string {
  const secret = process.env.QR_SIGNING_SECRET || process.env.DOCUMENT_QR_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error('FATAL: QR_SIGNING_SECRET, DOCUMENT_QR_SECRET, or JWT_SECRET must be set (min 16 chars)');
  }
  return secret.trim();
}

/**
 * Returns the primary signing secret plus any rotated-out previous secrets
 * (`QR_SIGNING_SECRET_PREVIOUS` / `DOCUMENT_QR_SECRET_PREVIOUS`, comma-separated)
 * so previously printed receipts, report cards, and ID cards keep verifying after rotation.
 */
function getVerificationSecrets(): string[] {
  const secrets = [getSigningSecret()];
  const prevRaw = process.env.QR_SIGNING_SECRET_PREVIOUS || process.env.DOCUMENT_QR_SECRET_PREVIOUS || '';
  for (const s of prevRaw.split(',')) {
    const trimmed = s.trim();
    if (trimmed.length >= 16 && !secrets.includes(trimmed)) {
      secrets.push(trimmed);
    }
  }
  return secrets;
}

function canonicalString(p: DocumentQrParams): string {
  return [
    String(p.type || '').trim().toUpperCase(),
    String(p.ref || '').trim(),
    String(p.school || '').trim().toUpperCase(),
    String(p.student || '').trim(),
    String(p.amount || '').trim()
  ].join('|');
}

function signWithSecret(params: DocumentQrParams, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(canonicalString(params))
    .digest('hex')
    .slice(0, 20);
}

export function signDocumentQr(params: DocumentQrParams): string {
  return signWithSecret(params, getSigningSecret());
}

export function verifyDocumentQrSignature(params: DocumentQrParams, sig: string): boolean {
  if (!sig || typeof sig !== 'string') return false;
  const b = Buffer.from(sig.trim(), 'utf8');
  for (const secret of getVerificationSecrets()) {
    const expected = signWithSecret(params, secret);
    const a = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

export function buildDocumentVerifyUrl(params: DocumentQrParams, baseUrl?: string): string {
  const origin = (baseUrl || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const sig = signDocumentQr(params);
  const qs = new URLSearchParams({
    type: String(params.type || 'DOCUMENT').trim().toUpperCase(),
    ref: String(params.ref || '').trim(),
    school: String(params.school || '').trim().toUpperCase()
  });
  if (params.student) qs.set('student', String(params.student).trim());
  if (params.amount) qs.set('amount', String(params.amount).trim());
  qs.set('sig', sig);
  return `${origin}/verify-document?${qs.toString()}`;
}

export async function generateDocumentQrPng(params: DocumentQrParams, baseUrl?: string, width = 180): Promise<Buffer> {
  const url = buildDocumentVerifyUrl(params, baseUrl);
  return QRCode.toBuffer(url, {
    type: 'png',
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f172a', light: '#ffffff' }
  });
}

