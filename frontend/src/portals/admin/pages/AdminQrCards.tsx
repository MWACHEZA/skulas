import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { BASE_URL, getFriendlyApiError } from '../../../lib/api';
import { useToast } from '../../../context/ToastContext';
import { SearchInput, Pagination } from '../../../components/shared';
import { ConfirmDialog } from '../../../components/ui';
import { getAvatarUrl } from '../../../utils/formatters';
import { IdCardCanvas } from '../../../components/shared/IdCardCanvas';
import {
  type IdCardLayoutConfig,
  type FrontElementKey,
  type BackElementKey,
  DEFAULT_ID_CARD_LAYOUT,
  FRONT_ELEMENT_META,
  BACK_ELEMENT_META,
  mergeIdCardLayout,
} from '../../../components/shared/idCardLayout';

interface StudentCard {
  id: string;
  regNo: string;
  name: string;
  className: string;
  avatar: string | null;
  boardingStatus: string;
  qrToken: string;
  schoolName: string;
  schoolCode: string;
}

interface SchoolClassOption {
  id: string;
  name: string;
}

interface SchoolBrandingInfo {
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  logo: string | null;
  motto: string;
  primaryColor: string;
  accentColor: string;
  idCardDesign: string | null;
  idCardLayout: IdCardLayoutConfig;
}

const BUILTIN_ID_THEMES: Record<string, { primary: string; accent: string; name: string }> = {
  'university-pro': { primary: '#0284c7', accent: '#bae6fd', name: 'University Pro' },
  'corporate-dark': { primary: '#0f172a', accent: '#f59e0b', name: 'Corporate Dark' },
  'emerald-fresh':  { primary: '#059669', accent: '#d1fae5', name: 'Emerald Fresh' },
  'classic-blue':   { primary: '#1e40af', accent: '#dbeafe', name: 'Classic Blue' },
  'modern-dark':    { primary: '#0f172a', accent: '#fbbf24', name: 'Modern Dark' },
  'green-fresh':    { primary: '#065f46', accent: '#d1fae5', name: 'Fresh Green' },
  'maroon-classic': { primary: '#7c2d12', accent: '#fef3c7', name: 'Maroon Prestige' },
  'minimal-white':  { primary: '#1e293b', accent: '#f1f5f9', name: 'Minimal White' },
  'purple-tech':    { primary: '#4c1d95', accent: '#ede9fe', name: 'Tech Purple' },
};

const resolveMediaUrl = (url: string | null | undefined, fallbackSchoolCode?: string): string | undefined => {
  if (!url) return undefined;
  if (url.startsWith('http') || url.startsWith('data:')) return url;
  if (url.startsWith('/api')) {
    return BASE_URL ? `${BASE_URL}${url}` : url;
  }
  const parts = url.split('/');
  let schoolCode = parts[0];
  let rest = parts.slice(1).join('/');
  if (!rest) {
    let currentSchoolCode = fallbackSchoolCode || '';
    if (!currentSchoolCode) {
      try {
        const u = JSON.parse(localStorage.getItem('acadex_user') || localStorage.getItem('user') || '{}');
        currentSchoolCode = u.schoolCode || u.school?.code || '';
      } catch {
        currentSchoolCode = '';
      }
    }
    if (currentSchoolCode) {
      rest = schoolCode;
      schoolCode = currentSchoolCode;
    }
  }
  const base = BASE_URL || '';
  return `${base}/api/storage/media/${schoolCode}/${rest}`;
};

export default function AdminQrCards() {
  const navigate = useNavigate();
  const [cards, setCards] = useState<StudentCard[]>([]);
  const [classes, setClasses] = useState<SchoolClassOption[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [reissuingId, setReissuingId] = useState<string | null>(null);
  const [activePrintCardId, setActivePrintCardId] = useState<string | null>(null);
  const [uploadingStudentId, setUploadingStudentId] = useState<string | null>(null);
  const [faceMode, setFaceMode] = useState<'both' | 'front' | 'back'>('both');
  const [activeView, setActiveView] = useState<'cards' | 'designer'>('cards');
  const [designerFace, setDesignerFace] = useState<'front' | 'back'>('front');
  const [designerTab, setDesignerTab] = useState<'custom' | 'catalog'>('custom');
  const [selectedElement, setSelectedElement] = useState<string | null>(null);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [savingDesign, setSavingDesign] = useState<boolean>(false);
  const [designSavedMsg, setDesignSavedMsg] = useState<string | null>(null);
  const [rawReportConfig, setRawReportConfig] = useState<Record<string, unknown>>({});
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [schoolInfo, setSchoolInfo] = useState<SchoolBrandingInfo | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const CARDS_PER_PAGE = 12;
  const { showToast } = useToast();
  const [reissueTarget, setReissueTarget] = useState<StudentCard | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const targetStudentIdRef = useRef<string | null>(null);

  const fetchClassesAndBranding = useCallback(async () => {
    try {
      const [classesRes, meRes, reportTplRes] = await Promise.all([
        api.get('/api/classes').catch(() => ({ data: [] })),
        api.get('/api/schools/me').catch(() => ({ data: null })),
        api.get('/api/reports/template').catch(() => ({ data: null })),
      ]);

      const classData = classesRes.data?.data || classesRes.data || [];
      setClasses(Array.isArray(classData) ? classData : []);

      const me = meRes.data;
      const reportConfig = (reportTplRes.data?.config || {}) as Record<string, unknown>;
      setRawReportConfig(reportConfig);

      if (me) {
        const branding = me.branding || {};
        const content = me.customContent || {};
        const idCardDesign: string | null = (reportConfig.idCardDesign as string) || null;
        const theme = idCardDesign ? BUILTIN_ID_THEMES[idCardDesign] : null;
        const mergedLayout = mergeIdCardLayout(reportConfig.idCardLayout as Partial<IdCardLayoutConfig> | undefined);

        setSchoolInfo({
          name: me.name || '',
          code: me.code || '',
          address: me.address || '',
          phone: me.phone || '',
          email: me.email || '',
          website: me.website || '',
          logo: branding.logo || null,
          motto: content.motto || 'Excellence in Education',
          primaryColor: theme?.primary || branding.primaryColor || (reportConfig.primaryColor as string) || '#0f172a',
          accentColor: theme?.accent || branding.accentColor || '#38bdf8',
          idCardDesign,
          idCardLayout: mergedLayout,
        });
        if (idCardDesign) {
          setDesignerTab('catalog');
        }
      }
    } catch (err) {
      console.error('Failed to load classes or ID card branding:', err);
    }
  }, []);

  const fetchCards = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/gate/qr-cards', {
        params: { classId: selectedClass || undefined },
      });
      if (res.data.cards) {
        setCards(res.data.cards);
      }
    } catch (err) {
      console.error('Failed to load student QR cards:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedClass]);

  useEffect(() => {
    fetchClassesAndBranding();
  }, [fetchClassesAndBranding]);

  useEffect(() => {
    fetchCards();
  }, [fetchCards]);

  const handleReissueQr = (studentId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const card = cards.find(c => c.id === studentId) || null;
    if (card) setReissueTarget(card);
  };

  const confirmReissueQr = async () => {
    if (!reissueTarget) return;
    const studentId = reissueTarget.id;
    setReissuingId(studentId);
    try {
      const res = await api.post(`/api/gate/student/${studentId}/reissue-qr`);
      if (res.data.qrToken) {
        setCards(prev => prev.map(c => (c.id === studentId ? { ...c, qrToken: res.data.qrToken } : c)));
        showToast('QR code reissued. Previous gate token has been deactivated.', 'success');
      }
      setReissueTarget(null);
    } catch (err) {
      showToast(getFriendlyApiError(err, 'Failed to reissue student QR code.'), 'error');
    } finally {
      setReissuingId(null);
    }
  };

  const handlePrintSingleCard = (cardId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActivePrintCardId(cardId);
    document.body.classList.add('printing-single-card');
    setTimeout(() => {
      window.print();
      document.body.classList.remove('printing-single-card');
      setActivePrintCardId(null);
    }, 150);
  };

  const handleUploadPhotoClick = (studentId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    targetStudentIdRef.current = studentId;
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const studentId = targetStudentIdRef.current;
    if (!file || !studentId) return;

    setUploadingStudentId(studentId);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const uploadRes = await api.post('/api/storage/upload?dir=avatars', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const filePath = uploadRes.data?.filePath || uploadRes.data?.fileName;
      if (filePath) {
        await api.post(`/api/gate/student/${studentId}/photo`, { avatar: filePath });
        setCards(prev => prev.map(c => (c.id === studentId ? { ...c, avatar: filePath } : c)));
        showToast('Student photo updated.', 'success');
      }
    } catch (err) {
      showToast(getFriendlyApiError(err, 'Failed to upload student photo.'), 'error');
    } finally {
      setUploadingStudentId(null);
      targetStudentIdRef.current = null;
    }
  };

  const toggleCardFlip = (cardId: string) => {
    setFlippedCards(prev => ({ ...prev, [cardId]: !prev[cardId] }));
  };

  const updateDesignerLayout = (updater: (prev: IdCardLayoutConfig) => IdCardLayoutConfig) => {
    setSchoolInfo(prev => {
      if (!prev) return prev;
      const nextLayout = { ...updater(prev.idCardLayout), mode: 'custom' as const };
      return {
        ...prev,
        idCardDesign: null,
        idCardLayout: nextLayout,
      };
    });
    setDesignSavedMsg(null);
  };

  const handleMoveDesignerElement = (face: 'front' | 'back', key: string, x: number, y: number) => {
    updateDesignerLayout(prev => {
      if (face === 'front') {
        const k = key as FrontElementKey;
        return { ...prev, front: { ...prev.front, [k]: { ...prev.front[k], x, y } } };
      }
      const k = key as BackElementKey;
      return { ...prev, back: { ...prev.back, [k]: { ...prev.back[k], x, y } } };
    });
  };

  const handleToggleDesignerElement = (face: 'front' | 'back', key: string) => {
    updateDesignerLayout(prev => {
      if (face === 'front') {
        const k = key as FrontElementKey;
        return { ...prev, front: { ...prev.front, [k]: { ...prev.front[k], visible: !prev.front[k].visible } } };
      }
      const k = key as BackElementKey;
      return { ...prev, back: { ...prev.back, [k]: { ...prev.back[k], visible: !prev.back[k].visible } } };
    });
  };

  const handleScaleDesignerElement = (face: 'front' | 'back', key: string, scale: number) => {
    updateDesignerLayout(prev => {
      if (face === 'front') {
        const k = key as FrontElementKey;
        return { ...prev, front: { ...prev.front, [k]: { ...prev.front[k], scale } } };
      }
      const k = key as BackElementKey;
      return { ...prev, back: { ...prev.back, [k]: { ...prev.back[k], scale } } };
    });
  };

  const handleSelectBuiltinTheme = (themeId: string) => {
    const theme = BUILTIN_ID_THEMES[themeId];
    setSchoolInfo(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        idCardDesign: themeId,
        primaryColor: theme?.primary || prev.primaryColor,
        accentColor: theme?.accent || prev.accentColor,
      };
    });
    setDesignSavedMsg(null);
  };

  const handleSaveCardDesign = async () => {
    if (!schoolInfo) return;
    setSavingDesign(true);
    setDesignSavedMsg(null);
    try {
      const nextConfig = {
        ...rawReportConfig,
        idCardLayout: schoolInfo.idCardLayout,
        idCardDesign: schoolInfo.idCardDesign || '',
      };
      const formData = new FormData();
      formData.append('config', JSON.stringify(nextConfig));
      await api.post('/api/reports/template', formData);
      setRawReportConfig(nextConfig);
      setDesignSavedMsg('Card design saved and applied to all student ID cards.');
      showToast('ID card design saved.', 'success');
    } catch (err) {
      showToast(getFriendlyApiError(err, 'Failed to save ID card design.'), 'error');
    } finally {
      setSavingDesign(false);
    }
  };

  const filteredCards = cards.filter(c => {
    if (!search) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.regNo.toLowerCase().includes(q) || c.className.toLowerCase().includes(q);
  });

  const paginatedCards = activePrintCardId
    ? filteredCards.filter(c => c.id === activePrintCardId)
    : filteredCards.slice((currentPage - 1) * CARDS_PER_PAGE, currentPage * CARDS_PER_PAGE);

  const activeBuiltinTheme = schoolInfo?.idCardDesign ? BUILTIN_ID_THEMES[schoolInfo.idCardDesign] : null;
  const schoolLogoUrl = resolveMediaUrl(schoolInfo?.logo, schoolInfo?.code);
  const primaryColor = schoolInfo?.primaryColor || '#0f172a';
  const accentColor = schoolInfo?.accentColor || '#38bdf8';

  const renderFrontFace = (card: StudentCard, resolvedAvatar: string | null) => {
    const gateQrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(card.qrToken)}`;

    // Custom Drag & Drop Designer Layout (when no Built-in Catalog theme overrides it)
    if (!activeBuiltinTheme && schoolInfo?.idCardLayout) {
      return (
        <IdCardCanvas
          layout={schoolInfo.idCardLayout}
          face="front"
          compact
          school={{
            name: card.schoolName || schoolInfo.name,
            code: card.schoolCode || schoolInfo.code,
            logoUrl: schoolLogoUrl,
            motto: schoolInfo.motto,
            phone: schoolInfo.phone,
            email: schoolInfo.email,
            website: schoolInfo.website,
            address: schoolInfo.address,
          }}
          student={{
            id: card.id,
            name: card.name,
            regNo: card.regNo,
            className: card.className,
            boardingStatus: card.boardingStatus === 'Boarder' ? 'Boarder' : 'Day Scholar',
            photoUrl: resolvedAvatar,
            gateQrToken: card.qrToken,
          }}
          onPhotoClick={e => handleUploadPhotoClick(card.id, e)}
          uploadingPhoto={uploadingStudentId === card.id}
        />
      );
    }

    // Built-in Catalog Front Face
    return (
      <div
        className="id-card-face"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          border: '1px solid #cbd5e1',
          overflow: 'hidden',
          minHeight: '220px',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Branded Header */}
        <div
          style={{
            backgroundColor: primaryColor,
            color: '#fff',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            borderBottom: `3px solid ${accentColor}`,
          }}
        >
          {schoolLogoUrl ? (
            <img
              src={schoolLogoUrl}
              alt="School Logo"
              style={{ width: '32px', height: '32px', objectFit: 'contain', borderRadius: '6px', background: 'rgba(255,255,255,0.92)', padding: '2px', flexShrink: 0 }}
            />
          ) : (
            <div style={{ width: '32px', height: '32px', borderRadius: '6px', background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '15px', flexShrink: 0 }}>
              🎓
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '12.5px', fontWeight: 800, letterSpacing: '0.02em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {card.schoolName || schoolInfo?.name}
            </div>
            <div style={{ fontSize: '9px', color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Official Student Identification
            </div>
          </div>
          <span style={{ fontSize: '9px', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: 'rgba(255,255,255,0.16)', color: '#fff' }}>
            FRONT
          </span>
        </div>

        {/* Front Body */}
        <div style={{ padding: '12px 14px', display: 'flex', gap: '12px', flex: 1, alignItems: 'center' }}>
          {/* Clickable Student Photo */}
          <div
            onClick={e => handleUploadPhotoClick(card.id, e)}
            title="Click to upload or replace student photo"
            style={{
              width: '80px',
              height: '98px',
              borderRadius: '8px',
              backgroundColor: '#f1f5f9',
              border: '1.5px dashed #cbd5e1',
              overflow: 'hidden',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              cursor: 'pointer',
            }}
          >
            {uploadingStudentId === card.id ? (
              <span style={{ fontSize: '10px', color: '#0284c7', fontWeight: 800 }}>Uploading...</span>
            ) : resolvedAvatar ? (
              <img
                src={resolvedAvatar}
                alt={card.name}
                loading="lazy"
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={e => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            ) : (
              <div style={{ textAlign: 'center', padding: '4px' }}>
                <span style={{ fontSize: '28px', color: '#94a3b8' }}>👤</span>
                <div className="no-print" style={{ fontSize: '8.5px', color: '#0284c7', fontWeight: 800, marginTop: '2px' }}>
                  + Add Photo
                </div>
              </div>
            )}
            <div
              className="no-print"
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                background: 'rgba(15, 23, 42, 0.75)',
                color: '#fff',
                fontSize: '8px',
                textAlign: 'center',
                padding: '2px 0',
                opacity: 0.85,
              }}
            >
              📷 Upload
            </div>
          </div>

          {/* Student Details */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0f172a', marginBottom: '4px', lineHeight: 1.2 }}>
              {card.name}
            </div>
            <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '3px' }}>
              ID: <strong style={{ color: '#0f172a' }}>{card.regNo}</strong>
            </div>
            <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '3px' }}>
              Class: <strong style={{ color: '#0f172a' }}>{card.className}</strong>
            </div>
            <div style={{ fontSize: '11px', color: '#64748b', marginBottom: '6px' }}>
              Status:{' '}
              <strong style={{ color: card.boardingStatus === 'Boarder' ? '#7c3aed' : '#0284c7' }}>
                {card.boardingStatus === 'Boarder' ? 'Boarder' : 'Day Scholar'}
              </strong>
            </div>
            <div
              style={{
                display: 'inline-block',
                padding: '2px 7px',
                borderRadius: '4px',
                fontSize: '9px',
                fontWeight: 700,
                backgroundColor: '#e0f2fe',
                color: '#0369a1',
              }}
            >
              Session 2026 / 2027
            </div>
          </div>

          {/* Signed HMAC Gate QR */}
          <div style={{ textAlign: 'center', flexShrink: 0 }}>
            <img
              src={gateQrSrc}
              alt="Gate QR"
              style={{
                width: '78px',
                height: '78px',
                display: 'block',
                borderRadius: '6px',
                border: '1px solid #e2e8f0',
                padding: '2px',
                backgroundColor: '#fff',
              }}
            />
            <div style={{ fontSize: '7.5px', fontWeight: 700, color: '#64748b', marginTop: '3px' }}>
              CAMPUS GATE PASS
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderBackFace = (card: StudentCard) => {
    // Custom Drag & Drop Designer Layout (when no Built-in Catalog theme overrides it)
    if (!activeBuiltinTheme && schoolInfo?.idCardLayout) {
      return (
        <IdCardCanvas
          layout={schoolInfo.idCardLayout}
          face="back"
          compact
          school={{
            name: card.schoolName || schoolInfo.name,
            code: card.schoolCode || schoolInfo.code,
            logoUrl: schoolLogoUrl,
            motto: schoolInfo.motto,
            phone: schoolInfo.phone,
            email: schoolInfo.email,
            website: schoolInfo.website,
            address: schoolInfo.address,
          }}
          student={{
            id: card.id,
            name: card.name,
            regNo: card.regNo,
            className: card.className,
          }}
        />
      );
    }

    const verifyQrUrl = `${BASE_URL}/api/qr/document-qr?type=ID_CARD&schoolCode=${encodeURIComponent(
      card.schoolCode || schoolInfo?.code || 'ACADEX'
    )}&ref=${encodeURIComponent(card.regNo)}&subject=${encodeURIComponent(card.name)}&extra=${encodeURIComponent(
      card.className
    )}`;

    // Built-in Catalog Back Face
    return (
      <div
        className="id-card-face"
        style={{
          background: primaryColor,
          color: '#fff',
          borderRadius: '12px',
          border: '1px solid #cbd5e1',
          overflow: 'hidden',
          minHeight: '220px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '12px 16px',
          position: 'relative',
        }}
      >
        {/* Top Row: School Badge + BACK tag */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            {schoolLogoUrl && (
              <img
                src={schoolLogoUrl}
                alt="School Logo"
                style={{ width: '28px', height: '28px', objectFit: 'contain', borderRadius: '5px', background: 'rgba(255,255,255,0.92)', padding: '2px' }}
              />
            )}
            <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {card.schoolName || schoolInfo?.name}
            </span>
          </div>
          <span style={{ fontSize: '9px', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: 'rgba(255,255,255,0.16)', color: '#fff', flexShrink: 0 }}>
            BACK
          </span>
        </div>

        {/* Center: Motto + Contact + Verification QR */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', margin: '8px 0' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: 'rgba(255,255,255,0.58)', fontSize: '9px', fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
              MOTTO
            </div>
            <div style={{ color: accentColor, fontStyle: 'italic', fontSize: '13px', fontWeight: 700, marginTop: '3px', lineHeight: 1.3 }}>
              &ldquo;{schoolInfo?.motto || 'Excellence in Education'}&rdquo;
            </div>
            <div style={{ marginTop: '8px', fontSize: '10px', color: 'rgba(255,255,255,0.78)', lineHeight: 1.45 }}>
              {schoolInfo?.phone && <div>📞 {schoolInfo.phone}</div>}
              {schoolInfo?.email && <div>✉️ {schoolInfo.email}</div>}
              {schoolInfo?.website && <div>🌐 {schoolInfo.website}</div>}
              {!schoolInfo?.phone && !schoolInfo?.email && schoolInfo?.address && <div>📍 {schoolInfo.address}</div>}
            </div>
          </div>

          <div style={{ textAlign: 'center', flexShrink: 0 }}>
            <div style={{ background: '#fff', padding: '3px', borderRadius: '6px', boxShadow: '0 2px 6px rgba(0,0,0,0.25)' }}>
              <img src={verifyQrUrl} alt="Verify Student ID QR" style={{ width: '62px', height: '62px', display: 'block' }} />
            </div>
            <div style={{ fontSize: '7.5px', fontWeight: 800, color: 'rgba(255,255,255,0.75)', marginTop: '3px', letterSpacing: '0.06em' }}>
              VERIFY ID
            </div>
          </div>
        </div>

        {/* Bottom Notice */}
        <div
          style={{
            padding: '6px 10px',
            background: 'rgba(255,255,255,0.1)',
            borderRadius: '7px',
            fontSize: '9.5px',
            color: 'rgba(255,255,255,0.78)',
            textAlign: 'center',
          }}
        >
          If found, please return to the school above &bull; ID: <strong style={{ color: '#fff' }}>{card.regNo}</strong>
        </div>
      </div>
    );
  };

  return (
    <div style={{ padding: '16px 0', maxWidth: '1440px', margin: '0 auto', fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Hidden File Input for Direct Photo Upload */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*"
        style={{ display: 'none' }}
      />

      {/* Print CSS Styles */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #print-cards-container, #print-cards-container * {
            visibility: visible;
          }
          #print-cards-container {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 8mm;
            display: grid !important;
            grid-template-columns: ${faceMode === 'both' ? '1fr' : 'repeat(2, 1fr)'} !important;
            gap: 8mm !important;
          }
          .no-print {
            display: none !important;
          }
          .id-card-wrapper {
            break-inside: avoid;
            page-break-inside: avoid;
            box-shadow: none !important;
            border: none !important;
            background: transparent !important;
            padding: 0 !important;
          }
          .id-card-pair {
            display: grid !important;
            grid-template-columns: ${faceMode === 'both' ? 'repeat(2, 1fr)' : '1fr'} !important;
            gap: 6mm !important;
          }
          .id-card-face {
            border: 1.5px solid #0f172a !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body.printing-single-card #print-cards-container {
            display: flex !important;
            justify-content: center !important;
            align-items: flex-start !important;
            padding: 20mm 10mm !important;
          }
          body.printing-single-card .id-card-wrapper:not(.active-print-target) {
            display: none !important;
          }
          body.printing-single-card .active-print-target {
            width: ${faceMode === 'both' ? '185mm' : '95mm'} !important;
            margin: 0 auto !important;
          }
        }
      `}</style>

      {/* Screen Toolbar Header */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '20px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={() => navigate('/admin/gate-dashboard')}
              style={{
                border: 'none',
                background: 'none',
                color: '#64748b',
                fontSize: '18px',
                cursor: 'pointer',
                marginRight: '6px',
              }}
            >
              ← Back
            </button>
            <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, color: '#0f172a' }}>
              🪪 Student ID Cards (Front &amp; Back)
            </h1>
          </div>
          <p style={{ color: '#64748b', fontSize: '13.5px', margin: '4px 0 0' }}>
            Synced with Document Design &amp; Branding — printable front &amp; back student ID cards with live HMAC Gate &amp; Verification QR codes.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Face Mode Switcher */}
          <div
            style={{
              display: 'inline-flex',
              background: '#f1f5f9',
              padding: '3px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
            }}
          >
            {(
              [
                { id: 'both', label: 'Front & Back' },
                { id: 'front', label: 'Front Only' },
                { id: 'back', label: 'Back Only' },
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                onClick={() => setFaceMode(opt.id)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: faceMode === opt.id ? '#0f172a' : 'transparent',
                  color: faceMode === opt.id ? '#fff' : '#475569',
                  transition: 'all 0.15s',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={selectedClass}
            onChange={e => {
              setSelectedClass(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '9px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              backgroundColor: '#fff',
              outline: 'none',
            }}
          >
            <option value="">All Classes / Forms</option>
            {classes.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setActiveView(prev => (prev === 'designer' ? 'cards' : 'designer'))}
            style={{
              padding: '9px 14px',
              backgroundColor: activeView === 'designer' ? '#1e40af' : '#f8fafc',
              color: activeView === 'designer' ? '#fff' : '#0f172a',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
            title="Customize Front & Back ID Card Layout with Drag & Drop"
          >
            {activeView === 'designer' ? '🪪 Back to Cards Grid' : '🎨 Drag & Drop Designer'}
          </button>

          <button
            onClick={() => window.print()}
            style={{
              padding: '9px 16px',
              backgroundColor: '#0284c7',
              color: '#fff',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            🖨️ Print Sheet ({filteredCards.length})
          </button>
        </div>
      </div>

      {/* Main View Tabs: Cards Grid vs Drag & Drop Designer */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '2px solid #e2e8f0',
          marginBottom: '20px',
        }}
      >
        {(
          [
            { id: 'cards', label: `🪪 All Student ID Cards (${filteredCards.length})` },
            { id: 'designer', label: '🎨 Drag & Drop Card Designer (Front & Back)' },
          ] as const
        ).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveView(tab.id)}
            style={{
              padding: '10px 18px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              fontSize: '13.5px',
              fontWeight: 800,
              color: activeView === tab.id ? '#0284c7' : '#64748b',
              borderBottom: activeView === tab.id ? '3px solid #0284c7' : '3px solid transparent',
              marginBottom: '-2px',
              transition: 'all 0.15s',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Interactive Drag & Drop Card Designer View */}
      {activeView === 'designer' && schoolInfo && (
        <div
          className="no-print"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 360px',
            gap: '24px',
            alignItems: 'start',
            marginBottom: '32px',
          }}
        >
          {/* Left: Live Interactive Front/Back Canvas */}
          <div
            style={{
              background: '#0f172a',
              borderRadius: '18px',
              padding: '24px',
              color: '#fff',
              boxShadow: '0 20px 45px -12px rgba(15, 23, 42, 0.35)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 900 }}>
                  Live Card Canvas — {cards[0]?.name || 'Sample Student'}
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                  Drag any element on the Front or Back face to reposition it, then click Save Card Design.
                </div>
              </div>
              <div style={{ display: 'inline-flex', background: 'rgba(255,255,255,0.1)', borderRadius: '8px', padding: '3px' }}>
                {(['front', 'back'] as const).map(f => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setDesignerFace(f);
                      setSelectedElement(null);
                    }}
                    style={{
                      padding: '6px 16px',
                      borderRadius: '6px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '12px',
                      fontWeight: 800,
                      textTransform: 'capitalize',
                      background: designerFace === f ? '#fff' : 'transparent',
                      color: designerFace === f ? '#0f172a' : 'rgba(255,255,255,0.7)',
                    }}
                  >
                    {f} Face
                  </button>
                ))}
              </div>
            </div>

            <div style={{ maxWidth: '520px', margin: '0 auto' }}>
              {activeBuiltinTheme ? (
                cards[0] ? (
                  designerFace === 'front'
                    ? renderFrontFace(cards[0], getAvatarUrl(cards[0].avatar, cards[0].schoolCode))
                    : renderBackFace(cards[0])
                ) : (
                  <div style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
                    Built-in theme <strong>{activeBuiltinTheme.name}</strong> active. Switch to Custom Drag &amp; Drop tab to reposition elements.
                  </div>
                )
              ) : (
                <IdCardCanvas
                  layout={schoolInfo.idCardLayout}
                  face={designerFace}
                  editable={designerTab === 'custom'}
                  snapToGrid={snapToGrid}
                  selectedKey={selectedElement}
                  onSelectElement={setSelectedElement}
                  onMoveElement={handleMoveDesignerElement}
                  school={{
                    name: cards[0]?.schoolName || schoolInfo.name || 'School Name',
                    code: cards[0]?.schoolCode || schoolInfo.code || 'ACADEX',
                    logoUrl: schoolLogoUrl,
                    motto: schoolInfo.motto,
                    phone: schoolInfo.phone,
                    email: schoolInfo.email,
                    website: schoolInfo.website,
                    address: schoolInfo.address,
                  }}
                  student={{
                    id: cards[0]?.id || 'sample',
                    name: cards[0]?.name || 'Sample Student',
                    regNo: cards[0]?.regNo || 'STU-26000001',
                    className: cards[0]?.className || 'Form 4A',
                    boardingStatus: cards[0]?.boardingStatus === 'Boarder' ? 'Boarder' : 'Day Scholar',
                    photoUrl: cards[0] ? getAvatarUrl(cards[0].avatar, cards[0].schoolCode) : null,
                    gateQrToken: cards[0]?.qrToken,
                  }}
                />
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginTop: '18px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#cbd5e1', cursor: 'pointer' }}>
                <input type="checkbox" checked={snapToGrid} onChange={e => setSnapToGrid(e.target.checked)} />
                Snap elements to grid
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {designSavedMsg && (
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#4ade80' }}>
                    ✓ {designSavedMsg}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleSaveCardDesign}
                  disabled={savingDesign}
                  style={{
                    padding: '9px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#0284c7',
                    color: '#fff',
                    fontSize: '13px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {savingDesign ? 'Saving...' : '💾 Save Card Design'}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Designer Controls + Built-in Catalog */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', borderBottom: '2px solid #e2e8f0' }}>
              {(
                [
                  { id: 'custom', label: 'Drag & Drop' },
                  { id: 'catalog', label: 'Built-in Catalog' },
                ] as const
              ).map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setDesignerTab(t.id);
                    if (t.id === 'custom') {
                      setSchoolInfo(prev => (prev ? { ...prev, idCardDesign: null } : prev));
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: '9px 8px',
                    border: 'none',
                    background: 'none',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: 800,
                    color: designerTab === t.id ? '#0284c7' : '#64748b',
                    borderBottom: designerTab === t.id ? '2px solid #0284c7' : '2px solid transparent',
                    marginBottom: '-2px',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {designerTab === 'custom' ? (
              <>
                {/* Colors & Background */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '14px' }}>
                  <div style={{ fontWeight: 800, fontSize: '13px', color: '#0f172a', marginBottom: '10px' }}>
                    Colors &amp; Background
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
                    {(
                      [
                        { label: 'Primary', key: 'primaryColor' },
                        { label: 'Secondary', key: 'secondaryColor' },
                        { label: 'Accent', key: 'accentColor' },
                        { label: 'Text', key: 'textColor' },
                      ] as const
                    ).map(c => (
                      <label key={c.key} style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '5px 8px', borderRadius: '7px', border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer' }}>
                        <input
                          type="color"
                          value={schoolInfo.idCardLayout[c.key]}
                          onChange={e => updateDesignerLayout(prev => ({ ...prev, [c.key]: e.target.value }))}
                          style={{ width: '22px', height: '22px', border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
                        />
                        <div>
                          <div style={{ fontSize: '11px', fontWeight: 700, color: '#334155' }}>{c.label}</div>
                          <div style={{ fontSize: '10px', color: '#64748b', fontFamily: 'monospace' }}>{schoolInfo.idCardLayout[c.key]}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <select
                      value={schoolInfo.idCardLayout.bgStyle}
                      onChange={e => updateDesignerLayout(prev => ({ ...prev, bgStyle: e.target.value as IdCardLayoutConfig['bgStyle'] }))}
                      style={{ padding: '7px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600 }}
                    >
                      <option value="gradient">Gradient</option>
                      <option value="solid">Solid Color</option>
                      <option value="split">Header Split</option>
                    </select>
                    <select
                      value={schoolInfo.idCardLayout.pattern}
                      onChange={e => updateDesignerLayout(prev => ({ ...prev, pattern: e.target.value as IdCardLayoutConfig['pattern'] }))}
                      style={{ padding: '7px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600 }}
                    >
                      <option value="waves">Modern Waves</option>
                      <option value="dots">Subtle Dots</option>
                      <option value="stripes">Diagonal Stripes</option>
                      <option value="none">Clean (None)</option>
                    </select>
                  </div>
                </div>

                {/* Elements List */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ fontWeight: 800, fontSize: '13px', color: '#0f172a' }}>
                      {designerFace === 'front' ? 'Front' : 'Back'} Elements
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updateDesignerLayout(prev => ({
                          ...prev,
                          [designerFace]: structuredClone(DEFAULT_ID_CARD_LAYOUT[designerFace]),
                        }));
                        setSelectedElement(null);
                      }}
                      style={{ fontSize: '11px', fontWeight: 700, color: '#0284c7', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '6px', padding: '3px 8px', cursor: 'pointer' }}
                    >
                      ↺ Reset
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(designerFace === 'front' ? FRONT_ELEMENT_META : BACK_ELEMENT_META).map(item => {
                      const pos = designerFace === 'front'
                        ? schoolInfo.idCardLayout.front[item.key as FrontElementKey]
                        : schoolInfo.idCardLayout.back[item.key as BackElementKey];
                      const isSel = selectedElement === item.key;
                      return (
                        <div
                          key={item.key}
                          onClick={() => setSelectedElement(item.key)}
                          style={{
                            padding: '7px 10px',
                            borderRadius: '8px',
                            border: isSel ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
                            background: isSel ? '#f0f9ff' : '#fff',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#1e293b' }}>{item.label}</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{ fontSize: '10px', color: '#64748b', fontFamily: 'monospace' }}>{pos.x}%,{pos.y}%</span>
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  handleToggleDesignerElement(designerFace, item.key);
                                }}
                                style={{
                                  border: 'none',
                                  borderRadius: '5px',
                                  padding: '2px 7px',
                                  fontSize: '10px',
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
                            <div style={{ marginTop: '7px', display: 'flex', alignItems: 'center', gap: '8px' }} onClick={e => e.stopPropagation()}>
                              <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#0369a1' }}>Size</span>
                              <input
                                type="range"
                                min={0.75}
                                max={1.3}
                                step={0.05}
                                value={pos.scale ?? 1}
                                onChange={e => handleScaleDesignerElement(designerFace, item.key, parseFloat(e.target.value))}
                                style={{ flex: 1 }}
                              />
                              <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#0369a1' }}>{Math.round((pos.scale ?? 1) * 100)}%</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Labels */}
                <div style={{ background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontWeight: 800, fontSize: '13px', color: '#0f172a' }}>Card Labels</div>
                  <input
                    type="text"
                    value={schoolInfo.idCardLayout.headerSubtitle}
                    onChange={e => updateDesignerLayout(prev => ({ ...prev, headerSubtitle: e.target.value }))}
                    placeholder="Front Subtitle"
                    style={{ padding: '7px 9px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                  <input
                    type="text"
                    value={schoolInfo.idCardLayout.sessionLabel}
                    onChange={e => updateDesignerLayout(prev => ({ ...prev, sessionLabel: e.target.value }))}
                    placeholder="Session Label"
                    style={{ padding: '7px 9px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                  <input
                    type="text"
                    value={schoolInfo.idCardLayout.returnNotice}
                    onChange={e => updateDesignerLayout(prev => ({ ...prev, returnNotice: e.target.value }))}
                    placeholder="Back Return Notice"
                    style={{ padding: '7px 9px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                  />
                </div>
              </>
            ) : (
              /* Built-in Catalog Themes */
              <div style={{ background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontWeight: 800, fontSize: '13px', color: '#0f172a', marginBottom: '4px' }}>
                  Built-in ID Card Catalog
                </div>
                {Object.entries(BUILTIN_ID_THEMES).map(([id, theme]) => {
                  const selected = schoolInfo.idCardDesign === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectBuiltinTheme(id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '9px 12px',
                        borderRadius: '9px',
                        border: selected ? `2px solid ${theme.primary}` : '1px solid #e2e8f0',
                        background: selected ? '#f0f9ff' : '#fff',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ width: '28px', height: '18px', borderRadius: '4px', background: theme.primary, border: `2px solid ${theme.accent}`, flexShrink: 0 }} />
                      <span style={{ flex: 1, fontSize: '12.5px', fontWeight: 700, color: '#0f172a' }}>{theme.name}</span>
                      {selected && <span style={{ fontSize: '11px', fontWeight: 800, color: theme.primary }}>Active</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Template Sync Status Banner + Search Bar */}
      {activeView === 'cards' && (
      <div
        className="no-print"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '20px',
        }}
      >
        <div style={{ width: '100%', maxWidth: '340px' }}>
          <SearchInput
            value={search}
            onChange={v => {
              setSearch(v);
              setCurrentPage(1);
            }}
            placeholder="Search student or registration no..."
          />
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '12px',
            color: '#475569',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '7px 12px',
          }}
        >
          <span style={{ fontWeight: 700, color: '#0f172a' }}>Active Design:</span>
          <span>
            {activeBuiltinTheme
              ? `Built-in Catalog (${activeBuiltinTheme.name})`
              : 'Custom Drag & Drop Layout (Front & Back)'}
          </span>
        </div>
      </div>
      )}

      {/* Cards Grid Container (Visible on screen and print) */}
      {activeView === 'cards' && (
      <div
        id="print-cards-container"
        style={{
          display: 'grid',
          gridTemplateColumns:
            faceMode === 'both'
              ? 'repeat(auto-fill, minmax(min(100%, 660px), 1fr))'
              : 'repeat(auto-fill, minmax(min(100%, 350px), 1fr))',
          gap: '20px',
        }}
      >
        {loading ? (
          <div className="no-print" style={{ gridColumn: '1 / -1', padding: '60px', textAlign: 'center', color: '#64748b' }}>
            Generating signed Front &amp; Back student ID cards...
          </div>
        ) : filteredCards.length === 0 ? (
          <div className="no-print" style={{ gridColumn: '1 / -1', padding: '60px', textAlign: 'center', color: '#64748b' }}>
            No student cards found for this selection.
          </div>
        ) : (
          paginatedCards.map(card => {
            const resolvedAvatar = getAvatarUrl(card.avatar, card.schoolCode);
            const isFlipped = !!flippedCards[card.id];
            const showFront = faceMode === 'both' || (faceMode === 'front' && !isFlipped) || (faceMode === 'back' && isFlipped);
            const showBack = faceMode === 'both' || (faceMode === 'back' && !isFlipped) || (faceMode === 'front' && isFlipped);

            return (
              <div
                key={card.id}
                className={`id-card-wrapper ${activePrintCardId === card.id ? 'active-print-target' : ''}`}
                style={{
                  backgroundColor: '#f8fafc',
                  borderRadius: '14px',
                  border: '1px solid #e2e8f0',
                  padding: '12px',
                  boxShadow: '0 4px 10px -2px rgba(15, 23, 42, 0.06)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                {/* Card Face(s) */}
                <div
                  className="id-card-pair"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: faceMode === 'both' ? 'repeat(auto-fit, minmax(280px, 1fr))' : '1fr',
                    gap: '12px',
                  }}
                >
                  {showFront && renderFrontFace(card, resolvedAvatar)}
                  {showBack && renderBackFace(card)}
                </div>

                {/* Screen Action Bar */}
                <div
                  className="no-print"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    paddingTop: '6px',
                    borderTop: '1px solid #e2e8f0',
                    fontSize: '11px',
                    color: '#64748b',
                  }}
                >
                  <span style={{ fontWeight: 600 }}>
                    {card.name} &bull; <strong style={{ color: '#0f172a' }}>{card.regNo}</strong>
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {faceMode !== 'both' && (
                      <button
                        onClick={() => toggleCardFlip(card.id)}
                        style={{
                          border: '1px solid #cbd5e1',
                          background: '#fff',
                          color: '#334155',
                          borderRadius: '5px',
                          padding: '3px 8px',
                          fontWeight: 700,
                          fontSize: '10.5px',
                          cursor: 'pointer',
                        }}
                      >
                        🔄 Flip to {showFront ? 'Back' : 'Front'}
                      </button>
                    )}
                    <button
                      onClick={e => handlePrintSingleCard(card.id, e)}
                      style={{
                        border: '1px solid #0284c7',
                        background: '#f0f9ff',
                        color: '#0284c7',
                        borderRadius: '5px',
                        padding: '3px 9px',
                        fontWeight: 700,
                        fontSize: '10.5px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                      title="Print this student's ID card"
                    >
                      🖨️ Print {faceMode === 'both' ? 'Front & Back' : 'Card'}
                    </button>
                    <button
                      onClick={e => handleReissueQr(card.id, e)}
                      disabled={reissuingId === card.id}
                      style={{
                        border: 'none',
                        background: 'none',
                        color: '#dc2626',
                        fontWeight: 700,
                        fontSize: '10.5px',
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      {reissuingId === card.id ? 'Reissuing...' : '↻ Reissue QR'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
      )}

      {/* Pagination Controls */}
      {activeView === 'cards' && !loading && filteredCards.length > 0 && (
        <div
          className="no-print"
          style={{
            marginTop: '24px',
            background: '#fff',
            borderRadius: '12px',
            border: '1px solid #cbd5e1',
            overflow: 'hidden',
          }}
        >
          <Pagination
            currentPage={currentPage}
            totalItems={filteredCards.length}
            pageSize={CARDS_PER_PAGE}
            onPageChange={setCurrentPage}
            itemLabel="student ID cards"
          />
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(reissueTarget)}
        onClose={() => setReissueTarget(null)}
        onConfirm={confirmReissueQr}
        title="Reissue student gate QR code"
        recordName={reissueTarget ? `${reissueTarget.name} (${reissueTarget.regNo})` : ''}
        consequence="The student's existing printed ID card QR will be immediately invalidated and rejected at perimeter gate scanners."
        confirmLabel="Reissue QR code"
        variant="danger"
        loading={Boolean(reissuingId)}
      />
    </div>
  );
}
