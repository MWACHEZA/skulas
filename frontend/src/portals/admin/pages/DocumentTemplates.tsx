import React, { useState, useEffect, useCallback } from 'react';
import { PaginatedTable } from '../../../components/shared/Pagination';
import api, { BASE_URL } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { useTerminology } from '../../../hooks/useTerminology';
import { IdCardCanvas } from '../../../components/shared/IdCardCanvas';
import {
  type IdCardLayoutConfig,
  DEFAULT_ID_CARD_LAYOUT,
  mergeIdCardLayout,
  FRONT_ELEMENT_META,
  BACK_ELEMENT_META,
  type FrontElementKey,
  type BackElementKey,
} from '../../../components/shared/idCardLayout';
import { DraggableDocCanvas, DocLayoutSidebar } from '../../../components/shared/DragDropDocDesigner';
import {
  type DocTypeKey,
  type DocLayoutConfig,
  type DocLayoutsMap,
  DEFAULT_DOC_LAYOUTS,
  mergeDocLayouts,
} from '../../../components/shared/docLayoutConfig';

// ─── Types ────────────────────────────────────────────────────────────────────
interface SchoolClass { id: string; name: string; level: string; }

interface SchoolInfo {
  name: string; address: string; phone: string; email: string;
  website: string; logo: string | null; motto: string;
  primaryColor: string; accentColor: string;
  taxNumber?: string; receiptHeader?: string; receiptFooter?: string;
}

interface StudentPreview {
  id: string; name: string; studentId: string;
  gender: string; dob: string | null;
  class: string; classLevel: string; photo: string | null;
}

interface StudentListItem {
  id: string; name: string; studentId: string; class: { name: string; level: string } | null;
  photo: string | null;
}

interface CardBackProps {
  school: SchoolInfo | null;
  logoUrl?: string;
}

interface CardFrontProps {
  school: SchoolInfo | null;
  student: StudentPreview | null;
  photoUrl?: string;
  logoUrl?: string;
  classTerm?: string;
  studentIdTerm?: string;
}

interface BuiltinTemplateItem {
  id: string;
  name: string;
  color: string;
  accent: string;
  icon: string;
  layout?: string;
}

interface TemplateConfig {
  primaryColor?: string;
  secondaryColor?: string;
  showAttendance?: boolean;
  showRanking?: boolean;
  footerText?: string;
  showStamp?: boolean;
  showLogo?: boolean;
  showStudentPhoto?: boolean;
  enableQR?: boolean;
  receiptPrefix?: string;
  certTitle?: string;
  invoiceDesign?: string;
  consultationDesign?: string;
  consultationLogo?: string;
  paperDesign?: string;
  receiptDesign?: string;
  paperLogo?: string;
  paperSignature?: string;
  [key: string]: unknown;
}

interface DocumentTemplateState {
  config: TemplateConfig;
  signatureUrl?: string | null;
  [key: string]: unknown;
}

// ─── Utils ──────────────────────────────────────────────────────────────────────
const resolveImgUrl = (url: string | null) => {
  if (!url) return undefined;
  if (url.startsWith('http') || url.startsWith('data:')) return url;

  // Already a full API path — HttpOnly cookie authenticates the request automatically
  if (url.startsWith('/api')) {
    return BASE_URL && url.startsWith('/') ? `${BASE_URL}${url}` : url;
  }

  // Raw storage path (e.g. "AX-SEMINARY/global/academic/branding/template-xxx.jpg" or "logo-xxx.jpg")
  // Extract school code from the path and use the public /media/ route so <img> tags
  // can load without needing Auth headers (branding assets are not private documents).
  const parts = url.split('/');
  let schoolCode = parts[0];
  let rest = parts.slice(1).join('/');
  if (!rest) {
    let currentSchoolCode = '';
    try {
      const u = JSON.parse(localStorage.getItem('acadex_user') || localStorage.getItem('user') || '{}');
      currentSchoolCode = u.schoolCode || u.school?.code || '';
    } catch { /* ignore */ }
    if (currentSchoolCode) {
      rest = schoolCode;
      schoolCode = currentSchoolCode;
    }
  }
  const base = BASE_URL || '';
  return `${base}/api/storage/media/${schoolCode}/${rest}`;
};

// ─── Builtin templates catalog ────────────────────────────────────────────────
const BUILTIN_TEMPLATES: BuiltinTemplateItem[] = [
  // ── Premium full-layout templates ──
  { id: 'university-pro', name: 'University Pro',  color: '#0284c7', accent: '#0c4a6e', icon: 'fa-university', layout: 'university-pro' },
  { id: 'corporate-dark', name: 'Corporate Dark',  color: '#0f172a', accent: '#f59e0b', icon: 'fa-building',   layout: 'corporate-dark' },
  { id: 'emerald-fresh',  name: 'Emerald Fresh',   color: '#059669', accent: '#ecfdf5', icon: 'fa-leaf',       layout: 'emerald-fresh'  },
  // ── Color theme templates ──
  { id: 'classic-blue',   name: 'Classic Blue',    color: '#1e40af', accent: '#dbeafe', icon: 'fa-id-card' },
  { id: 'modern-dark',    name: 'Modern Dark',     color: '#0f172a', accent: '#fbbf24', icon: 'fa-address-card' },
  { id: 'green-fresh',    name: 'Fresh Green',     color: '#065f46', accent: '#d1fae5', icon: 'fa-user-graduate' },
  { id: 'maroon-classic', name: 'Maroon Prestige', color: '#7c2d12', accent: '#fef3c7', icon: 'fa-shield-alt' },
  { id: 'minimal-white',  name: 'Minimal White',   color: '#1e293b', accent: '#f1f5f9', icon: 'fa-credit-card' },
  { id: 'purple-tech',    name: 'Tech Purple',     color: '#4c1d95', accent: '#ede9fe', icon: 'fa-qrcode' },
];

// ─── Premium Layout: University Pro ──────────────────────────────────────────
function UniversityProFront({ school, student, photoUrl, logoUrl, classTerm, studentIdTerm }: CardFrontProps) {
  const primary = '#0284c7', dark = '#0c4a6e', teal = '#06b6d4';
  const dob = student?.dob ? new Date(student.dob).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase() : '—';
  return (
    <div style={{ width: '100%', height: '100%', background: 'linear-gradient(140deg,#f0f8ff 0%,#e8f5f9 100%)', position: 'relative', overflow: 'hidden', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <svg style={{ position: 'absolute', bottom: 0, left: 0, width: 130, height: 100 }} viewBox="0 0 130 100" preserveAspectRatio="none">
        <polygon points="0,100 130,100 0,10" fill={primary} opacity="0.95"/>
        <polygon points="40,100 130,100 130,40" fill={teal} opacity="0.85"/>
      </svg>
      <svg style={{ position: 'absolute', bottom: 28, right: 12, width: 58, height: 58 }} viewBox="0 0 58 58">
        <circle cx="22" cy="22" r="18" fill="none" stroke={teal} strokeWidth="3"/>
        <circle cx="36" cy="36" r="16" fill="none" stroke={primary} strokeWidth="2.5"/>
      </svg>
      <div style={{ position: 'absolute', top: 10, left: 14, color: primary, fontWeight: 900, fontSize: '1.05rem', letterSpacing: '0.03em', textTransform: 'uppercase' }}>STUDENT ID CARD</div>
      <div style={{ position: 'absolute', top: 0, right: 0, width: 78, background: dark, padding: '8px 8px 10px', textAlign: 'center' }}>
        {logoUrl ? <img src={logoUrl} alt="" style={{ width: 30, height: 30, objectFit: 'contain', borderRadius: 4 }} />
          : <div style={{ width: 30, height: 30, background: 'rgba(255,255,255,0.15)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}><i className="fas fa-shield-alt" style={{ color: '#fff', fontSize: 14 }} /></div>}
        <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.46rem', marginTop: 4, textTransform: 'uppercase', letterSpacing: '0.04em', lineHeight: 1.4, wordBreak: 'break-word' }}>{school?.name || 'School Name'}</div>
      </div>
      <div style={{ position: 'absolute', left: 12, top: 32, width: 90, height: 90, borderRadius: '50%', border: `4px solid ${primary}`, overflow: 'hidden', background: '#dde8f0', boxShadow: `0 4px 14px ${primary}40` }}>
        {photoUrl ? <img src={photoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7cb9e0', fontSize: 36 }}><i className="fas fa-user" /></div>}
      </div>
      <div style={{ position: 'absolute', left: 116, top: 30, right: 6 }}>
        {[{ label: 'NAME', value: student?.name || 'Student Name' },
          { label: studentIdTerm?.toUpperCase() || 'STUDENT ID', value: student?.studentId || 'STU-000001' },
          { label: classTerm?.toUpperCase() || 'CLASS', value: `${student?.class || '—'}${student?.classLevel ? ` · ${student.classLevel}` : ''}` },
          { label: 'DATE OF BIRTH', value: dob },
        ].map((f, i) => (
          <div key={i} style={{ marginBottom: 9 }}>
            <div style={{ color: primary, fontWeight: 800, fontSize: '0.5rem', letterSpacing: '0.07em', textTransform: 'uppercase' }}>{f.label}:</div>
            <div style={{ color: '#1e293b', fontSize: '0.6rem', fontWeight: 600, marginTop: 1, borderBottom: `1px solid ${primary}40`, paddingBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.value}</div>
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', bottom: 12, left: '35%', right: '22%', textAlign: 'center', zIndex: 2 }}>
        <div style={{ display: 'flex', gap: 1, justifyContent: 'center', alignItems: 'flex-end' }}>
          {Array.from({ length: 30 }, (_, i) => <div key={i} style={{ width: i % 3 === 0 ? 2.5 : 1.5, height: i % 5 === 0 ? 18 : 12, background: '#1e293b' }} />)}
        </div>
        <div style={{ fontSize: '0.42rem', color: '#64748b', marginTop: 2 }}>{student?.studentId || '0000000000'}</div>
      </div>
      <div style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 10 }}>
        <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.42rem', fontWeight: 700, textTransform: 'uppercase' }}>VALID UNTIL:</div>
        <div style={{ color: '#fff', fontSize: '0.52rem', fontWeight: 900 }}>DECEMBER {new Date().getFullYear() + 1}</div>
      </div>
    </div>
  );
}
function UniversityProBack({ school }: CardBackProps) {
  const primary = '#0284c7', dark = '#0c4a6e', teal = '#06b6d4';
  return (
    <div style={{ width: '100%', height: '100%', background: 'linear-gradient(140deg,#f0f8ff 0%,#e8f5f9 100%)', position: 'relative', overflow: 'hidden', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <svg style={{ position: 'absolute', top: 0, right: 0, width: 130, height: 110 }} viewBox="0 0 130 110" preserveAspectRatio="none">
        <polygon points="130,0 0,0 130,90" fill={dark} opacity="0.95"/>
        <polygon points="130,0 50,0 130,55" fill={teal} opacity="0.8"/>
      </svg>
      <svg style={{ position: 'absolute', bottom: 14, left: 16, width: 60, height: 60 }} viewBox="0 0 60 60">
        <circle cx="22" cy="38" r="18" fill="none" stroke={teal} strokeWidth="2.5"/>
        <circle cx="38" cy="24" r="14" fill="none" stroke={primary} strokeWidth="2"/>
      </svg>
      <div style={{ position: 'absolute', top: 16, left: 16, right: 90 }}>
        {school?.address && (<div style={{ marginBottom: 12 }}>
          <div style={{ color: primary, fontWeight: 800, fontSize: '0.58rem', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 3 }}>INSTITUTION ADDRESS:</div>
          <div style={{ fontSize: '0.57rem', color: '#334155', lineHeight: 1.5, borderBottom: `1px solid ${primary}30`, paddingBottom: 5 }}>{school.address}</div>
        </div>)}
        <div style={{ marginBottom: 12 }}>
          <div style={{ color: primary, fontWeight: 800, fontSize: '0.58rem', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 3 }}>CONTACT:</div>
          <div style={{ fontSize: '0.56rem', color: '#334155', lineHeight: 1.6 }}>
            {school?.phone && <div>PHONE: {school.phone}</div>}
            {school?.email && <div>EMAIL: {school.email}</div>}
          </div>
        </div>
        {school?.motto && (<div>
          <div style={{ color: primary, fontWeight: 800, fontSize: '0.58rem', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 3 }}>MOTTO:</div>
          <div style={{ fontSize: '0.57rem', color: '#334155', fontStyle: 'italic', borderBottom: `1px solid ${primary}30`, paddingBottom: 4 }}>"{school.motto}"</div>
        </div>)}
        {school?.website && (<div style={{ position: 'absolute', bottom: 0, right: -70, textAlign: 'right' }}>
          <div style={{ color: primary, fontWeight: 800, fontSize: '0.58rem', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 3 }}>WEBSITE:</div>
          <div style={{ fontSize: '0.56rem', color: '#334155', borderBottom: `1px solid ${primary}30`, paddingBottom: 3 }}>{school.website.toUpperCase()}</div>
        </div>)}
      </div>
    </div>
  );
}

// ─── Premium Layout: Corporate Dark ──────────────────────────────────────────
function CorporateDarkFront({ school, student, photoUrl, logoUrl, classTerm, studentIdTerm }: CardFrontProps) {
  const gold = '#f59e0b', dark = '#0f172a', mid = '#1e293b';
  const dob = student?.dob ? new Date(student.dob).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase() : '—';
  return (
    <div style={{ width: '100%', height: '100%', background: dark, position: 'relative', overflow: 'hidden', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg,${gold},#fcd34d,${gold})` }} />
      <div style={{ position: 'absolute', left: 0, top: 4, bottom: 0, width: 115, background: mid }}>
        <div style={{ width: 78, height: 92, margin: '16px auto 0', borderRadius: 8, overflow: 'hidden', border: `2px solid ${gold}`, background: '#334155' }}>
          {photoUrl ? <img src={photoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: 30 }}><i className="fas fa-user" /></div>}
        </div>
        <div style={{ textAlign: 'center', marginTop: 10, padding: '0 8px' }}>
          {logoUrl && <img src={logoUrl} alt="" style={{ width: 24, height: 24, objectFit: 'contain', marginBottom: 4 }} />}
          <div style={{ color: gold, fontWeight: 800, fontSize: '0.46rem', textTransform: 'uppercase', letterSpacing: '0.05em', lineHeight: 1.4 }}>{school?.name || 'School Name'}</div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 125, top: 14, right: 12, bottom: 12 }}>
        <div style={{ color: gold, fontWeight: 900, fontSize: '0.75rem', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 2 }}>STUDENT</div>
        <div style={{ color: '#fff', fontWeight: 900, fontSize: '0.75rem', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 12, borderBottom: `1px solid ${gold}50`, paddingBottom: 8 }}>ID CARD</div>
        {[{ label: 'NAME', value: student?.name || 'Student Name' },
          { label: studentIdTerm?.toUpperCase() || 'ID', value: student?.studentId || 'STU-000001' },
          { label: classTerm?.toUpperCase() || 'CLASS', value: `${student?.class || '—'}${student?.classLevel ? ` · ${student.classLevel}` : ''}` },
          { label: 'DATE OF BIRTH', value: dob },
        ].map((f, i) => (
          <div key={i} style={{ marginBottom: 8 }}>
            <div style={{ color: gold, fontWeight: 700, fontSize: '0.46rem', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{f.label}</div>
            <div style={{ color: '#e2e8f0', fontSize: '0.6rem', fontWeight: 600, marginTop: 1, borderBottom: 'solid 1px rgba(255,255,255,0.1)', paddingBottom: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.value}</div>
          </div>
        ))}
        <div style={{ position: 'absolute', bottom: 0, right: 0 }}>
          <svg width="40" height="40" viewBox="0 0 40 40"><polygon points="40,0 40,40 0,40" fill={gold} opacity="0.15"/><polygon points="40,14 40,40 14,40" fill={gold} opacity="0.25"/></svg>
        </div>
      </div>
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg,${gold},#fcd34d,${gold})` }} />
    </div>
  );
}
function CorporateDarkBack({ school }: CardBackProps) {
  const gold = '#f59e0b', dark = '#0f172a', mid = '#1e293b';
  return (
    <div style={{ width: '100%', height: '100%', background: dark, position: 'relative', overflow: 'hidden', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg,${gold},#fcd34d,${gold})` }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, background: `linear-gradient(90deg,${gold},#fcd34d,${gold})` }} />
      <div style={{ position: 'absolute', top: 16, left: 20, right: 20, bottom: 16 }}>
        {school?.motto && (<div style={{ textAlign: 'center', marginBottom: 14, padding: '8px 14px', border: `1px solid ${gold}40`, borderRadius: 8 }}>
          <div style={{ color: gold, fontStyle: 'italic', fontSize: '0.62rem', fontWeight: 700 }}>"{school.motto}"</div>
        </div>)}
        {[['INSTITUTION', school?.name], ['ADDRESS', school?.address], ['PHONE', school?.phone], ['EMAIL', school?.email], ['WEBSITE', school?.website]]
          .filter(([, v]) => v).map(([label, value]) => (
          <div key={label} style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'flex-start' }}>
            <div style={{ color: gold, fontWeight: 800, fontSize: '0.5rem', letterSpacing: '0.06em', textTransform: 'uppercase', minWidth: 52, flexShrink: 0, marginTop: 1 }}>{label}:</div>
            <div style={{ color: '#cbd5e1', fontSize: '0.57rem', borderBottom: `1px solid ${mid}`, paddingBottom: 3, flex: 1 }}>{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Premium Layout: Emerald Fresh ───────────────────────────────────────────
function EmeraldFreshFront({ school, student, photoUrl, logoUrl, classTerm, studentIdTerm }: CardFrontProps) {
  const green = '#059669', lime = '#10b981', dark = '#064e3b';
  const dob = student?.dob ? new Date(student.dob).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase() : '—';
  return (
    <div style={{ width: '100%', height: '100%', background: '#f0fdf4', position: 'relative', overflow: 'hidden', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 44, background: `linear-gradient(135deg,${dark} 0%,${green} 100%)`, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px' }}>
        {logoUrl ? <img src={logoUrl} alt="" style={{ width: 28, height: 28, objectFit: 'contain', borderRadius: 4 }} />
          : <div style={{ width: 28, height: 28, background: 'rgba(255,255,255,0.15)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><i className="fas fa-leaf" style={{ color: '#fff', fontSize: 12 }} /></div>}
        <div>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.62rem', textTransform: 'uppercase', letterSpacing: '0.04em', lineHeight: 1.2 }}>{school?.name || 'School Name'}</div>
          <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.48rem', letterSpacing: '0.08em' }}>STUDENT IDENTITY CARD</div>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 14, top: 52, width: 78, height: 90, borderRadius: 10, overflow: 'hidden', border: `3px solid ${green}`, background: '#d1fae5', boxShadow: `0 4px 12px ${green}30` }}>
        {photoUrl ? <img src={photoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: green, fontSize: 28 }}><i className="fas fa-user" /></div>}
      </div>
      <div style={{ position: 'absolute', left: 106, top: 54, right: 10 }}>
        <div style={{ color: dark, fontWeight: 900, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10, lineHeight: 1.1 }}>STUDENT<br/>ID CARD</div>
        {[{ label: 'NAME', value: student?.name || 'Student Name' },
          { label: studentIdTerm?.toUpperCase() || 'STUDENT ID', value: student?.studentId || 'STU-000001' },
          { label: classTerm?.toUpperCase() || 'CLASS', value: `${student?.class || '—'}${student?.classLevel ? ` · ${student.classLevel}` : ''}` },
          { label: 'DATE OF BIRTH', value: dob },
        ].map((f, i) => (
          <div key={i} style={{ marginBottom: 7 }}>
            <div style={{ color: green, fontWeight: 800, fontSize: '0.47rem', letterSpacing: '0.07em', textTransform: 'uppercase' }}>{f.label}:</div>
            <div style={{ color: '#134e4a', fontSize: '0.58rem', fontWeight: 600, marginTop: 1, borderBottom: `1.5px solid ${lime}50`, paddingBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.value}</div>
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 20, background: `linear-gradient(135deg,${dark} 0%,${lime} 100%)`, display: 'flex', alignItems: 'center', paddingLeft: 14 }}>
        <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.45rem', fontStyle: 'italic' }}>{school?.motto || ''}</div>
      </div>
    </div>
  );
}
function EmeraldFreshBack({ school }: CardBackProps) {
  const green = '#059669', lime = '#10b981', dark = '#064e3b';
  return (
    <div style={{ width: '100%', height: '100%', background: '#f0fdf4', position: 'relative', overflow: 'hidden', fontFamily: "'Segoe UI',system-ui,sans-serif" }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 44, background: `linear-gradient(135deg,${dark} 0%,${green} 100%)` }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 20, background: `linear-gradient(135deg,${dark} 0%,${lime} 100%)` }} />
      <div style={{ position: 'absolute', top: 52, left: 16, right: 16, bottom: 28 }}>
        {[['ADDRESS', school?.address], ['PHONE', school?.phone], ['EMAIL', school?.email], ['WEBSITE', school?.website]]
          .filter(([, v]) => v).map(([label, value]) => (
          <div key={label} style={{ marginBottom: 10 }}>
            <div style={{ color: green, fontWeight: 800, fontSize: '0.54rem', letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: 2 }}>{label}:</div>
            <div style={{ color: '#134e4a', fontSize: '0.57rem', borderBottom: `1px solid ${green}30`, paddingBottom: 4 }}>{value}</div>
          </div>
        ))}
        <div style={{ marginTop: 14, padding: '8px 12px', background: `${green}15`, borderLeft: `3px solid ${green}`, borderRadius: '0 6px 6px 0' }}>
          <div style={{ fontSize: '0.5rem', color: '#134e4a' }}>If found, please return to the school above.</div>
        </div>
      </div>
    </div>
  );
}

// ─── ID Card Face Component ───────────────────────────────────────────────────
function IdCardFace({
  school,
  student,
  templateUrl,
  builtinTemplate,
  isBack = false,
  classTerm = 'Class',
  studentIdTerm = 'Student ID',
}: {
  school: SchoolInfo | null;
  student: StudentPreview | null;
  templateUrl: string | null;
  builtinTemplate: BuiltinTemplateItem | null;
  isBack?: boolean;
  classTerm?: string;
  studentIdTerm?: string;
}) {
  const primaryColor = builtinTemplate?.color || school?.primaryColor || '#1e40af';
  const accentColor = builtinTemplate?.accent || school?.accentColor || '#dbeafe';
  const photoUrl = resolveImgUrl(student?.photo ?? null);
  const logoUrl = resolveImgUrl(school?.logo ?? null);
  const qrSchoolCode = (() => {
    try {
      const u = JSON.parse(localStorage.getItem('acadex_user') || localStorage.getItem('user') || '{}');
      return String(u.schoolCode || u.school?.code || 'ACADEX').toUpperCase();
    } catch {
      return 'ACADEX';
    }
  })();
  const idCardQrUrl = `${BASE_URL}/api/qr/document-qr?type=ID_CARD&schoolCode=${encodeURIComponent(qrSchoolCode)}&ref=${encodeURIComponent(student?.studentId || 'STU-000001')}&subject=${encodeURIComponent(student?.name || 'Student Name')}&extra=${encodeURIComponent(student?.class || 'Class')}`;

  // -- BACK FACE --
  if (isBack) {
    if (templateUrl) {
      return (
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
          <img src={resolveImgUrl(templateUrl)} alt="Back Template"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          {/* School info overlay on back */}
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', padding: '0 16px 14px' }}>
            <div style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', borderRadius: 10, padding: '10px 16px', textAlign: 'center', width: '100%' }}>
              {logoUrl && <img src={logoUrl} alt="Logo" style={{ width: 28, height: 28, objectFit: 'contain', marginBottom: 6, borderRadius: 4 }} />}
              <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 3 }}>MOTTO</div>
              <div style={{ color: '#fff', fontStyle: 'italic', fontSize: '0.72rem', fontWeight: 700 }}>
                {school?.motto || '"Excellence in Education"'}
              </div>
              <div style={{ marginTop: 6, fontSize: '0.6rem', color: 'rgba(255,255,255,0.55)' }}>
                {school?.phone && <div>{school.phone}</div>}
                {school?.email && <div>{school.email}</div>}
              </div>
              <div style={{ marginTop: 6, padding: '4px 10px', background: 'rgba(255,255,255,0.08)', borderRadius: 5, fontSize: '0.58rem', color: 'rgba(255,255,255,0.4)' }}>
                If found, please return to the school above
              </div>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div style={{ width: '100%', height: '100%', background: primaryColor, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
        {logoUrl && <img src={logoUrl} alt="Logo" style={{ width: 48, height: 48, objectFit: 'contain', filter: 'brightness(0) invert(1)', opacity: 0.8 }} />}
        <div style={{ textAlign: 'center' }}>
          <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>MOTTO</div>
          <div style={{ color: accentColor, fontStyle: 'italic', fontSize: '0.85rem', fontWeight: 700, textAlign: 'center' }}>
            {school?.motto || '"Excellence in Education"'}
          </div>
        </div>
        <div style={{ marginTop: 8, fontSize: '0.7rem', color: 'rgba(255,255,255,0.6)', textAlign: 'center' }}>
          <div>{school?.phone || ''}</div>
          <div>{school?.email || ''}</div>
          <div>{school?.website || ''}</div>
        </div>
        <div style={{ marginTop: 12, padding: '8px 16px', background: 'rgba(255,255,255,0.1)', borderRadius: 8, fontSize: '0.65rem', color: 'rgba(255,255,255,0.5)', textAlign: 'center' }}>
          If found, please return to the school above
        </div>
      </div>
    );
  }

  // -- PREMIUM LAYOUT dispatch --
  const layout = builtinTemplate?.layout;
  if (!templateUrl && layout) {
    if (isBack) {
      if (layout === 'university-pro') return <UniversityProBack school={school} logoUrl={logoUrl} />;
      if (layout === 'corporate-dark') return <CorporateDarkBack school={school} />;
      if (layout === 'emerald-fresh')  return <EmeraldFreshBack  school={school} />;
    } else {
      if (layout === 'university-pro') return <UniversityProFront school={school} student={student} photoUrl={photoUrl} logoUrl={logoUrl} classTerm={classTerm} studentIdTerm={studentIdTerm} />;
      if (layout === 'corporate-dark') return <CorporateDarkFront school={school} student={student} photoUrl={photoUrl} logoUrl={logoUrl} classTerm={classTerm} studentIdTerm={studentIdTerm} />;
      if (layout === 'emerald-fresh')  return <EmeraldFreshFront  school={school} student={student} photoUrl={photoUrl} logoUrl={logoUrl} classTerm={classTerm} studentIdTerm={studentIdTerm} />;
    }
  }

  // -- FRONT FACE with custom uploaded template --
  if (templateUrl) {
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
        {/* Background template image */}
        <img src={resolveImgUrl(templateUrl)} alt="Front Template"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />

        {/* Full overlay with all school + student data */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>

          {/* Top: School branding header */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px',
            background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(6px)',
          }}>
            {logoUrl
              ? <img src={logoUrl} alt="Logo" style={{ width: 32, height: 32, objectFit: 'contain', borderRadius: 4 }} />
              : <div style={{ width: 32, height: 32, borderRadius: 4, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <i className="fas fa-school" style={{ color: '#fff', fontSize: 14 }} />
                </div>
            }
            <div style={{ flex: 1 }}>
              <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.72rem', lineHeight: 1.2, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                {school?.name || 'School Name'}
              </div>
              <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: '0.58rem', letterSpacing: '0.08em' }}>STUDENT ID CARD</div>
            </div>
          </div>

          {/* Bottom: Student info panel */}
          <div style={{
            display: 'flex', alignItems: 'flex-end', gap: 10, padding: '10px 14px 12px',
            background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, rgba(0,0,0,0.2) 100%)',
          }}>
            {/* Student Photo */}
            <div style={{
              width: 62, height: 74, borderRadius: 6, overflow: 'hidden', flexShrink: 0,
              border: '2px solid rgba(255,255,255,0.85)', boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
              background: '#e2e8f0',
            }}>
              {photoUrl
                ? <img src={photoUrl} alt={student?.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 24 }}>
                    <i className="fas fa-user" />
                  </div>
              }
            </div>

            {/* Student Details */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: '#fff', fontWeight: 900, fontSize: '0.88rem', lineHeight: 1.2, textShadow: '0 1px 3px rgba(0,0,0,0.6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {student?.name || 'Student Name'}
              </div>
              <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: '0.67rem', fontWeight: 600, marginTop: 2 }}>
                {student?.class || classTerm}{student?.classLevel ? ` • ${student.classLevel}` : ''}
              </div>
              <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: '0.62rem', marginTop: 2 }}>
                {studentIdTerm}: <span style={{ color: '#fff', fontWeight: 700 }}>{student?.studentId || 'STU-000001'}</span>
              </div>
              {student?.gender && (
                <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: '0.58rem', marginTop: 1 }}>{student.gender}</div>
              )}
            </div>

            {/* Scannable Verification QR Code */}
            <div style={{
              width: 50, height: 50, borderRadius: 5, flexShrink: 0, padding: 2,
              background: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
            }}>
              <img src={idCardQrUrl} alt="Student ID Verification QR" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -- FRONT FACE with builtin template (or default) --
  return (
    <div style={{ width: '100%', height: '100%', background: primaryColor, display: 'flex', flexDirection: 'column' }}>
      {/* Header band */}
      <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: `1px solid rgba(255,255,255,0.15)` }}>
        {logoUrl
          ? <img src={logoUrl} alt="Logo" style={{ width: 36, height: 36, objectFit: 'contain', filter: 'brightness(0) invert(1)' }} />
          : <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <i className={`fas ${builtinTemplate?.icon || 'fa-id-card'}`} style={{ color: '#fff', fontSize: 16 }}></i>
            </div>
        }
        <div style={{ flex: 1 }}>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.75rem', lineHeight: 1.2 }}>{school?.name || 'School Name'}</div>
          <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.6rem' }}>STUDENT IDENTITY CARD</div>
        </div>
      </div>
      {/* Body */}
      <div style={{ flex: 1, padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        {/* Photo */}
        <div style={{ width: 64, height: 76, borderRadius: 8, overflow: 'hidden', border: `2px solid ${accentColor}`, background: 'rgba(255,255,255,0.1)', flexShrink: 0 }}>
          {photoUrl
            ? <img src={photoUrl} alt={student?.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <i className="fas fa-user" style={{ color: 'rgba(255,255,255,0.5)', fontSize: 28 }}></i>
              </div>
          }
        </div>
        {/* Details */}
        <div style={{ flex: 1 }}>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.85rem', lineHeight: 1.3 }}>{student?.name || 'Student Name'}</div>
          <div style={{ color: accentColor, fontSize: '0.7rem', fontWeight: 700, marginTop: 3 }}>{student?.class || 'Form 4A'}</div>
          {student?.classLevel && <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.62rem' }}>{student.classLevel}</div>}
          <div style={{ marginTop: 6, fontSize: '0.65rem', color: 'rgba(255,255,255,0.6)' }}>{studentIdTerm}: {student?.studentId || 'STU-000001'}</div>
          {student?.gender && <div style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.5)' }}>{student.gender}</div>}
        </div>
      </div>
      {/* Footer with QR */}
      <div style={{ padding: '8px 16px', background: 'rgba(0,0,0,0.2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ color: accentColor, fontStyle: 'italic', fontSize: '0.6rem', maxWidth: 140 }}>{school?.motto || ''}</div>
        </div>
        <div style={{ width: 46, height: 46, background: '#ffffff', borderRadius: 6, padding: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
          <img src={idCardQrUrl} alt="Student ID Verification QR" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
        </div>
      </div>
    </div>
  );
}

export default function AdminDocumentTemplates() {
  const { showToast } = useToast();
  const { t } = useTerminology();

  const [activeTab, setActiveTab] = useState('reports');
  const [template, setTemplate] = useState<DocumentTemplateState>({ 
    config: { 
      primaryColor: 'var(--school-primary, #3182ce)', 
      secondaryColor: '#2c5282', 
      showAttendance: true, 
      showRanking: true, 
      footerText: 'Authorized signature required for validity.',
      showStamp: true,
      showLogo: true,
      showStudentPhoto: true,
      enableQR: true,
      receiptPrefix: 'REC-',
      certTitle: 'Certificate of Achievement',
      invoiceDesign: 'modern-clean'
    } 
  });
  const [loading, setLoading] = useState(false);

  // ─── ID Card States ──────────────────────────────────────────────────────────
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('all');
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null);

  const [school, setSchool] = useState<SchoolInfo | null>(null);
  const [student, setStudent] = useState<StudentPreview | null>(null);

  const [selectedBuiltin, setSelectedBuiltin] = useState<string | null>(null);
  const [idCardActiveTab, setIdCardActiveTab] = useState<'designer' | 'catalog'>('designer');
  const [cardFace, setCardFace] = useState<'front' | 'back'>('front');
  const [idCardLayout, setIdCardLayout] = useState<IdCardLayoutConfig>(() => mergeIdCardLayout(null));
  const [selectedIdElement, setSelectedIdElement] = useState<string | null>(null);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [docLayouts, setDocLayouts] = useState<DocLayoutsMap>(() => mergeDocLayouts(null));

  const [loadingPreview, setLoadingPreview] = useState(false);

  // ─── Certificates States ─────────────────────────────────────────────────────
  const [certActiveTab, setCertActiveTab] = useState<'upload' | 'catalog'>('upload');
  const [selectedCertBuiltin, setSelectedCertBuiltin] = useState<string | null>(null);
  const [selectedCertStudentId, setSelectedCertStudentId] = useState<string>('');
  const [certStudents, setCertStudents] = useState<StudentListItem[]>([]);
  const [certPreviewStudent, setCertPreviewStudent] = useState<StudentPreview | null>(null);

  const CERT_BUILTIN = [
    { id: 'gold-classic',   name: 'Gold Classic',      bg: '#7c5c00', accent: '#f6e27a', icon: 'fa-award' },
    { id: 'blue-prestige',  name: 'Blue Prestige',     bg: '#1e3a8a', accent: '#bfdbfe', icon: 'fa-graduation-cap' },
    { id: 'green-academic', name: 'Green Academic',    bg: '#14532d', accent: '#bbf7d0', icon: 'fa-leaf' },
    { id: 'maroon-formal',  name: 'Maroon Formal',     bg: '#7c2d12', accent: '#fef9c3', icon: 'fa-ribbon' },
    { id: 'purple-royal',   name: 'Purple Royal',      bg: '#4c1d95', accent: '#ede9fe', icon: 'fa-crown' },
    { id: 'silver-modern',  name: 'Silver Modern',     bg: '#1e293b', accent: '#e2e8f0', icon: 'fa-star' },
  ];

  // ─── Academic Reports States ───────────────────────────────────────────
  const [reportActiveTab, setReportActiveTab] = useState<'upload' | 'catalog'>('upload');
  const [selectedReportBuiltin, setSelectedReportBuiltin] = useState<string | null>('blue-formal');
  const [reportPreviewStudentId, setReportPreviewStudentId] = useState<string>('');
  const [reportStudents, setReportStudents] = useState<StudentListItem[]>([]);
  const [reportPreviewStudent, setReportPreviewStudent] = useState<StudentPreview | null>(null);

  const REPORT_BUILTIN = [
    { id: 'blue-formal',    name: 'Blue Formal',       color: '#1e3a8a', accent: '#bfdbfe', icon: 'fa-file-contract' },
    { id: 'green-academic', name: 'Green Academic',    color: '#14532d', accent: '#bbf7d0', icon: 'fa-book-open' },
    { id: 'maroon-prestige',name: 'Maroon Prestige',   color: '#7c2d12', accent: '#fef9c3', icon: 'fa-award' },
    { id: 'dark-modern',    name: 'Dark Modern',       color: '#0f172a', accent: '#e2e8f0', icon: 'fa-scroll' },
    { id: 'purple-elite',   name: 'Purple Elite',      color: '#4c1d95', accent: '#ede9fe', icon: 'fa-graduation-cap' },
    { id: 'gold-classic',   name: 'Gold Classic',      color: '#7c5c00', accent: '#fef9c3', icon: 'fa-star' },
  ];

  // ─── Clinic Consultation Notes States ───────────────────────────────────────
  const [consultationActiveTab, setConsultationActiveTab] = useState<'upload' | 'catalog'>('upload');
  const [selectedConsultationBuiltin, setSelectedConsultationBuiltin] = useState<string | null>('medical-classic');
  const [consultationLogoUrl] = useState<string | null>(null);

  const CONSULTATION_BUILTIN = [
    { id: 'medical-classic', name: 'Medical Classic', color: '#1e40af', accent: '#eff6ff', icon: 'fa-stethoscope' },
    { id: 'modern-health',   name: 'Modern Health',   color: '#059669', accent: '#ecfdf5', icon: 'fa-heartbeat' },
    { id: 'clean-clinical',  name: 'Clean Clinical',  color: '#374151', accent: '#f3f4f6', icon: 'fa-notes-medical' },
  ];

  // ─── Receipts States ────────────────────────────────────────────────────────────
  const [receiptActiveTab, setReceiptActiveTab] = useState<'upload' | 'catalog'>('upload');
  const [selectedReceiptBuiltin, setSelectedReceiptBuiltin] = useState<string | null>('clean-white');
  const [receiptLogoUrl, setReceiptLogoUrl] = useState<string | null>(null);

  const RECEIPT_BUILTIN = [
    { id: 'fiscal-thermal', name: 'Fiscal / Thermal POS Slip', color: '#0f172a', accent: '#f8fafc', icon: 'fa-print' },
    { id: 'clean-white',    name: 'Clean White',       color: '#1e293b', accent: '#f1f5f9', icon: 'fa-receipt' },
    { id: 'blue-corporate', name: 'Blue Corporate',    color: '#1e3a8a', accent: '#bfdbfe', icon: 'fa-file-invoice-dollar' },
    { id: 'green-eco',      name: 'Green Eco',         color: '#14532d', accent: '#bbf7d0', icon: 'fa-leaf' },
    { id: 'dark-premium',   name: 'Dark Premium',      color: '#0f172a', accent: '#fbbf24', icon: 'fa-star' },
    { id: 'maroon-classic', name: 'Maroon Classic',    color: '#7c2d12', accent: '#fef9c3', icon: 'fa-bookmark' },
    { id: 'purple-modern',  name: 'Purple Modern',     color: '#4c1d95', accent: '#ede9fe', icon: 'fa-magic' },
  ];

  // ─── Invoices States ────────────────────────────────────────────────────────────
  const [invoiceActiveTab, setInvoiceActiveTab] = useState<'upload' | 'catalog'>('catalog');
  const [selectedInvoiceBuiltin, setSelectedInvoiceBuiltin] = useState<string | null>('modern-clean');
  const [invoiceLogoUrl] = useState<string | null>(null);

  const INVOICE_BUILTIN = [
    { id: 'modern-clean',      name: 'Modern Clean',       color: '#0f172a', accent: '#f8fafc', icon: 'fa-file-invoice' },
    { id: 'professional-blue', name: 'Professional Blue',  color: '#1e3a8a', accent: '#eff6ff', icon: 'fa-file-invoice-dollar' },
    { id: 'classic-gray',      name: 'Classic Gray',       color: '#475569', accent: '#f1f5f9', icon: 'fa-file-alt' },
  ];

  // ─── Question Papers States ──────────────────────────────────────────────────────────
  const [selectedPaperBuiltin, setSelectedPaperBuiltin] = useState<string | null>('academic-classic');

  const PAPER_BUILTIN = [
    { id: 'academic-classic',  name: 'Academic Classic',  color: '#1e3a8a', accent: '#eff6ff', icon: 'fa-book-open' },
    { id: 'modern-assessment', name: 'Modern Assessment', color: '#0f172a', accent: '#f8fafc', icon: 'fa-pen-nib' },
    { id: 'formal-exam',       name: 'Formal Exam',       color: '#475569', accent: '#f1f5f9', icon: 'fa-file-signature' },
  ];

  const fetchClasses = useCallback(async () => {
    try {
      const res = await api.get('/api/classes');
      setClasses(Array.isArray(res.data) ? res.data : []);
    } catch { /* silent */ }
  }, []);

  const fetchStudents = useCallback(async (classId = 'all') => {
    try {
      const res = await api.get(`/api/schools/id-card/students?classId=${classId}`);
      const list = Array.isArray(res.data) ? res.data : [];
      setStudents(list);
      if (list.length > 0) {
        setPreviewStudentId(prev => prev || list[0].id);
      }
    } catch { /* silent */ }
  }, []);

  const fetchSchoolBase = useCallback(async () => {
    try {
      const [res, settingsRes] = await Promise.all([
        api.get('/api/schools/me'),
        api.get('/api/schools/settings').catch(() => ({ data: {} })),
      ]);
      const branding = res.data.branding || {};
      const content = res.data.customContent || {};
      const s = settingsRes.data || {};
      setSchool({
        name: res.data.name,
        address: res.data.address || '',
        phone: res.data.phone || '',
        email: res.data.email || '',
        website: res.data.website || '',
        logo: branding.logo || null,
        motto: content.motto || '',
        primaryColor: branding.primaryColor || '#1e40af',
        accentColor: branding.accentColor || '#dbeafe',
        taxNumber: s.taxNumber || s.tin || '',
        receiptHeader: s.receiptHeader || 'OFFICIAL FISCAL RECEIPT',
        receiptFooter: s.receiptFooter || '',
      });
    } catch { /* silent */ }
  }, []);

  const loadPreviewData = useCallback(async (studentId: string) => {
    setLoadingPreview(true);
    try {
      const res = await api.get(`/api/schools/id-card/data/${studentId}`);
      setSchool(res.data.school);
      setStudent(res.data.student);
    } catch {
      showToast('Failed to load card preview data', 'error');
    } finally {
      setLoadingPreview(false);
    }
  }, [showToast]);

  const fetchCertStudents = useCallback(async () => {
    try {
      const res = await api.get('/api/schools/id-card/students?classId=all');
      const list = Array.isArray(res.data) ? res.data : [];
      setCertStudents(list);
      if (list.length > 0) setSelectedCertStudentId(list[0].id);
    } catch { /* silent */ }
  }, []);

  const loadCertPreview = useCallback(async (studentId: string) => {
    try {
      const res = await api.get(`/api/schools/id-card/data/${studentId}`);
      setCertPreviewStudent(res.data.student);
    } catch { /* silent */ }
  }, []);

  const fetchReportStudents = useCallback(async () => {
    try {
      const res = await api.get('/api/schools/id-card/students?classId=all');
      const list = Array.isArray(res.data) ? res.data : [];
      setReportStudents(list);
      if (list.length > 0) setReportPreviewStudentId(list[0].id);
    } catch { /* silent */ }
  }, []);

  const loadReportPreview = useCallback(async (studentId: string) => {
    try {
      const res = await api.get(`/api/schools/id-card/data/${studentId}`);
      setReportPreviewStudent(res.data.student);
    } catch { /* silent */ }
  }, []);

  // ID Cards effects
  useEffect(() => {
    if (activeTab === 'id-cards') {
      fetchClasses();
      fetchStudents(selectedClassId);
      fetchSchoolBase();
    }
    if (activeTab === 'certificates') {
      fetchCertStudents();
      fetchSchoolBase();
    }
    if (activeTab === 'reports') {
      fetchReportStudents();
      fetchSchoolBase();
    }
    if (activeTab === 'receipts' || activeTab === 'invoices') {
      fetchSchoolBase();
    }
  }, [activeTab, fetchClasses, fetchStudents, selectedClassId, fetchSchoolBase, fetchCertStudents, fetchReportStudents]);

  useEffect(() => {
    if (activeTab === 'id-cards' && selectedClassId) {
      fetchStudents(selectedClassId);
    }
  }, [selectedClassId, activeTab, fetchStudents]);

  useEffect(() => {
    if (activeTab === 'id-cards' && previewStudentId) {
      loadPreviewData(previewStudentId);
    }
  }, [previewStudentId, activeTab, loadPreviewData]);

  useEffect(() => {
    if (activeTab === 'certificates' && selectedCertStudentId) {
      loadCertPreview(selectedCertStudentId);
    }
  }, [selectedCertStudentId, activeTab, loadCertPreview]);

  useEffect(() => {
    if (activeTab === 'reports' && reportPreviewStudentId) {
      loadReportPreview(reportPreviewStudentId);
    }
  }, [reportPreviewStudentId, activeTab, loadReportPreview]);

  const updateIdCardLayout = useCallback((updater: (prev: IdCardLayoutConfig) => IdCardLayoutConfig) => {
    setIdCardLayout(prev => {
      const next = { ...updater(prev), mode: 'custom' as const };
      setTemplate(tPrev => ({
        ...tPrev,
        config: { ...tPrev.config, idCardLayout: next, idCardDesign: '' },
      }));
      return next;
    });
    setSelectedBuiltin(null);
  }, []);

  const handleMoveIdElement = useCallback((face: 'front' | 'back', key: string, x: number, y: number) => {
    updateIdCardLayout(prev => {
      if (face === 'front') {
        const k = key as FrontElementKey;
        return {
          ...prev,
          front: { ...prev.front, [k]: { ...prev.front[k], x, y } },
        };
      }
      const k = key as BackElementKey;
      return {
        ...prev,
        back: { ...prev.back, [k]: { ...prev.back[k], x, y } },
      };
    });
  }, [updateIdCardLayout]);

  const handleToggleIdElement = useCallback((face: 'front' | 'back', key: string) => {
    updateIdCardLayout(prev => {
      if (face === 'front') {
        const k = key as FrontElementKey;
        return {
          ...prev,
          front: { ...prev.front, [k]: { ...prev.front[k], visible: !prev.front[k].visible } },
        };
      }
      const k = key as BackElementKey;
      return {
        ...prev,
        back: { ...prev.back, [k]: { ...prev.back[k], visible: !prev.back[k].visible } },
      };
    });
  }, [updateIdCardLayout]);

  const handleScaleIdElement = useCallback((face: 'front' | 'back', key: string, scale: number) => {
    updateIdCardLayout(prev => {
      if (face === 'front') {
        const k = key as FrontElementKey;
        return {
          ...prev,
          front: { ...prev.front, [k]: { ...prev.front[k], scale } },
        };
      }
      const k = key as BackElementKey;
      return {
        ...prev,
        back: { ...prev.back, [k]: { ...prev.back[k], scale } },
      };
    });
  }, [updateIdCardLayout]);

  const handleResetIdFace = useCallback((face: 'front' | 'back') => {
    updateIdCardLayout(prev => ({
      ...prev,
      [face]: structuredClone(DEFAULT_ID_CARD_LAYOUT[face]),
    }));
    setSelectedIdElement(null);
    showToast(`${face === 'front' ? 'Front' : 'Back'} card layout reset to default`, 'success');
  }, [updateIdCardLayout, showToast]);

  const updateDocLayout = useCallback((docType: DocTypeKey, updater: (prev: DocLayoutConfig) => DocLayoutConfig) => {
    setDocLayouts(prev => {
      const next: DocLayoutsMap = { ...prev, [docType]: updater(prev[docType]) };
      setTemplate(tPrev => ({
        ...tPrev,
        config: { ...tPrev.config, docLayouts: next },
      }));
      return next;
    });
  }, []);

  const reorderDocSection = useCallback((docType: DocTypeKey, fromIdx: number, toIdx: number) => {
    updateDocLayout(docType, prev => {
      const nextSections = [...prev.sections];
      const [moved] = nextSections.splice(fromIdx, 1);
      if (moved) nextSections.splice(toIdx, 0, moved);
      return { ...prev, sections: nextSections };
    });
  }, [updateDocLayout]);

  const toggleDocSection = useCallback((docType: DocTypeKey, sectionId: string) => {
    updateDocLayout(docType, prev => ({
      ...prev,
      sections: prev.sections.map(s => (s.id === sectionId ? { ...s, visible: !s.visible } : s)),
    }));
  }, [updateDocLayout]);

  const changeDocLayoutProp = useCallback(<K extends 'headerAlign' | 'frameStyle'>(
    docType: DocTypeKey,
    key: K,
    value: DocLayoutConfig[K]
  ) => {
    updateDocLayout(docType, prev => ({ ...prev, [key]: value }));
  }, [updateDocLayout]);

  const resetDocLayout = useCallback((docType: DocTypeKey) => {
    updateDocLayout(docType, () => structuredClone(DEFAULT_DOC_LAYOUTS[docType]));
    showToast('Document layout reset to default', 'success');
  }, [updateDocLayout, showToast]);

  const activeBuiltin = selectedBuiltin ? BUILTIN_TEMPLATES.find(t => t.id === selectedBuiltin) : null;

  const fetchTemplate = useCallback(async () => {
    try {
      const res = await api.get('/api/reports/template');
      if (res.data) {
        setTemplate(prev => ({
          ...res.data,
          config: {
            ...prev.config,
            ...(res.data.config || {})
          }
        }));
        if (res.data.config?.invoiceDesign) {
          setSelectedInvoiceBuiltin(res.data.config.invoiceDesign);
        }
        if (res.data.config?.consultationDesign) {
          setSelectedConsultationBuiltin(res.data.config.consultationDesign);
        }
        if (res.data.config?.paperDesign) {
          setSelectedPaperBuiltin(res.data.config.paperDesign);
        }
        if (res.data.config?.receiptDesign) {
          setSelectedReceiptBuiltin(res.data.config.receiptDesign);
        }
        if (res.data.config?.idCardLayout) {
          setIdCardLayout(mergeIdCardLayout(res.data.config.idCardLayout as Partial<IdCardLayoutConfig>));
        }
        if (res.data.config?.docLayouts) {
          setDocLayouts(mergeDocLayouts(res.data.config.docLayouts as Partial<Record<DocTypeKey, Partial<DocLayoutConfig>>>));
        }
        if (res.data.config?.idCardDesign) {
          setSelectedBuiltin(res.data.config.idCardDesign);
          setIdCardActiveTab('catalog');
        }
      }
    } catch {
      console.error('Failed to fetch template');
    }
  }, []);

  useEffect(() => {
    fetchTemplate();
  }, [fetchTemplate]);

  const handleSave = async () => {
    setLoading(true);
    const formData = new FormData();
    formData.append('config', JSON.stringify(template.config));

    try {
      await api.post('/api/reports/template', formData);
      showToast('Document branding updated successfully!', 'success');
      fetchTemplate();
    } catch {
      showToast('Failed to update template', 'error');
    } finally {
      setLoading(false);
    }
  };

  const schoolCodeForQr = (() => {
    try {
      const u = JSON.parse(localStorage.getItem('acadex_user') || localStorage.getItem('user') || '{}');
      return String(u.schoolCode || u.school?.code || 'ACADEX').toUpperCase();
    } catch {
      return 'ACADEX';
    }
  })();

  const updateConfig = (key: string, value: unknown) => {
    setTemplate(prev => ({
      ...prev,
      config: { ...prev.config, [key]: value }
    }));
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>Document Design &amp; Institutional Branding</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Changes saved here apply live across Report Cards, Invoices, Letters of Demand, Receipts, ID Cards, Clinic Notes &amp; Exam Papers.
          </p>
        </div>
        <button
          type="button"
          className="portal-btn-primary"
          onClick={handleSave}
          disabled={loading}
          style={{ padding: '10px 18px', borderRadius: 10, fontWeight: 700, fontSize: '0.86rem' }}
        >
          {loading ? <i className="fas fa-spinner fa-spin" style={{ marginRight: 8 }}></i> : <i className="fas fa-save" style={{ marginRight: 8 }}></i>}
          {loading ? 'Saving...' : 'Save All Changes'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 24 }}>
        {[
          { id: 'reports', label: 'Academic Reports', sub: 'Report Cards & Transcripts', icon: 'fa-file-contract', color: '#2563eb' },
          { id: 'invoices', label: 'Invoices & Demands', sub: 'Invoices + Letter of Demand PDF', icon: 'fa-file-invoice', color: '#0284c7' },
          { id: 'receipts', label: 'Fee Receipts', sub: 'Counter & Portal Receipts', icon: 'fa-file-invoice-dollar', color: '#059669' },
          { id: 'certificates', label: 'Certificates', sub: 'Awards & Merit Certs', icon: 'fa-certificate', color: '#d97706' },
          { id: 'id-cards', label: 'Student ID Cards', sub: 'QR Cards & Gate Passes', icon: 'fa-id-card', color: '#7c3aed' },
          { id: 'consultation-notes', label: 'Clinic Notes', sub: 'Medical & Triage Forms', icon: 'fa-notes-medical', color: '#dc2626' },
          { id: 'question-papers', label: 'Question Papers', sub: 'Exam Paper Headers', icon: 'fa-file-alt', color: '#4f46e5' }
        ].map(item => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id as typeof activeTab)}
              style={{
                textAlign: 'left',
                padding: '14px 14px',
                borderRadius: 14,
                cursor: 'pointer',
                background: active ? `${item.color}10` : '#ffffff',
                border: active ? `2px solid ${item.color}` : '1px solid #e2e8f0',
                boxShadow: active ? `0 6px 16px -6px ${item.color}40` : '0 1px 2px rgba(15,23,42,0.04)',
                transition: 'all 0.15s ease',
                display: 'flex',
                flexDirection: 'column',
                gap: 8
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: active ? item.color : `${item.color}16`,
                    color: active ? '#ffffff' : item.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1rem'
                  }}
                >
                  <i className={`fas ${item.icon}`} />
                </div>
                {active && (
                  <span style={{ fontSize: '0.66rem', fontWeight: 800, color: item.color, textTransform: 'uppercase' }}>
                    Active
                  </span>
                )}
              </div>
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.25 }}>
                  {item.label}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2, lineHeight: 1.3 }}>
                  {item.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .active-border { border: 2px solid var(--school-primary, #3182ce) !important; background: #ebf8ff !important; }
      `}} />

      {activeTab === 'id-cards' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 32, alignItems: 'start', marginTop: 24 }}>
          {/* ── LEFT: Preview + Student Selector ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Class + Student Selector */}
            <div className="portal-card">
              <div className="portal-card-header" style={{ paddingBottom: 16 }}>
                <h3>Preview Configuration</h3>
                <p>Select a {t('class').toLowerCase()} and {t('student').toLowerCase()} to preview their ID card with real data.</p>
              </div>
              <div className="portal-card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label className="portal-label">{t('class')} Filter</label>
                    <select value={selectedClassId} onChange={e => setSelectedClassId(e.target.value)} className="portal-input">
                      <option value="all">All {t('classes')}</option>
                      {classes.map(c => <option key={c.id} value={c.id}>{c.name} ({c.level})</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="portal-label">Preview {t('student')}</label>
                    <select
                      value={previewStudentId || ''}
                      onChange={e => setPreviewStudentId(e.target.value)}
                      className="portal-input"
                    >
                      <option value="">Select a {t('student').toLowerCase()}</option>
                      {students.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} {s.class ? `· ${s.class.name}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Card Preview */}
            <div className="portal-preview-dark" style={{ position: 'relative', background: '#0f172a', padding: 24, borderRadius: 20 }}>
              {loadingPreview && (
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)', borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10 }}>
                  <i className="fas fa-spinner fa-spin" style={{ color: '#fff', fontSize: 32 }}></i>
                </div>
              )}

              {/* Face Toggle */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                <h3 style={{ margin: 0, fontWeight: 900, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 12, color: 'white' }}>
                  <span style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 12px', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em' }}>LIVE PREVIEW</span>
                  {student?.name ? `– ${student.name}` : ''}
                </h3>
                <div style={{ display: 'flex', gap: 8, background: 'rgba(255,255,255,0.08)', borderRadius: 10, padding: 4 }}>
                  <button
                    onClick={() => setCardFace('front')}
                    style={{
                      padding: '6px 16px', borderRadius: 7, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem',
                      background: cardFace === 'front' ? '#fff' : 'transparent',
                      color: cardFace === 'front' ? '#1e293b' : 'rgba(255,255,255,0.6)',
                      transition: 'all 0.2s'
                    }}
                  >Front</button>
                  <button
                    onClick={() => setCardFace('back')}
                    style={{
                      padding: '6px 16px', borderRadius: 7, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem',
                      background: cardFace === 'back' ? '#fff' : 'transparent',
                      color: cardFace === 'back' ? '#1e293b' : 'rgba(255,255,255,0.6)',
                      transition: 'all 0.2s'
                    }}
                  >Back</button>
                </div>
              </div>

              {/* Card */}
              <div style={{
                width: '100%', maxWidth: 520, aspectRatio: '1.586 / 1',
                margin: '0 auto', borderRadius: 18, overflow: 'hidden',
                boxShadow: '0 32px 64px -12px rgba(0, 0, 0, 0.5)',
                border: '1px solid rgba(255,255,255,0.12)',
              }}>
                {activeBuiltin ? (
                  <IdCardFace
                    school={school}
                    student={student}
                    templateUrl={null}
                    builtinTemplate={activeBuiltin}
                    isBack={cardFace === 'back'}
                    classTerm={t('class')}
                    studentIdTerm="ID Number"
                  />
                ) : (
                  <IdCardCanvas
                    layout={idCardLayout}
                    face={cardFace}
                    editable={idCardActiveTab === 'designer'}
                    snapToGrid={snapToGrid}
                    selectedKey={selectedIdElement}
                    onSelectElement={setSelectedIdElement}
                    onMoveElement={handleMoveIdElement}
                    school={{
                      name: school?.name || 'School Name',
                      code: schoolCodeForQr,
                      logoUrl: resolveImgUrl(school?.logo ?? null),
                      motto: school?.motto || 'Excellence in Education',
                      phone: school?.phone || '',
                      email: school?.email || '',
                      website: school?.website || '',
                      address: school?.address || '',
                    }}
                    student={{
                      id: student?.id || 'preview',
                      name: student?.name || 'Student Name',
                      regNo: student?.studentId || 'STU-000001',
                      className: student?.class || 'Form 4A',
                      classLevel: student?.classLevel || '',
                      gender: student?.gender || '',
                      photoUrl: resolveImgUrl(student?.photo ?? null),
                    }}
                    classTerm={t('class')}
                    studentIdTerm="ID Number"
                  />
                )}
              </div>

              {/* Interactive Drag Hint */}
              {!activeBuiltin && idCardActiveTab === 'designer' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 14, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.74rem', color: '#7dd3fc', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <i className="fas fa-hand-pointer" /> Drag any item on the {cardFace} card to reposition it
                  </span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.72rem', color: 'rgba(255,255,255,0.75)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={snapToGrid}
                      onChange={e => setSnapToGrid(e.target.checked)}
                    />
                    Snap to grid
                  </label>
                </div>
              )}

              {/* Student info chips below card */}
              {student && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 20 }}>
                  {[
                    { label: 'Name', value: student.name, icon: 'fa-user' },
                    { label: 'ID', value: student.studentId, icon: 'fa-hashtag' },
                    { label: t('class'), value: student.class, icon: 'fa-chalkboard-teacher' },
                    { label: 'Gender', value: student.gender, icon: 'fa-venus-mars' },
                  ].filter(c => c.value).map(chip => (
                    <div key={chip.label} style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 8, padding: '5px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <i className={`fas ${chip.icon}`} style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.7rem' }}></i>
                      <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.65rem', fontWeight: 600, marginRight: 4 }}>{chip.label}</span>
                      <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: 700 }}>{chip.value}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* QR note */}
              <div style={{ marginTop: 24, padding: '12px 16px', background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 10, display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <i className="fas fa-qrcode" style={{ color: '#10b981', fontSize: 20, marginTop: 2 }}></i>
                <div>
                  <div style={{ color: '#10b981', fontWeight: 700, fontSize: '0.8rem' }}>QR Code Embedded</div>
                  <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.72rem', lineHeight: 1.5, marginTop: 2 }}>
                    When scanned, the QR code shows: <strong style={{ color: 'rgba(255,255,255,0.7)' }}>{t('student').toLowerCase()} name, ID, {t('class').toLowerCase()}, fee balance</strong> and gate access status.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ── RIGHT: Template Manager ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Tabs */}
            <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0' }}>
              {(['designer', 'catalog'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setIdCardActiveTab(tab);
                    if (tab === 'designer') {
                      setSelectedBuiltin(null);
                      updateConfig('idCardDesign', '');
                    }
                  }}
                  style={{
                    flex: 1, padding: '10px 8px', fontWeight: 700, fontSize: '0.85rem',
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: idCardActiveTab === tab ? '#2563eb' : '#64748b',
                    borderBottom: idCardActiveTab === tab ? '2px solid #2563eb' : '2px solid transparent',
                    marginBottom: -2, transition: 'all 0.2s'
                  }}
                >
                  <i className={`fas ${tab === 'designer' ? 'fa-arrows-alt' : 'fa-th-large'}`} style={{ marginRight: 6 }}></i>
                  {tab === 'designer' ? 'Drag & Drop Designer' : 'Built-in Catalog'}
                </button>
              ))}
            </div>

            {/* Drag & Drop Custom Designer Tab */}
            {idCardActiveTab === 'designer' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Colors & Background Style */}
                <div className="portal-card" style={{ padding: 18 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#1e293b', marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span><i className="fas fa-palette" style={{ color: '#2563eb', marginRight: 6 }} />Card Colors &amp; Background</span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                    {[
                      { label: 'Primary', key: 'primaryColor' as const },
                      { label: 'Secondary', key: 'secondaryColor' as const },
                      { label: 'Accent', key: 'accentColor' as const },
                      { label: 'Text', key: 'textColor' as const },
                    ].map(c => (
                      <label key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer' }}>
                        <input
                          type="color"
                          value={idCardLayout[c.key]}
                          onChange={e => updateIdCardLayout(prev => ({ ...prev, [c.key]: e.target.value }))}
                          style={{ width: 24, height: 24, border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
                        />
                        <div>
                          <div style={{ fontSize: '0.68rem', fontWeight: 800, color: '#334155' }}>{c.label}</div>
                          <div style={{ fontSize: '0.62rem', color: '#64748b', fontFamily: 'monospace' }}>{idCardLayout[c.key]}</div>
                        </div>
                      </label>
                    ))}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Background Style</div>
                      <select
                        value={idCardLayout.bgStyle}
                        onChange={e => updateIdCardLayout(prev => ({ ...prev, bgStyle: e.target.value as IdCardLayoutConfig['bgStyle'] }))}
                        style={{ width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.78rem', fontWeight: 600 }}
                      >
                        <option value="gradient">Gradient</option>
                        <option value="solid">Solid Color</option>
                        <option value="split">Header Split</option>
                      </select>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Surface Pattern</div>
                      <select
                        value={idCardLayout.pattern}
                        onChange={e => updateIdCardLayout(prev => ({ ...prev, pattern: e.target.value as IdCardLayoutConfig['pattern'] }))}
                        style={{ width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.78rem', fontWeight: 600 }}
                      >
                        <option value="waves">Modern Waves</option>
                        <option value="dots">Subtle Dots</option>
                        <option value="stripes">Diagonal Stripes</option>
                        <option value="none">Clean (None)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Draggable Elements Manager (Front or Back) */}
                <div className="portal-card" style={{ padding: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#1e293b' }}>
                      <i className="fas fa-layer-group" style={{ color: '#7c3aed', marginRight: 6 }} />
                      {cardFace === 'front' ? 'Front' : 'Back'} Face Elements
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResetIdFace(cardFace)}
                      style={{ fontSize: '0.7rem', fontWeight: 700, color: '#2563eb', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 6, padding: '3px 8px', cursor: 'pointer' }}
                    >
                      ↺ Reset {cardFace === 'front' ? 'Front' : 'Back'}
                    </button>
                  </div>
                  <p style={{ fontSize: '0.72rem', color: '#64748b', margin: '0 0 10px' }}>
                    Drag items directly on the preview card on the left, or toggle visibility &amp; size below.
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(cardFace === 'front' ? FRONT_ELEMENT_META : BACK_ELEMENT_META).map(item => {
                      const pos = cardFace === 'front'
                        ? idCardLayout.front[item.key as FrontElementKey]
                        : idCardLayout.back[item.key as BackElementKey];
                      const isSel = selectedIdElement === item.key;
                      return (
                        <div
                          key={item.key}
                          onClick={() => setSelectedIdElement(item.key)}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: isSel ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                            background: isSel ? '#eff6ff' : '#fff',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <i className={`fas ${item.icon}`} style={{ color: isSel ? '#2563eb' : '#64748b', fontSize: 12, width: 14 }} />
                              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#1e293b' }}>{item.label}</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontSize: '0.65rem', color: '#64748b', fontFamily: 'monospace' }}>
                                {pos.x}%,{pos.y}%
                              </span>
                              <button
                                type="button"
                                onClick={e => { e.stopPropagation(); handleToggleIdElement(cardFace, item.key); }}
                                style={{
                                  border: 'none',
                                  borderRadius: 5,
                                  padding: '2px 7px',
                                  fontSize: '0.65rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  background: pos.visible ? '#dcfce7' : '#f1f5f9',
                                  color: pos.visible ? '#166534' : '#64748b',
                                }}
                              >
                                {pos.visible ? 'Shown' : 'Hidden'}
                              </button>
                            </div>
                          </div>

                          {isSel && pos.visible && (
                            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid #dbeafe', display: 'flex', alignItems: 'center', gap: 8 }} onClick={e => e.stopPropagation()}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#1e40af', minWidth: 34 }}>Size</span>
                              <input
                                type="range"
                                min={0.75}
                                max={1.3}
                                step={0.05}
                                value={pos.scale ?? 1}
                                onChange={e => handleScaleIdElement(cardFace, item.key, parseFloat(e.target.value))}
                                style={{ flex: 1 }}
                              />
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#1e40af', minWidth: 32, textAlign: 'right' }}>
                                {Math.round((pos.scale ?? 1) * 100)}%
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Card Labels & Text */}
                <div className="portal-card" style={{ padding: 18 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#1e293b', marginBottom: 10 }}>
                    <i className="fas fa-font" style={{ color: '#059669', marginRight: 6 }} />Card Labels
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Front Subtitle</label>
                      <input
                        type="text"
                        value={idCardLayout.headerSubtitle}
                        onChange={e => updateIdCardLayout(prev => ({ ...prev, headerSubtitle: e.target.value }))}
                        style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Session / Academic Year</label>
                      <input
                        type="text"
                        value={idCardLayout.sessionLabel}
                        onChange={e => updateIdCardLayout(prev => ({ ...prev, sessionLabel: e.target.value }))}
                        style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Back Return Notice</label>
                      <input
                        type="text"
                        value={idCardLayout.returnNotice}
                        onChange={e => updateIdCardLayout(prev => ({ ...prev, returnNotice: e.target.value }))}
                        style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Builtin Catalog Tab */}
            {idCardActiveTab === 'catalog' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                  Click a template below. Your school's real data will auto-populate — no uploading needed.
                </p>

                {/* ── Premium Layouts ── */}
                <div style={{ fontWeight: 800, fontSize: '0.68rem', color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <i className="fas fa-star" style={{ fontSize: 10 }} /> Premium Layouts
                  <span style={{ flex: 1, height: 1, background: '#ede9fe' }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  {BUILTIN_TEMPLATES.filter(tmpl => !!tmpl.layout).map(tmpl => (
                    <div
                      key={tmpl.id}
                      onClick={() => { setSelectedBuiltin(tmpl.id); updateConfig('idCardDesign', tmpl.id); }}
                      style={{
                        borderRadius: 12, overflow: 'hidden', cursor: 'pointer', transition: 'all 0.2s',
                        border: selectedBuiltin === tmpl.id ? `2.5px solid ${tmpl.color}` : '2px solid #e2e8f0',
                        boxShadow: selectedBuiltin === tmpl.id ? `0 6px 20px ${tmpl.color}40` : '0 2px 8px rgba(0,0,0,0.06)',
                        transform: selectedBuiltin === tmpl.id ? 'translateY(-2px)' : 'none',
                      }}
                    >
                      {/* Scaled card preview */}
                      <div style={{ width: '100%', aspectRatio: '1.586', overflow: 'hidden', pointerEvents: 'none', position: 'relative' }}>
                        <div style={{ position: 'absolute', inset: 0, transform: 'scale(0.28)', transformOrigin: 'top left', width: '357%', height: '357%' }}>
                          <IdCardFace school={school} student={student} templateUrl={null} builtinTemplate={tmpl} isBack={false} classTerm={t('class')} studentIdTerm="ID Number" />
                        </div>
                      </div>
                      <div style={{ padding: '7px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: selectedBuiltin === tmpl.id ? `${tmpl.color}12` : '#fafafa', borderTop: '1px solid #f1f5f9' }}>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.7rem', color: '#1e293b' }}>{tmpl.name}</div>
                          <div style={{ fontSize: '0.58rem', color: '#7c3aed', fontWeight: 600 }}>Full layout</div>
                        </div>
                        {selectedBuiltin === tmpl.id
                          ? <i className="fas fa-check-circle" style={{ color: tmpl.color, fontSize: 15 }} />
                          : <i className="far fa-circle" style={{ color: '#cbd5e1', fontSize: 15 }} />
                        }
                      </div>
                    </div>
                  ))}
                </div>

                {/* ── Color Themes ── */}
                <div style={{ fontWeight: 800, fontSize: '0.68rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: 8 }}>
                  Color Themes <span style={{ flex: 1, height: 1, background: '#e2e8f0' }} />
                </div>
                {BUILTIN_TEMPLATES.filter(tmpl => !tmpl.layout).map(tmpl => (
                  <div
                    key={tmpl.id}
                    onClick={() => { setSelectedBuiltin(tmpl.id); updateConfig('idCardDesign', tmpl.id); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px',
                      borderRadius: 12, border: selectedBuiltin === tmpl.id ? `2px solid ${tmpl.color}` : '2px solid #e2e8f0',
                      cursor: 'pointer', background: selectedBuiltin === tmpl.id ? `${tmpl.color}0d` : '#fff',
                      transition: 'all 0.2s', boxShadow: selectedBuiltin === tmpl.id ? `0 4px 16px ${tmpl.color}30` : 'none',
                    }}
                  >
                    <div style={{ width: 48, height: 30, borderRadius: 6, background: tmpl.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className={`fas ${tmpl.icon}`} style={{ color: tmpl.accent, fontSize: 14 }}></i>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>{tmpl.name}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Color theme</div>
                    </div>
                    {selectedBuiltin === tmpl.id && <i className="fas fa-check-circle" style={{ color: tmpl.color, fontSize: 18 }}></i>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'certificates' ? (
        /* ─── Certificates Designer ─────────────────────────────────────────── */
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 32, alignItems: 'start', marginTop: 24 }}>
          {/* LEFT: Preview + Student Selector */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Student Selector */}
            <div className="portal-card">
              <div className="portal-card-header" style={{ paddingBottom: 16 }}>
                <h3>Preview Configuration</h3>
                <p>Select a student to preview their certificate with real data.</p>
              </div>
              <div className="portal-card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label className="portal-label">Certificate Title</label>
                    <input
                      type="text"
                      className="portal-input"
                      value={template.config.certTitle}
                      onChange={e => updateConfig('certTitle', e.target.value)}
                      placeholder="e.g. Certificate of Achievement"
                      style={{ fontWeight: 700 }}
                    />
                  </div>
                  <div>
                    <label className="portal-label">Preview Student</label>
                    <select
                      value={selectedCertStudentId}
                      onChange={e => setSelectedCertStudentId(e.target.value)}
                      className="portal-input"
                    >
                      <option value="">Select a student</option>
                      {certStudents.map(s => (
                        <option key={s.id} value={s.id}>{s.name} {s.class ? `· ${s.class.name}` : ''}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Certificate Preview (landscape) */}
            <div style={{ background: '#0f172a', borderRadius: 20, padding: 24, position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ margin: 0, color: 'white', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 12px', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em' }}>LIVE PREVIEW</span>
                  {certPreviewStudent?.name ? `– ${certPreviewStudent.name}` : ''}
                </h3>
              </div>
              {/* Landscape certificate canvas (Drag & Drop) */}
              {(() => {
                const certBuiltin = CERT_BUILTIN.find(c => c.id === selectedCertBuiltin);
                const bgColor = certBuiltin?.bg || (template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a');
                const accentCol = certBuiltin?.accent || '#bfdbfe';
                const studentName = certPreviewStudent?.name || 'Student Full Name';
                const studentClass = certPreviewStudent?.class || `${t('class')} 4A`;
                const logoUrl = school?.logo ? resolveImgUrl(school.logo) : undefined;
                const certAlign = docLayouts.certificates.headerAlign;
                const blocks: Record<string, React.ReactNode> = {
                  header: (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: certAlign === 'center' ? 'center' : certAlign === 'split' ? 'space-between' : 'flex-start', gap: 12, padding: '10px 14px', borderRadius: 8, background: bgColor, color: '#fff' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {template.config.showLogo !== false && (
                          logoUrl ? (
                            <img src={logoUrl} alt="Logo" style={{ width: 40, height: 40, objectFit: 'contain', background: 'rgba(255,255,255,0.9)', borderRadius: 6, padding: 2 }} />
                          ) : (
                            <div style={{ width: 40, height: 40, background: `${accentCol}30`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <i className="fas fa-university" style={{ color: accentCol, fontSize: 18 }}></i>
                            </div>
                          )
                        )}
                        <div style={{ color: accentCol, fontWeight: 900, fontSize: '0.9rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{school?.name || 'Academy Name'}</div>
                      </div>
                      {certAlign === 'split' && (
                        <span style={{ fontSize: '0.65rem', fontWeight: 800, color: accentCol, letterSpacing: '0.12em' }}>OFFICIAL AWARD</span>
                      )}
                    </div>
                  ),
                  title: (
                    <div style={{ textAlign: 'center', padding: '6px 0' }}>
                      <div style={{ color: '#64748b', fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.22em', textTransform: 'uppercase' }}>THIS IS TO CERTIFY THAT</div>
                      <div style={{ color: bgColor, fontSize: '1.15rem', fontWeight: 900, letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: 4 }}>{template.config.certTitle || 'Certificate of Achievement'}</div>
                    </div>
                  ),
                  recipient: (
                    <div style={{ textAlign: 'center', padding: '10px 16px', background: '#f8fafc', borderRadius: 10, border: `1px solid ${bgColor}25` }}>
                      <div style={{ color: '#0f172a', fontSize: '1.5rem', fontWeight: 900, fontStyle: 'italic' }}>{studentName}</div>
                      <div style={{ width: 120, height: 2, background: bgColor, margin: '8px auto' }} />
                      <div style={{ color: '#475569', fontSize: '0.78rem', fontWeight: 600 }}>For outstanding academic excellence — {studentClass}</div>
                    </div>
                  ),
                  footer: (
                    <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 10 }}>
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ width: 90, height: 1, background: '#94a3b8', marginBottom: 4 }} />
                        <div style={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 700 }}>PRINCIPAL</div>
                      </div>
                      {template.config.showStamp && (
                        <div style={{ width: 48, height: 48, border: `2px double ${bgColor}`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.45rem', fontWeight: 900, color: bgColor, textAlign: 'center' }}>OFFICIAL<br/>SEAL</div>
                      )}
                      {template.config.enableQR && (
                        <img
                          src={`${BASE_URL}/api/qr/document-qr?type=CERTIFICATE&ref=CERT-${new Date().getFullYear()}-001&school=${encodeURIComponent(schoolCodeForQr)}&student=${encodeURIComponent(certPreviewStudent?.studentId || student?.studentId || 'STU-1004')}`}
                          alt="Verify Certificate QR"
                          title="Scannable Cryptographic Verification QR"
                          style={{ width: 52, height: 52, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', padding: 2 }}
                        />
                      )}
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ width: 90, height: 1, background: '#94a3b8', marginBottom: 4 }} />
                        <div style={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 700 }}>DATE</div>
                      </div>
                    </div>
                  ),
                };
                return (
                  <DraggableDocCanvas
                    layout={docLayouts.certificates}
                    accentColor={bgColor}
                    blocks={blocks}
                    editable={certActiveTab === 'upload'}
                    onReorder={(from, to) => reorderDocSection('certificates', from, to)}
                    maxWidth={600}
                  />
                );
              })()}
              {/* Info chips */}
              {certPreviewStudent && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 20 }}>
                  {[
                    { icon: 'fa-user', label: 'Name', value: certPreviewStudent.name },
                    { icon: 'fa-hashtag', label: 'ID', value: certPreviewStudent.studentId },
                    { icon: 'fa-chalkboard-teacher', label: t('class'), value: certPreviewStudent.class },
                  ].filter(c => c.value).map(chip => (
                    <div key={chip.label} style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 8, padding: '5px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <i className={`fas ${chip.icon}`} style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.7rem' }}></i>
                      <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.65rem', fontWeight: 600 }}>{chip.label}</span>
                      <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: 700 }}>{chip.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Template Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Sub-tabs */}
            <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0' }}>
              {(['upload', 'catalog'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setCertActiveTab(tab)}
                  style={{
                    flex: 1, padding: '10px 8px', fontWeight: 700, fontSize: '0.85rem',
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: certActiveTab === tab ? '#2563eb' : '#64748b',
                    borderBottom: certActiveTab === tab ? '2px solid #2563eb' : '2px solid transparent',
                    marginBottom: -2, transition: 'all 0.2s'
                  }}
                >
                  <i className={`fas ${tab === 'upload' ? 'fa-arrows-alt' : 'fa-th-large'}`} style={{ marginRight: 6 }}></i>
                  {tab === 'upload' ? 'Drag & Drop Designer' : 'Built-in Catalog'}
                </button>
              ))}
            </div>

            {certActiveTab === 'upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <DocLayoutSidebar
                  layout={docLayouts.certificates}
                  accentColor={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a'}
                  onReorder={(from, to) => reorderDocSection('certificates', from, to)}
                  onToggleSection={id => toggleDocSection('certificates', id)}
                  onChangeLayoutProp={(k, v) => changeDocLayoutProp('certificates', k, v)}
                  onReset={() => resetDocLayout('certificates')}
                />
                <div className="portal-card" style={{ padding: 18 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>
                    <i className="fas fa-sliders-h" style={{ color: '#2563eb', marginRight: 6 }} />Certificate Customization
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Certificate Title</label>
                      <input
                        type="text"
                        value={template.config.certTitle || 'Certificate of Achievement'}
                        onChange={e => updateConfig('certTitle', e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Accent / Border Color</label>
                      <input
                        type="color"
                        value={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a'}
                        onChange={e => updateConfig('primaryColor', e.target.value)}
                        style={{ width: '100%', height: 34, borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Footer / Endorsement Text</label>
                      <input
                        type="text"
                        value={template.config.footerText || ''}
                        onChange={e => updateConfig('footerText', e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                      />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                      {[
                        { key: 'showLogo', label: 'Show School Logo' },
                        { key: 'showStamp', label: 'Show Official School Seal' },
                        { key: 'enableQR', label: 'Embed Verification QR Code' },
                      ].map(opt => (
                        <label key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(template.config[opt.key])}
                            onChange={e => updateConfig(opt.key, e.target.checked)}
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {certActiveTab === 'catalog' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                  Choose a built-in certificate theme. School branding and student info is auto-populated.
                </p>
                {CERT_BUILTIN.map(cert => (
                  <div
                    key={cert.id}
                    onClick={() => { setSelectedCertBuiltin(cert.id); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px',
                      borderRadius: 12, border: selectedCertBuiltin === cert.id ? `2px solid ${cert.bg}` : '2px solid #e2e8f0',
                      cursor: 'pointer', background: selectedCertBuiltin === cert.id ? '#f8fafc' : '#fff',
                      transition: 'all 0.2s', boxShadow: selectedCertBuiltin === cert.id ? `0 4px 16px ${cert.bg}30` : 'none',
                    }}
                  >
                    <div style={{ width: 48, height: 30, borderRadius: 6, background: cert.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className={`fas ${cert.icon}`} style={{ color: cert.accent, fontSize: 14 }}></i>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>{cert.name}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Theme: {cert.bg}</div>
                    </div>
                    {selectedCertBuiltin === cert.id && (
                      <i className="fas fa-check-circle" style={{ color: cert.bg, fontSize: 18 }}></i>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'reports' ? (
        /* ─── Academic Reports Designer ─────────────────────────────────────────── */
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 32, alignItems: 'start', marginTop: 24 }}>
          {/* LEFT: Live Report Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Preview Config */}
            <div className="portal-card">
              <div className="portal-card-header" style={{ paddingBottom: 16 }}>
                <h3>Preview Configuration</h3>
                <p>Select a {t('student').toLowerCase()} to preview their academic report with real data.</p>
              </div>
              <div className="portal-card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label className="portal-label">Primary Theme Color</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input type="color" value={template.config.primaryColor} onChange={e => updateConfig('primaryColor', e.target.value)}
                        style={{ height: 40, width: 52, padding: 2, borderRadius: 6, border: '1px solid #e2e8f0' }} />
                      <input type="text" className="portal-input" value={template.config.primaryColor} onChange={e => updateConfig('primaryColor', e.target.value)} />
                    </div>
                  </div>
                  <div>
                    <label className="portal-label">Preview {t('student')}</label>
                    <select value={reportPreviewStudentId} onChange={e => setReportPreviewStudentId(e.target.value)} className="portal-input">
                      <option value="">Select a {t('student').toLowerCase()}</option>
                      {reportStudents.map(s => (
                        <option key={s.id} value={s.id}>{s.name}{s.class ? ` · ${s.class.name}` : ''}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Live A4 Report Preview */}
            <div style={{ background: '#0f172a', borderRadius: 20, padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ margin: 0, color: 'white', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 12px', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em' }}>LIVE PREVIEW</span>
                  {reportPreviewStudent?.name ? `– ${reportPreviewStudent.name}` : ''}
                </h3>
              </div>
              {/* A4 portrait canvas (Drag & Drop) */}
              {(() => {
                const rBuiltin = REPORT_BUILTIN.find(r => r.id === selectedReportBuiltin);
                const primaryCol = rBuiltin?.color || (template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a');
                const accentCol = rBuiltin?.accent || '#bfdbfe';
                const logoUrl = school?.logo ? resolveImgUrl(school.logo) : undefined;
                const studentName = reportPreviewStudent?.name || 'Student Full Name';
                const studentClass = reportPreviewStudent?.class || `${t('class')} 4A`;
                const studentId = reportPreviewStudent?.studentId || 'STU-000001';
                const rptAlign = docLayouts.reports.headerAlign;
                const MOCK_SUBJECTS = [
                  { subject: 'Mathematics', mark: 87, grade: 'A', comment: 'Distinction' },
                  { subject: 'English Language', mark: 72, grade: 'B', comment: 'Credit' },
                  { subject: 'Science', mark: 91, grade: 'A+', comment: 'Distinction' },
                  { subject: 'History', mark: 65, grade: 'C', comment: 'Pass' },
                  { subject: 'Geography', mark: 78, grade: 'B+', comment: 'Credit' },
                ];
                const blocks: Record<string, React.ReactNode> = {
                  header: (
                    <div style={{ background: primaryCol, padding: '16px 20px', borderRadius: 8, display: 'flex', flexDirection: rptAlign === 'center' ? 'column' : 'row', alignItems: 'center', justifyContent: rptAlign === 'split' ? 'space-between' : rptAlign === 'center' ? 'center' : 'flex-start', gap: 12, textAlign: rptAlign === 'center' ? 'center' : 'left' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {template.config.showLogo !== false && (
                          logoUrl ? (
                            <img src={logoUrl} alt="Logo" style={{ width: 40, height: 40, objectFit: 'contain', background: 'rgba(255,255,255,0.92)', borderRadius: 6, padding: 2 }} />
                          ) : (
                            <div style={{ width: 40, height: 40, background: `${accentCol}30`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <i className="fas fa-university" style={{ color: accentCol, fontSize: 18 }}></i>
                            </div>
                          )
                        )}
                        <div>
                          <div style={{ color: '#fff', fontWeight: 900, fontSize: '0.9rem', letterSpacing: '0.05em' }}>{school?.name || 'Academy Name'}</div>
                          <div style={{ color: `${accentCol}cc`, fontSize: '0.62rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em' }}>Academic Achievement Report</div>
                        </div>
                      </div>
                      {rptAlign === 'split' && (
                        <span style={{ fontSize: '0.62rem', fontWeight: 800, color: accentCol, padding: '3px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.12)' }}>TERM 1 • {new Date().getFullYear()}</span>
                      )}
                    </div>
                  ),
                  studentInfo: (
                    <div style={{ background: `${accentCol}35`, padding: '10px 14px', borderRadius: 8, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: '0.74rem', fontWeight: 700, color: primaryCol }}>
                      <span>{studentName}</span>
                      <span>{studentClass}</span>
                      <span>ID: {studentId}</span>
                    </div>
                  ),
                  gradesTable: (
                    <PaginatedTable style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem' }}>
                      <thead>
                        <tr style={{ borderBottom: `2px solid ${primaryCol}` }}>
                          <th style={{ textAlign: 'left', padding: '6px 4px', color: primaryCol, fontWeight: 900 }}>Subject</th>
                          <th style={{ textAlign: 'center', padding: '6px 4px', color: primaryCol, fontWeight: 900 }}>Mark</th>
                          <th style={{ textAlign: 'center', padding: '6px 4px', color: primaryCol, fontWeight: 900 }}>Grade</th>
                          <th style={{ textAlign: 'left', padding: '6px 4px', color: primaryCol, fontWeight: 900 }}>Comment</th>
                        </tr>
                      </thead>
                      <tbody>
                        {MOCK_SUBJECTS.map((s, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : `${accentCol}18` }}>
                            <td style={{ padding: '7px 4px', fontWeight: 700, color: '#1e293b' }}>{s.subject}</td>
                            <td style={{ textAlign: 'center', fontWeight: 900, color: s.mark >= 80 ? '#059669' : s.mark >= 60 ? '#d97706' : '#dc2626' }}>{s.mark}%</td>
                            <td style={{ textAlign: 'center', fontWeight: 900, color: primaryCol }}>{s.grade}</td>
                            <td style={{ padding: '7px 4px', color: '#64748b' }}>{s.comment}</td>
                          </tr>
                        ))}
                      </tbody>
                    </PaginatedTable>
                  ),
                  summary: (
                    <div style={{ fontSize: '0.72rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {template.config.showAttendance && (
                        <div>
                          <div style={{ fontWeight: 800, color: '#475569', marginBottom: 4 }}>Attendance — 88% (132 of 150 days present)</div>
                          <div style={{ background: '#f1f5f9', borderRadius: 6, height: 8, overflow: 'hidden' }}>
                            <div style={{ width: '88%', height: '100%', background: primaryCol, borderRadius: 6 }}></div>
                          </div>
                        </div>
                      )}
                      {template.config.showRanking && (
                        <div style={{ display: 'flex', gap: 12, fontSize: '0.72rem', color: '#334155', fontWeight: 700 }}>
                          <span>Class Average: <strong style={{ color: primaryCol }}>78.6%</strong></span>
                          <span>Position: <strong style={{ color: '#059669' }}>3rd / 32</strong></span>
                        </div>
                      )}
                    </div>
                  ),
                  footer: (
                    <div>
                      <div style={{ paddingTop: 10, borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ width: 90, height: 1, background: '#cbd5e1', marginBottom: 4 }}></div>
                          <div style={{ fontSize: '0.55rem', fontWeight: 700, color: '#94a3b8' }}>PRINCIPAL</div>
                        </div>
                        {template.config.showStamp && (
                          <div style={{ width: 48, height: 48, border: `2px double ${primaryCol}`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.45rem', fontWeight: 900, color: primaryCol, transform: 'rotate(-12deg)', opacity: 0.65, textAlign: 'center' }}>OFFICIAL<br/>STAMP</div>
                        )}
                        {template.config.enableQR && (
                          <img
                            src={`${BASE_URL}/api/qr/document-qr?type=REPORT_CARD&ref=RPT-${new Date().getFullYear()}-T1&school=${encodeURIComponent(schoolCodeForQr)}&student=${encodeURIComponent(reportPreviewStudent?.studentId || student?.studentId || 'STU-1004')}`}
                            alt="Verify Report Card QR"
                            title="Scannable Cryptographic Verification QR"
                            style={{ width: 52, height: 52, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', padding: 2 }}
                          />
                        )}
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ width: 90, height: 1, background: '#cbd5e1', marginBottom: 4 }}></div>
                          <div style={{ fontSize: '0.55rem', fontWeight: 700, color: '#94a3b8' }}>CLASS TEACHER</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'center', fontSize: '0.55rem', color: '#94a3b8', marginTop: 8, fontStyle: 'italic' }}>{template.config.footerText}</div>
                    </div>
                  ),
                };
                return (
                  <DraggableDocCanvas
                    layout={docLayouts.reports}
                    accentColor={primaryCol}
                    blocks={blocks}
                    editable={reportActiveTab === 'upload'}
                    onReorder={(from, to) => reorderDocSection('reports', from, to)}
                    maxWidth={560}
                  />
                );
              })()}
              {/* Info chips */}
              {reportPreviewStudent && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 20 }}>
                  {[
                    { icon: 'fa-user', label: 'Name', value: reportPreviewStudent.name },
                    { icon: 'fa-hashtag', label: 'ID', value: reportPreviewStudent.studentId },
                    { icon: 'fa-chalkboard-teacher', label: t('class'), value: reportPreviewStudent.class },
                  ].filter(c => c.value).map(chip => (
                    <div key={chip.label} style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 8, padding: '5px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <i className={`fas ${chip.icon}`} style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.7rem' }}></i>
                      <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.65rem', fontWeight: 600 }}>{chip.label}</span>
                      <span style={{ color: '#fff', fontSize: '0.75rem', fontWeight: 700 }}>{chip.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Template Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Sub-tabs */}
            <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0' }}>
              {(['upload', 'catalog'] as const).map(tab => (
                <button key={tab} type="button" onClick={() => setReportActiveTab(tab)}
                  style={{ flex: 1, padding: '10px 8px', fontWeight: 700, fontSize: '0.85rem', background: 'none', border: 'none', cursor: 'pointer',
                    color: reportActiveTab === tab ? '#2563eb' : '#64748b',
                    borderBottom: reportActiveTab === tab ? '2px solid #2563eb' : '2px solid transparent',
                    marginBottom: -2, transition: 'all 0.2s' }}>
                  <i className={`fas ${tab === 'upload' ? 'fa-arrows-alt' : 'fa-th-large'}`} style={{ marginRight: 6 }}></i>
                  {tab === 'upload' ? 'Drag & Drop Designer' : 'Built-in Catalog'}
                </button>
              ))}
            </div>

            {reportActiveTab === 'upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <DocLayoutSidebar
                  layout={docLayouts.reports}
                  accentColor={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a'}
                  onReorder={(from, to) => reorderDocSection('reports', from, to)}
                  onToggleSection={id => toggleDocSection('reports', id)}
                  onChangeLayoutProp={(k, v) => changeDocLayoutProp('reports', k, v)}
                  onReset={() => resetDocLayout('reports')}
                />
                <div className="portal-card" style={{ padding: 18 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>
                    <i className="fas fa-sliders-h" style={{ color: '#2563eb', marginRight: 6 }} />Report Layout &amp; Colors
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Primary Color</label>
                      <input
                        type="color"
                        value={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a'}
                        onChange={e => updateConfig('primaryColor', e.target.value)}
                        style={{ width: '100%', height: 34, borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Secondary Color</label>
                      <input
                        type="color"
                        value={template.config.secondaryColor?.startsWith('#') ? template.config.secondaryColor : '#2c5282'}
                        onChange={e => updateConfig('secondaryColor', e.target.value)}
                        style={{ width: '100%', height: 34, borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                      />
                    </div>
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Footer / Validity Note</label>
                    <input
                      type="text"
                      value={template.config.footerText || ''}
                      onChange={e => updateConfig('footerText', e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {[
                      { key: 'showLogo', label: 'Show School Logo in Header' },
                      { key: 'showStudentPhoto', label: 'Show Student Photo' },
                      { key: 'showAttendance', label: 'Include Attendance Summary' },
                      { key: 'showRanking', label: 'Show Class Position / Ranking' },
                      { key: 'showStamp', label: 'Show Official School Stamp' },
                      { key: 'enableQR', label: 'Embed Verification QR Code' },
                    ].map(opt => (
                      <label key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(template.config[opt.key])}
                          onChange={e => updateConfig(opt.key, e.target.checked)}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {reportActiveTab === 'catalog' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>Choose a built-in report theme. School branding, colors, and student data are auto-populated.</p>
                {REPORT_BUILTIN.map(rpt => (
                  <div key={rpt.id}
                    onClick={() => { setSelectedReportBuiltin(rpt.id); updateConfig('primaryColor', rpt.color); }}
                    style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderRadius: 12,
                      border: selectedReportBuiltin === rpt.id ? `2px solid ${rpt.color}` : '2px solid #e2e8f0',
                      cursor: 'pointer', background: selectedReportBuiltin === rpt.id ? '#f8fafc' : '#fff',
                      transition: 'all 0.2s', boxShadow: selectedReportBuiltin === rpt.id ? `0 4px 16px ${rpt.color}30` : 'none' }}>
                    <div style={{ width: 48, height: 30, borderRadius: 6, background: rpt.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className={`fas ${rpt.icon}`} style={{ color: rpt.accent, fontSize: 14 }}></i>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>{rpt.name}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Theme: {rpt.color}</div>
                    </div>
                    {selectedReportBuiltin === rpt.id && <i className="fas fa-check-circle" style={{ color: rpt.color, fontSize: 18 }}></i>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

      ) : activeTab === 'receipts' ? (
        /* ─── Receipts Designer ──────────────────────────────────────────────── */
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 32, alignItems: 'start', marginTop: 24 }}>
          {/* LEFT: Live Receipt Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Preview Config */}
            <div className="portal-card">
              <div className="portal-card-header" style={{ paddingBottom: 16 }}>
                <h3>Preview Configuration</h3>
                <p>Adjust settings and see your receipt design update in real-time below.</p>
              </div>
              <div className="portal-card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
                  <div>
                    <label className="portal-label">Primary Color</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input type="color" value={template.config.primaryColor} onChange={e => updateConfig('primaryColor', e.target.value)} style={{ height: 40, width: 44, padding: 2, borderRadius: 6, border: '1px solid #e2e8f0' }} />
                      <input type="text" className="portal-input" value={template.config.primaryColor} onChange={e => updateConfig('primaryColor', e.target.value)} />
                    </div>
                  </div>
                  <div>
                    <label className="portal-label">Receipt Prefix</label>
                    <input type="text" className="portal-input" value={template.config.receiptPrefix} onChange={e => updateConfig('receiptPrefix', e.target.value)} />
                  </div>
                  <div>
                    <label className="portal-label">School Name Override</label>
                    <input type="text" className="portal-input" placeholder={school?.name || 'Auto from settings'} />
                  </div>
                </div>
              </div>
            </div>

            {/* Live Receipt Preview */}
            <div style={{ background: '#0f172a', borderRadius: 20, padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ margin: 0, color: 'white', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 12px', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em' }}>LIVE PREVIEW</span>
                </h3>
              </div>
              {/* Receipt canvas (Drag & Drop) */}
              {(() => {
                const isFiscalThermal = selectedReceiptBuiltin === 'fiscal-thermal';
                const rBuiltin = RECEIPT_BUILTIN.find(r => r.id === selectedReceiptBuiltin);
                const primaryCol = rBuiltin?.color || (template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e293b');
                const accentCol = rBuiltin?.accent || '#f1f5f9';
                const logoUrl = receiptLogoUrl ? resolveImgUrl(receiptLogoUrl) : school?.logo ? resolveImgUrl(school.logo) : undefined;
                const rcpAlign = docLayouts.receipts.headerAlign;
                const MOCK_ITEMS = [
                  { desc: 'School Fees — Term 1', amount: 350.00 },
                  { desc: 'Development Levy', amount: 50.00 },
                  { desc: 'Sports Fund', amount: 25.00 },
                  { desc: 'Library Fee', amount: 15.00 },
                ];
                const total = MOCK_ITEMS.reduce((s, i) => s + i.amount, 0);

                if (isFiscalThermal) {
                  const fiscalBlocks: Record<string, React.ReactNode> = {
                    header: (
                      <div style={{ textAlign: 'center', fontFamily: 'monospace', borderBottom: '1px dashed #cbd5e1', paddingBottom: 10 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>{school?.name || 'Academy Name'}</div>
                        {school?.address && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{school.address}</div>}
                        {school?.phone && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Tel: {school.phone}</div>}
                        {school?.taxNumber && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>TIN: {school.taxNumber}</div>}
                        <div style={{ fontWeight: 700, fontSize: '0.78rem', marginTop: 6, color: '#4f46e5', textTransform: 'uppercase' }}>
                          {school?.receiptHeader || 'OFFICIAL FISCAL RECEIPT'}
                        </div>
                      </div>
                    ),
                    payerInfo: (
                      <div style={{ fontFamily: 'monospace', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Receipt No:</span><strong>{template.config.receiptPrefix}2026-00491</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Date / Time:</span><span>{new Date().toLocaleDateString()}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Student:</span><strong>Tinashe Marange (4A)</strong>
                        </div>
                      </div>
                    ),
                    items: (
                      <div style={{ fontFamily: 'monospace', fontSize: '0.78rem', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', padding: '6px 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {MOCK_ITEMS.map((item, i) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>{item.desc}</span>
                            <span>${item.amount.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    ),
                    amountPaid: (
                      <div style={{ fontFamily: 'monospace', display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
                        <span>TOTAL RECEIVED:</span>
                        <span>${total.toFixed(2)} USD</span>
                      </div>
                    ),
                    footer: (
                      <div style={{ fontFamily: 'monospace', textAlign: 'center', borderTop: '1px dashed #cbd5e1', paddingTop: 10 }}>
                        {template.config.enableQR && (
                          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                            <img
                              src={`${BASE_URL}/api/qr/document-qr?type=RECEIPT&ref=${encodeURIComponent((template.config.receiptPrefix || 'REC-') + '2026-00491')}&school=${encodeURIComponent(schoolCodeForQr)}&student=STU-1004&amount=${total.toFixed(2)}`}
                              alt="Verify Fiscal Receipt QR"
                              style={{ width: 58, height: 58, borderRadius: 4, border: '1px solid #cbd5e1', background: '#fff', padding: 2 }}
                            />
                          </div>
                        )}
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                          {school?.receiptFooter || template.config.footerText || 'Thank you for your timely settlement. All school fees are strictly non-refundable.'}
                        </div>
                      </div>
                    ),
                  };

                  return (
                    <DraggableDocCanvas
                      layout={docLayouts.receipts}
                      accentColor="#4f46e5"
                      blocks={fiscalBlocks}
                      editable={receiptActiveTab === 'upload'}
                      onReorder={(from, to) => reorderDocSection('receipts', from, to)}
                      maxWidth={360}
                    />
                  );
                }
                const blocks: Record<string, React.ReactNode> = {
                  header: (
                    <div style={{ background: primaryCol, padding: '14px 18px', borderRadius: 8, display: 'flex', flexDirection: rcpAlign === 'center' ? 'column' : 'row', alignItems: 'center', justifyContent: rcpAlign === 'split' ? 'space-between' : rcpAlign === 'center' ? 'center' : 'flex-start', gap: 12, textAlign: rcpAlign === 'center' ? 'center' : 'left' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {template.config.showLogo !== false && (
                          logoUrl ? (
                            <img src={logoUrl} alt="Logo" style={{ width: 38, height: 38, objectFit: 'contain', background: 'rgba(255,255,255,0.92)', borderRadius: 6, padding: 2 }} />
                          ) : (
                            <div style={{ width: 38, height: 38, background: `${accentCol}30`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <i className="fas fa-university" style={{ color: accentCol, fontSize: 16 }}></i>
                            </div>
                          )
                        )}
                        <div>
                          <div style={{ color: '#fff', fontWeight: 900, fontSize: '0.88rem' }}>{school?.name || 'Academy Name'}</div>
                          <div style={{ color: `${accentCol}cc`, fontSize: '0.6rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Official Payment Receipt</div>
                        </div>
                      </div>
                      {rcpAlign === 'split' && (
                        <span style={{ fontSize: '0.68rem', fontWeight: 800, color: accentCol }}>{template.config.receiptPrefix}10234</span>
                      )}
                    </div>
                  ),
                  payerInfo: (
                    <div>
                      <div style={{ background: accentCol, padding: '7px 12px', borderRadius: 6, display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', fontWeight: 800, color: primaryCol, marginBottom: 8 }}>
                        <span>Receipt No: <strong>{template.config.receiptPrefix}10234</strong></span>
                        <span>Date: {new Date().toLocaleDateString()}</span>
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#475569', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                        <div><span style={{ fontWeight: 900, color: '#1e293b' }}>Student:</span> Jane Doe</div>
                        <div><span style={{ fontWeight: 900, color: '#1e293b' }}>Class:</span> Form 4A</div>
                        <div><span style={{ fontWeight: 900, color: '#1e293b' }}>ID:</span> STU-000001</div>
                        <div><span style={{ fontWeight: 900, color: '#1e293b' }}>Mode:</span> Cash</div>
                      </div>
                    </div>
                  ),
                  items: (
                    <PaginatedTable style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem' }}>
                      <thead>
                        <tr style={{ borderBottom: `2px solid ${primaryCol}` }}>
                          <th style={{ textAlign: 'left', padding: '5px 2px', color: primaryCol, fontWeight: 900 }}>Description</th>
                          <th style={{ textAlign: 'right', padding: '5px 2px', color: primaryCol, fontWeight: 900 }}>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {MOCK_ITEMS.map((item, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '6px 2px', color: '#374151' }}>{item.desc}</td>
                            <td style={{ textAlign: 'right', fontWeight: 800, color: '#1e293b', padding: '6px 2px' }}>${item.amount.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </PaginatedTable>
                  ),
                  amountPaid: (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 8, background: primaryCol, color: '#fff' }}>
                      <span style={{ fontWeight: 900, fontSize: '0.78rem' }}>TOTAL PAID</span>
                      <span style={{ fontWeight: 900, fontSize: '1.05rem' }}>${total.toFixed(2)}</span>
                    </div>
                  ),
                  footer: (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ width: 80, height: 1, background: '#cbd5e1', marginBottom: 4 }}></div>
                          <div style={{ fontSize: '0.52rem', fontWeight: 700, color: '#94a3b8' }}>BURSAR</div>
                        </div>
                        {template.config.showStamp && (
                          <div style={{ width: 46, height: 46, border: `2px double ${primaryCol}`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.42rem', fontWeight: 900, color: primaryCol, transform: 'rotate(-12deg)', opacity: 0.65, textAlign: 'center' }}>PAID<br/>STAMP</div>
                        )}
                        {template.config.enableQR && (
                          <img
                            src={`${BASE_URL}/api/qr/document-qr?type=RECEIPT&ref=${encodeURIComponent((template.config.receiptPrefix || 'REC-') + '2026-001')}&school=${encodeURIComponent(schoolCodeForQr)}&student=STU-1004&amount=580.00`}
                            alt="Verify Receipt QR"
                            title="Scannable Cryptographic Verification QR"
                            style={{ width: 52, height: 52, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', padding: 2 }}
                          />
                        )}
                      </div>
                      <div style={{ textAlign: 'center', fontSize: '0.55rem', color: '#94a3b8', marginTop: 8, fontStyle: 'italic' }}>{template.config.footerText}</div>
                    </div>
                  ),
                };
                return (
                  <DraggableDocCanvas
                    layout={docLayouts.receipts}
                    accentColor={primaryCol}
                    blocks={blocks}
                    editable={receiptActiveTab === 'upload'}
                    onReorder={(from, to) => reorderDocSection('receipts', from, to)}
                    maxWidth={440}
                  />
                );
              })()}
            </div>
          </div>

          {/* RIGHT: Template Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Sub-tabs */}
            <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0' }}>
              {(['upload', 'catalog'] as const).map(tab => (
                <button key={tab} type="button" onClick={() => setReceiptActiveTab(tab)}
                  style={{ flex: 1, padding: '10px 8px', fontWeight: 700, fontSize: '0.85rem', background: 'none', border: 'none', cursor: 'pointer',
                    color: receiptActiveTab === tab ? '#059669' : '#64748b',
                    borderBottom: receiptActiveTab === tab ? '2px solid #059669' : '2px solid transparent',
                    marginBottom: -2, transition: 'all 0.2s' }}>
                  <i className={`fas ${tab === 'upload' ? 'fa-arrows-alt' : 'fa-th-large'}`} style={{ marginRight: 6 }}></i>
                  {tab === 'upload' ? 'Drag & Drop Designer' : 'Built-in Catalog'}
                </button>
              ))}
            </div>

            {receiptActiveTab === 'upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <DocLayoutSidebar
                  layout={docLayouts.receipts}
                  accentColor={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#059669'}
                  onReorder={(from, to) => reorderDocSection('receipts', from, to)}
                  onToggleSection={id => toggleDocSection('receipts', id)}
                  onChangeLayoutProp={(k, v) => changeDocLayoutProp('receipts', k, v)}
                  onReset={() => resetDocLayout('receipts')}
                />
                <div className="portal-card" style={{ padding: 18 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>
                    <i className="fas fa-sliders-h" style={{ color: '#059669', marginRight: 6 }} />Receipt Formatting
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Receipt Number Prefix</label>
                      <input
                        type="text"
                        value={template.config.receiptPrefix || 'REC-'}
                        onChange={e => updateConfig('receiptPrefix', e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Accent Color</label>
                      <input
                        type="color"
                        value={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#14532d'}
                        onChange={e => updateConfig('primaryColor', e.target.value)}
                        style={{ width: '100%', height: 34, borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Receipt Footer Note</label>
                      <input
                        type="text"
                        value={template.config.footerText || ''}
                        onChange={e => updateConfig('footerText', e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                      />
                    </div>
                    {[
                      { key: 'showLogo', label: 'Show School Logo' },
                      { key: 'showStamp', label: 'Show Paid Stamp' },
                      { key: 'enableQR', label: 'Embed Payment Verification QR' },
                    ].map(opt => (
                      <label key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(template.config[opt.key])}
                          onChange={e => updateConfig(opt.key, e.target.checked)}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {receiptActiveTab === 'catalog' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>Choose a built-in receipt theme. School branding and billing data are auto-populated.</p>
                {RECEIPT_BUILTIN.map(rcp => (
                  <div key={rcp.id}
                    onClick={() => {
                      setSelectedReceiptBuiltin(rcp.id);
                      setReceiptLogoUrl(null);
                      updateConfig('primaryColor', rcp.color);
                      updateConfig('receiptDesign', rcp.id);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderRadius: 12,
                      border: selectedReceiptBuiltin === rcp.id ? `2px solid ${rcp.color}` : '2px solid #e2e8f0',
                      cursor: 'pointer', background: selectedReceiptBuiltin === rcp.id ? '#f8fafc' : '#fff',
                      transition: 'all 0.2s', boxShadow: selectedReceiptBuiltin === rcp.id ? `0 4px 16px ${rcp.color}30` : 'none' }}>
                    <div style={{ width: 48, height: 30, borderRadius: 6, background: rcp.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className={`fas ${rcp.icon}`} style={{ color: rcp.accent, fontSize: 14 }}></i>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>{rcp.name}</div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Theme: {rcp.color}</div>
                    </div>
                    {selectedReceiptBuiltin === rcp.id && <i className="fas fa-check-circle" style={{ color: rcp.color, fontSize: 18 }}></i>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'invoices' ? (
        /* ─── Invoices Designer ──────────────────────────────────────────────── */
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 32, alignItems: 'start', marginTop: 24 }}>
          {/* LEFT: Live Invoice Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div className="portal-card">
              <div className="portal-card-header" style={{ paddingBottom: 16 }}>
                <h3>Preview Configuration</h3>
                <p>Select a design and adjust settings to preview how group invoices will look.</p>
              </div>
              <div className="portal-card-body">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label className="portal-label">Primary Color</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input type="color" value={template.config.primaryColor} onChange={e => updateConfig('primaryColor', e.target.value)} style={{ height: 40, width: 44, padding: 2, borderRadius: 6, border: '1px solid #e2e8f0' }} />
                      <input type="text" className="portal-input" value={template.config.primaryColor} onChange={e => updateConfig('primaryColor', e.target.value)} />
                    </div>
                  </div>
                  <div>
                    <label className="portal-label">School Name Override</label>
                    <input type="text" className="portal-input" placeholder={school?.name || 'Auto from settings'} />
                  </div>
                </div>
              </div>
            </div>

            {/* Live Invoice Preview */}
            <div style={{ background: '#0f172a', borderRadius: 20, padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ margin: 0, color: 'white', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 12px', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em' }}>LIVE PREVIEW</span>
                </h3>
              </div>
              {(() => {
                const iBuiltin = INVOICE_BUILTIN.find(i => i.id === selectedInvoiceBuiltin) || INVOICE_BUILTIN[0];
                const primaryCol = (template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : iBuiltin.color);
                const accentCol = iBuiltin.accent;
                const logoUrl = invoiceLogoUrl ? resolveImgUrl(invoiceLogoUrl) : school?.logo ? resolveImgUrl(school.logo) : undefined;
                const invAlign = docLayouts.invoices.headerAlign;
                const MOCK_ITEMS = [
                  { desc: 'Tuition Fee', amount: 500.00 },
                  { desc: 'Library Fee', amount: 50.00 },
                  { desc: 'Sports Fee', amount: 30.00 },
                ];
                const total = MOCK_ITEMS.reduce((s, i) => s + i.amount, 0);

                const blocks: Record<string, React.ReactNode> = {
                  header: (
                    <div style={{ display: 'flex', flexDirection: invAlign === 'center' ? 'column' : 'row', justifyContent: invAlign === 'split' ? 'space-between' : invAlign === 'center' ? 'center' : 'flex-start', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottom: `2px solid ${accentCol}`, textAlign: invAlign === 'center' ? 'center' : 'left' }}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        {template.config.showLogo !== false && (
                          logoUrl ? (
                            <img src={logoUrl} alt="Logo" style={{ width: 44, height: 44, objectFit: 'contain' }} />
                          ) : (
                            <div style={{ width: 44, height: 44, background: primaryCol, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <i className="fas fa-university" style={{ color: '#fff', fontSize: 18 }}></i>
                            </div>
                          )
                        )}
                        <div>
                          <div style={{ color: primaryCol, fontWeight: 900, fontSize: '1.1rem' }}>{school?.name || 'Academy Name'}</div>
                          <div style={{ color: '#64748b', fontSize: '0.72rem' }}>{school?.address || '123 Education Lane'}</div>
                        </div>
                      </div>
                      <div style={{ textAlign: invAlign === 'center' ? 'center' : 'right' }}>
                        <div style={{ color: primaryCol, fontWeight: 900, fontSize: '1.3rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>INVOICE</div>
                        <div style={{ color: '#64748b', fontSize: '0.72rem' }}>INV-{new Date().getFullYear()}-001</div>
                      </div>
                    </div>
                  ),
                  billTo: (
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 14px', background: accentCol, borderRadius: 8 }}>
                      <div>
                        <div style={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Bill To</div>
                        <div style={{ fontWeight: 800, color: '#1e293b', fontSize: '0.88rem', marginTop: 2 }}>John Doe</div>
                        <div style={{ fontSize: '0.72rem', color: '#475569' }}>Form 4A • STU-1004</div>
                      </div>
                      <div style={{ textAlign: 'right', fontSize: '0.72rem', color: '#475569' }}>
                        <div><strong>Date:</strong> {new Date().toLocaleDateString()}</div>
                        <div style={{ marginTop: 3 }}><strong>Due Date:</strong> {new Date(Date.now() + 14 * 86400000).toLocaleDateString()}</div>
                      </div>
                    </div>
                  ),
                  lineItems: (
                    <PaginatedTable style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                      <thead>
                        <tr style={{ borderBottom: `2px solid ${primaryCol}` }}>
                          <th style={{ textAlign: 'left', padding: '6px 4px', color: primaryCol, fontWeight: 900 }}>Description</th>
                          <th style={{ textAlign: 'right', padding: '6px 4px', color: primaryCol, fontWeight: 900 }}>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {MOCK_ITEMS.map((item, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '8px 4px', color: '#374151', fontWeight: 600 }}>{item.desc}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: '#1e293b', padding: '8px 4px' }}>${item.amount.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </PaginatedTable>
                  ),
                  totals: (
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <div style={{ width: 210 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 4px', borderBottom: '1px solid #f1f5f9', fontSize: '0.78rem' }}>
                          <span style={{ color: '#64748b', fontWeight: 600 }}>Subtotal</span>
                          <span style={{ color: '#1e293b', fontWeight: 700 }}>${total.toFixed(2)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 10px', background: primaryCol, color: '#fff', borderRadius: 6, marginTop: 8, alignItems: 'center' }}>
                          <span style={{ fontWeight: 800, fontSize: '0.76rem' }}>TOTAL DUE</span>
                          <span style={{ fontWeight: 900, fontSize: '1.08rem' }}>${total.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  ),
                  footer: (
                    <div style={{ padding: '10px 14px', background: accentCol, borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                      <div style={{ fontSize: '0.68rem', color: '#64748b', fontStyle: 'italic' }}>
                        {template.config.footerText || 'Thank you for your business.'}
                      </div>
                      {template.config.enableQR && (
                        <img
                          src={`${BASE_URL}/api/qr/document-qr?type=INVOICE&ref=INV-${new Date().getFullYear()}-001&school=${encodeURIComponent(schoolCodeForQr)}&student=STU-1004&amount=580.00`}
                          alt="Verify Invoice QR"
                          title="Scannable Cryptographic Verification QR"
                          style={{ width: 52, height: 52, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', padding: 2 }}
                        />
                      )}
                    </div>
                  ),
                };

                return (
                  <DraggableDocCanvas
                    layout={docLayouts.invoices}
                    accentColor={primaryCol}
                    blocks={blocks}
                    editable={invoiceActiveTab === 'upload'}
                    onReorder={(from, to) => reorderDocSection('invoices', from, to)}
                    maxWidth={540}
                  />
                );
              })()}
            </div>
          </div>

          {/* RIGHT: Template Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Sub-tabs */}
            <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0' }}>
              {(['upload', 'catalog'] as const).map(tab => (
                <button key={tab} type="button" onClick={() => setInvoiceActiveTab(tab)}
                  style={{ flex: 1, padding: '10px 8px', fontWeight: 700, fontSize: '0.85rem', background: 'none', border: 'none', cursor: 'pointer',
                    color: invoiceActiveTab === tab ? '#0ea5e9' : '#64748b',
                    borderBottom: invoiceActiveTab === tab ? '2px solid #0ea5e9' : '2px solid transparent',
                    marginBottom: -2, transition: 'all 0.2s' }}>
                  <i className={`fas ${tab === 'upload' ? 'fa-arrows-alt' : 'fa-th-large'}`} style={{ marginRight: 6 }}></i>
                  {tab === 'upload' ? 'Drag & Drop Designer' : 'Design Presets'}
                </button>
              ))}
            </div>

            {invoiceActiveTab === 'upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <DocLayoutSidebar
                  layout={docLayouts.invoices}
                  accentColor={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#0ea5e9'}
                  onReorder={(from, to) => reorderDocSection('invoices', from, to)}
                  onToggleSection={id => toggleDocSection('invoices', id)}
                  onChangeLayoutProp={(k, v) => changeDocLayoutProp('invoices', k, v)}
                  onReset={() => resetDocLayout('invoices')}
                />
                <div className="portal-card" style={{ padding: 18 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>
                    <i className="fas fa-sliders-h" style={{ color: '#0ea5e9', marginRight: 6 }} />Invoice &amp; Demand Styling
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Primary Theme Color</label>
                      <input
                        type="color"
                        value={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a'}
                        onChange={e => updateConfig('primaryColor', e.target.value)}
                        style={{ width: '100%', height: 34, borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Payment Terms / Footer Note</label>
                      <input
                        type="text"
                        value={template.config.footerText || ''}
                        onChange={e => updateConfig('footerText', e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                      />
                    </div>
                    {[
                      { key: 'showLogo', label: 'Show School Logo' },
                      { key: 'showStamp', label: 'Show Accounts Stamp' },
                      { key: 'enableQR', label: 'Embed Invoice & Demand Verification QR' },
                    ].map(opt => (
                      <label key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(template.config[opt.key])}
                          onChange={e => updateConfig(opt.key, e.target.checked)}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {invoiceActiveTab === 'catalog' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>Select a layout and color theme for system-generated invoices.</p>
                {INVOICE_BUILTIN.map(inv => (
                  <div key={inv.id}
                    onClick={() => { 
                      setSelectedInvoiceBuiltin(inv.id); 
                      updateConfig('invoiceDesign', inv.id);
                      updateConfig('primaryColor', inv.color);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', borderRadius: 12,
                      border: selectedInvoiceBuiltin === inv.id ? `2px solid ${inv.color}` : '2px solid #e2e8f0',
                      cursor: 'pointer', background: selectedInvoiceBuiltin === inv.id ? '#f8fafc' : '#fff',
                      transition: 'all 0.2s', boxShadow: selectedInvoiceBuiltin === inv.id ? `0 4px 16px ${inv.color}30` : 'none' }}>
                    <div style={{ width: 48, height: 30, borderRadius: 6, background: inv.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className={`fas ${inv.icon}`} style={{ color: '#fff', fontSize: 14 }}></i>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>{inv.name}</div>
                    </div>
                    {selectedInvoiceBuiltin === inv.id && <i className="fas fa-check-circle" style={{ color: inv.color, fontSize: 18 }}></i>}
                  </div>
                ))}
              </div>
            )}

            {/* Save Notice */}
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
              <div style={{ fontSize: '0.75rem', color: '#475569', lineHeight: 1.6 }}>
                <i className="fas fa-info-circle" style={{ color: '#3b82f6', marginRight: 6 }}></i>
                Changes made here will apply to all invoices generated from the <strong>Manage Group Invoices</strong> page. Click "Save All Changes" at the top to apply.
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'consultation-notes' ? (
        /* ─── Consultation Notes Designer ──────────────────────────────────────────────── */
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 32, alignItems: 'start', marginTop: 24 }}>
          {/* LEFT: Live Preview */}
          <div className="portal-card" style={{ padding: 24, background: '#f8fafc' }}>
            <div style={{ marginBottom: 20 }}>
                <h3 style={{ margin: 0, fontWeight: 900, fontSize: '1.2rem', color: '#1e293b' }}>Consultation Note Preview</h3>
                <p>Adjust settings and see your consultation note design update in real-time below.</p>
            </div>
            
            {(() => {
              const cBuiltin = CONSULTATION_BUILTIN.find(c => c.id === selectedConsultationBuiltin) || CONSULTATION_BUILTIN[0];
              const primaryCol = template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : cBuiltin.color;
              const accentCol = cBuiltin.accent;
              const clinAlign = docLayouts['consultation-notes'].headerAlign;
              const logoUrl = consultationLogoUrl ? resolveImgUrl(consultationLogoUrl) : school?.logo ? resolveImgUrl(school.logo) : undefined;

              const blocks: Record<string, React.ReactNode> = {
                header: (
                  <div style={{ display: 'flex', flexDirection: clinAlign === 'center' ? 'column' : 'row', justifyContent: clinAlign === 'split' ? 'space-between' : clinAlign === 'center' ? 'center' : 'flex-start', alignItems: 'center', gap: 12, borderBottom: `2px solid ${primaryCol}`, paddingBottom: 14, textAlign: clinAlign === 'center' ? 'center' : 'left' }}>
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                      {template.config.showLogo !== false && (
                        logoUrl ? (
                          <img src={logoUrl} style={{ height: 48, objectFit: 'contain' }} alt="Logo" />
                        ) : (
                          <div style={{ width: 48, height: 48, background: '#f1f5f9', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <i className="fas fa-hospital" style={{ color: primaryCol, fontSize: 20 }}></i>
                          </div>
                        )
                      )}
                      <div>
                        <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#1e293b' }}>{school?.name || 'School Name'}</h2>
                        <div style={{ color: '#64748b', fontSize: '0.75rem', marginTop: 2 }}>{school?.address || 'School Address'} · {school?.phone || 'N/A'}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: clinAlign === 'center' ? 'center' : 'right' }}>
                      <div style={{ fontSize: '1.25rem', fontWeight: 900, color: primaryCol }}>CONSULTATION</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Date: {new Date().toLocaleDateString()}</div>
                    </div>
                  </div>
                ),
                patientInfo: (
                  <div style={{ background: accentCol, padding: 12, borderRadius: 8, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: '0.65rem', color: primaryCol, fontWeight: 700 }}>PATIENT NAME</div>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#1e293b' }}>John Doe</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.65rem', color: primaryCol, fontWeight: 700 }}>CLASS / GRADE</div>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#1e293b' }}>Form 4A</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.65rem', color: primaryCol, fontWeight: 700 }}>VITALS</div>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#1e293b' }}>36.8°C • Normal</div>
                    </div>
                  </div>
                ),
                findings: (
                  <div>
                    <div style={{ fontSize: '0.82rem', color: primaryCol, fontWeight: 700, marginBottom: 8 }}>Clinical Observations &amp; Notes</div>
                    <div style={{ height: 12, background: '#f1f5f9', borderRadius: 4, width: '100%', marginBottom: 8 }}></div>
                    <div style={{ height: 12, background: '#f1f5f9', borderRadius: 4, width: '90%', marginBottom: 14 }}></div>
                    <div style={{ fontSize: '0.82rem', color: primaryCol, fontWeight: 700, marginBottom: 8 }}>Prescription / Recommendations</div>
                    <div style={{ height: 12, background: '#f1f5f9', borderRadius: 4, width: '82%', marginBottom: 6 }}></div>
                    <div style={{ height: 12, background: '#f1f5f9', borderRadius: 4, width: '68%' }}></div>
                  </div>
                ),
                footer: (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 12 }}>
                      <div>
                        <div style={{ borderTop: `1px solid ${primaryCol}`, width: 160, paddingTop: 6, fontSize: '0.75rem', color: primaryCol, textAlign: 'center', fontWeight: 700 }}>
                          Medical Officer Signature
                        </div>
                      </div>
                      {template.config.showStamp && (
                        <div style={{ width: 64, height: 64, border: `2px dashed ${primaryCol}`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: primaryCol, fontSize: '0.62rem', fontWeight: 800, transform: 'rotate(-12deg)', opacity: 0.6, textAlign: 'center' }}>
                          CLINIC<br/>STAMP
                        </div>
                      )}
                      {template.config.enableQR && (
                        <img
                          src={`${BASE_URL}/api/qr/document-qr?type=CLINIC_NOTE&ref=CLN-${new Date().getFullYear()}-001&school=${encodeURIComponent(schoolCodeForQr)}&student=STU-1004`}
                          alt="Verify Clinic Note QR"
                          style={{ width: 50, height: 50, borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', padding: 2 }}
                        />
                      )}
                    </div>
                    {template.config.footerText && (
                      <div style={{ textAlign: 'center', fontSize: '0.62rem', color: '#94a3b8', marginTop: 8, fontStyle: 'italic' }}>{template.config.footerText}</div>
                    )}
                  </div>
                ),
              };

              return (
                <DraggableDocCanvas
                  layout={docLayouts['consultation-notes']}
                  accentColor={primaryCol}
                  blocks={blocks}
                  editable={consultationActiveTab === 'upload'}
                  onReorder={(from, to) => reorderDocSection('consultation-notes', from, to)}
                  maxWidth={680}
                />
              );
            })()}
          </div>

          {/* RIGHT: Customization Options */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Tabs */}
            <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0' }}>
              {(['upload', 'catalog'] as const).map(tab => (
                <button
                  key={tab} type="button" onClick={() => setConsultationActiveTab(tab)}
                  style={{
                    flex: 1, padding: '10px 8px', fontWeight: 700, fontSize: '0.85rem',
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: consultationActiveTab === tab ? '#ef4444' : '#64748b',
                    borderBottom: consultationActiveTab === tab ? '2px solid #ef4444' : '2px solid transparent',
                    marginBottom: -2, transition: 'all 0.2s'
                  }}
                >
                  {tab === 'upload' ? 'Drag & Drop Designer' : 'Template Styles'}
                </button>
              ))}
            </div>

            {consultationActiveTab === 'upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <DocLayoutSidebar
                  layout={docLayouts['consultation-notes']}
                  accentColor={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#ef4444'}
                  onReorder={(from, to) => reorderDocSection('consultation-notes', from, to)}
                  onToggleSection={id => toggleDocSection('consultation-notes', id)}
                  onChangeLayoutProp={(k, v) => changeDocLayoutProp('consultation-notes', k, v)}
                  onReset={() => resetDocLayout('consultation-notes')}
                />
                <div className="portal-card" style={{ padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>
                  <i className="fas fa-sliders-h" style={{ color: '#ef4444', marginRight: 6 }} />Clinic Note Options
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Header Accent Color</label>
                    <input
                      type="color"
                      value={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e40af'}
                      onChange={e => updateConfig('primaryColor', e.target.value)}
                      style={{ width: '100%', height: 34, borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Clinic Confidentiality Footer</label>
                    <input
                      type="text"
                      value={template.config.footerText || ''}
                      onChange={e => updateConfig('footerText', e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                    />
                  </div>
                  {[
                    { key: 'showLogo', label: 'Show School Logo' },
                    { key: 'showStamp', label: 'Show Nurse / Clinic Stamp' },
                    { key: 'enableQR', label: 'Embed Verification QR Code' },
                  ].map(opt => (
                    <label key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(template.config[opt.key])}
                        onChange={e => updateConfig(opt.key, e.target.checked)}
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>
              </div>
            )}

            {consultationActiveTab === 'catalog' && (
              <div className="portal-card" style={{ padding: 20 }}>
                <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>Select Design</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
                  {CONSULTATION_BUILTIN.map(c => (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedConsultationBuiltin(c.id);
                        updateConfig('consultationDesign', c.id);
                        updateConfig('primaryColor', c.color); // If needed, though consultation preview computes it
                      }}
                      style={{
                        padding: 12, borderRadius: 12, border: `2px solid ${selectedConsultationBuiltin === c.id ? c.color : '#e2e8f0'}`,
                        background: selectedConsultationBuiltin === c.id ? c.accent : '#fff',
                        cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12
                      }}
                    >
                      <div style={{ width: 40, height: 40, borderRadius: 8, background: c.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <i className={`fas ${c.icon}`} style={{ color: '#fff' }}></i>
                      </div>
                      <div style={{ fontWeight: 700, color: '#1e293b' }}>{c.name}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'question-papers' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: 32, alignItems: 'start', marginTop: 24 }}>
          {/* Preview Panel */}
          <div className="portal-card" style={{ padding: 40, background: '#f8fafc', minHeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {(() => {
              const pBuiltin = PAPER_BUILTIN.find(p => p.id === selectedPaperBuiltin) || PAPER_BUILTIN[0];
              const pColor = template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : pBuiltin.color;
              const rawLogo = template.config?.paperLogo || template.config?.consultationLogo || school?.logo;
              const logoUrl = typeof rawLogo === 'string' ? resolveImgUrl(rawLogo) : undefined;
              const paperAlign = docLayouts['question-papers'].headerAlign;

              const blocks: Record<string, React.ReactNode> = {
                header: (
                  <div style={{ textAlign: paperAlign === 'center' ? 'center' : 'left', borderBottom: `2px solid ${pColor}`, paddingBottom: 14, display: paperAlign === 'split' ? 'flex' : 'block', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    {template.config.showLogo !== false && logoUrl && (
                      <img src={logoUrl} alt="Logo" style={{ height: 56, marginBottom: paperAlign === 'split' ? 0 : 8, objectFit: 'contain' }} />
                    )}
                    <div>
                      <h1 style={{ margin: '0 0 4px', fontSize: '1.35rem', textTransform: 'uppercase', color: pColor, fontFamily: '"Times New Roman", Times, serif' }}>
                        {school?.name || 'SCHOOL NAME'}
                      </h1>
                      <h2 style={{ textTransform: 'uppercase', fontSize: '1rem', margin: 0, color: '#334155', fontFamily: '"Times New Roman", Times, serif' }}>
                        Term 3 Examination {new Date().getFullYear()}
                      </h2>
                    </div>
                  </div>
                ),
                meta: (
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '8px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                    <span>Subject: Integrated Science</span>
                    <span>Duration: 2 Hours</span>
                    <span>Total Marks: 100</span>
                  </div>
                ),
                instructions: (
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 800, textDecoration: 'underline', color: pColor, marginBottom: 6 }}>INSTRUCTIONS TO CANDIDATES</div>
                    <p style={{ margin: 0, fontSize: '0.84rem', color: '#2d3748' }}>Answer all questions in the spaces provided. Write your name and registration number clearly.</p>
                  </div>
                ),
                questions: (
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem', marginBottom: 10, color: '#1e293b' }}>SECTION A</div>
                    <div style={{ display: 'flex', gap: 12 }}>
                      <div style={{ fontWeight: 800, color: pColor }}>1.</div>
                      <div style={{ flex: 1 }}>
                        <p style={{ margin: '0 0 8px', fontSize: '0.88rem', color: '#2d3748' }}>Explain the process of photosynthesis in plants.</p>
                        <div style={{ borderBottom: '1px dotted #94a3b8', height: 28 }}></div>
                        <div style={{ borderBottom: '1px dotted #94a3b8', height: 28 }}></div>
                        <div style={{ textAlign: 'right', fontWeight: 700, fontStyle: 'italic', marginTop: 6, fontSize: '0.78rem', color: '#64748b' }}>[5 marks]</div>
                      </div>
                    </div>
                  </div>
                ),
                footer: (
                  <div style={{ textAlign: 'center', borderTop: '1px solid #e2e8f0', paddingTop: 10, fontSize: '0.78rem', color: '#64748b' }}>
                    <div>--- END OF EXAMINATION ---</div>
                    {template.config.footerText && (
                      <div style={{ fontSize: '0.68rem', fontStyle: 'italic', marginTop: 4 }}>{template.config.footerText}</div>
                    )}
                  </div>
                ),
              };

              return (
                <DraggableDocCanvas
                  layout={docLayouts['question-papers']}
                  accentColor={pColor}
                  blocks={blocks}
                  editable={true}
                  onReorder={(from, to) => reorderDocSection('question-papers', from, to)}
                  maxWidth={680}
                />
              );
            })()}
          </div>

          {/* Config Panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <DocLayoutSidebar
              layout={docLayouts['question-papers']}
              accentColor={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#4f46e5'}
              onReorder={(from, to) => reorderDocSection('question-papers', from, to)}
              onToggleSection={id => toggleDocSection('question-papers', id)}
              onChangeLayoutProp={(k, v) => changeDocLayoutProp('question-papers', k, v)}
              onReset={() => resetDocLayout('question-papers')}
            />
            <div className="portal-card" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>
                <i className="fas fa-sliders-h" style={{ color: '#4f46e5', marginRight: 6 }} />Question Paper Styling
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Header Accent Color</label>
                  <input
                    type="color"
                    value={template.config.primaryColor?.startsWith('#') ? template.config.primaryColor : '#1e3a8a'}
                    onChange={e => updateConfig('primaryColor', e.target.value)}
                    style={{ width: '100%', height: 34, borderRadius: 8, border: '1px solid #cbd5e1', cursor: 'pointer' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Exam Paper Footer / Instructions</label>
                  <input
                    type="text"
                    value={template.config.footerText || ''}
                    onChange={e => updateConfig('footerText', e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                  />
                </div>
                {[
                  { key: 'showLogo', label: 'Show School Crest in Exam Header' },
                  { key: 'showStamp', label: 'Show Department Approval Stamp' },
                ].map(opt => (
                  <label key={opt.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(template.config[opt.key])}
                      onChange={e => updateConfig(opt.key, e.target.checked)}
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="portal-card" style={{ padding: 20 }}>
              <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#1e293b', marginBottom: 12 }}>Select Paper Template</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
                {PAPER_BUILTIN.map(p => (
                  <div
                    key={p.id}
                    onClick={() => {
                      setSelectedPaperBuiltin(p.id);
                      updateConfig('paperDesign', p.id);
                    }}
                    style={{
                      padding: 12, borderRadius: 12, border: `2px solid ${selectedPaperBuiltin === p.id ? p.color : '#e2e8f0'}`,
                      background: selectedPaperBuiltin === p.id ? p.accent : '#fff',
                      cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12
                    }}
                  >
                    <div style={{ width: 40, height: 40, borderRadius: 8, background: p.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <i className={`fas ${p.icon}`} style={{ color: '#fff' }}></i>
                    </div>
                    <div style={{ fontWeight: 700, color: '#1e293b' }}>{p.name}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body * { visibility: hidden; }
          .print-id-cards, .print-id-cards * { visibility: visible; }
          .print-id-cards {
            position: absolute; left: 0; top: 0; width: 100%;
            display: flex !important; flex-wrap: wrap; gap: 20px;
            padding: 20px; justify-content: flex-start;
          }
          .id-card-wrapper {
             page-break-inside: avoid; display: flex; gap: 10px; margin-bottom: 20px;
          }
          .portal-sidebar, .portal-header, .portal-page-header, .portal-card {
             display: none !important;
          }
        }
      `}} />

      {activeTab === 'id-cards' && (
        <div className="print-id-cards" style={{ display: 'none' }}>
          {students.map(s => {
            const preview = {
              id: s.id, name: s.name, studentId: s.studentId,
              gender: '', dob: null,
              class: s.class?.name || '', classLevel: s.class?.level || '',
              photo: s.photo,
            };
            return (
              <div key={s.id} className="id-card-wrapper">
                <div style={{ width: 320, borderRadius: 12, overflow: 'hidden', border: '1px solid #ccc', position: 'relative' }}>
                  {activeBuiltin ? (
                    <IdCardFace
                      school={school} student={preview}
                      templateUrl={null} builtinTemplate={activeBuiltin}
                      isBack={false} classTerm={t('class')} studentIdTerm="ID Number"
                    />
                  ) : (
                    <IdCardCanvas
                      layout={idCardLayout} face="front" compact
                      school={{ name: school?.name || 'School Name', code: schoolCodeForQr, logoUrl: resolveImgUrl(school?.logo ?? null), motto: school?.motto, phone: school?.phone, email: school?.email, website: school?.website, address: school?.address }}
                      student={{ id: preview.id, name: preview.name, regNo: preview.studentId, className: preview.class, classLevel: preview.classLevel, photoUrl: resolveImgUrl(preview.photo) }}
                    />
                  )}
                </div>
                <div style={{ width: 320, borderRadius: 12, overflow: 'hidden', border: '1px solid #ccc', position: 'relative' }}>
                  {activeBuiltin ? (
                    <IdCardFace
                      school={school} student={preview}
                      templateUrl={null} builtinTemplate={activeBuiltin}
                      isBack={true} classTerm={t('class')} studentIdTerm="ID Number"
                    />
                  ) : (
                    <IdCardCanvas
                      layout={idCardLayout} face="back" compact
                      school={{ name: school?.name || 'School Name', code: schoolCodeForQr, logoUrl: resolveImgUrl(school?.logo ?? null), motto: school?.motto, phone: school?.phone, email: school?.email, website: school?.website, address: school?.address }}
                      student={{ id: preview.id, name: preview.name, regNo: preview.studentId, className: preview.class, classLevel: preview.classLevel, photoUrl: resolveImgUrl(preview.photo) }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
