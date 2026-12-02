import React, { useRef } from 'react';
import { BASE_URL } from '../../lib/api';
import type { IdCardElementPos, IdCardLayoutConfig } from './idCardLayout';

export interface IdCardSchoolData {
  name: string;
  code?: string;
  logoUrl?: string;
  motto?: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
}

export interface IdCardStudentData {
  id: string;
  name: string;
  regNo: string;
  className: string;
  classLevel?: string;
  gender?: string;
  boardingStatus?: string;
  photoUrl?: string | null;
  gateQrToken?: string;
}

interface IdCardCanvasProps {
  layout: IdCardLayoutConfig;
  face: 'front' | 'back';
  school: IdCardSchoolData;
  student: IdCardStudentData;
  editable?: boolean;
  snapToGrid?: boolean;
  selectedKey?: string | null;
  onSelectElement?: (key: string | null) => void;
  onMoveElement?: (face: 'front' | 'back', key: string, x: number, y: number) => void;
  onPhotoClick?: (e: React.MouseEvent) => void;
  uploadingPhoto?: boolean;
  classTerm?: string;
  studentIdTerm?: string;
  compact?: boolean;
}

export const IdCardCanvas: React.FC<IdCardCanvasProps> = ({
  layout,
  face,
  school,
  student,
  editable = false,
  snapToGrid = true,
  selectedKey = null,
  onSelectElement,
  onMoveElement,
  onPhotoClick,
  uploadingPhoto = false,
  studentIdTerm = 'ID',
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    key: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const schoolCode = (school.code || 'ACADEX').toUpperCase();
  const verifyQrUrl = `${BASE_URL}/api/qr/document-qr?type=ID_CARD&schoolCode=${encodeURIComponent(
    schoolCode
  )}&ref=${encodeURIComponent(student.regNo || 'STU-000001')}&subject=${encodeURIComponent(
    student.name || 'Student Name'
  )}&extra=${encodeURIComponent(student.className || 'Class')}`;

  const frontQrUrl = student.gateQrToken
    ? `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(student.gateQrToken)}`
    : verifyQrUrl;

  const getBackgroundCss = (): React.CSSProperties => {
    if (layout.bgStyle === 'solid') {
      return { backgroundColor: layout.primaryColor };
    }
    if (layout.bgStyle === 'split') {
      return {
        background: `linear-gradient(180deg, ${layout.primaryColor} 0%, ${layout.primaryColor} 26%, ${layout.secondaryColor} 26%, ${layout.secondaryColor} 100%)`,
      };
    }
    return {
      background: `linear-gradient(135deg, ${layout.primaryColor} 0%, ${layout.secondaryColor} 100%)`,
    };
  };

  const handlePointerDown = (key: string, origX: number, origY: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelectElement?.(key);
    dragStateRef.current = {
      key,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editable || !dragStateRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dxPct = ((e.clientX - dragStateRef.current.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragStateRef.current.startClientY) / rect.height) * 100;

    let nextX = Math.max(0, Math.min(88, dragStateRef.current.origX + dxPct));
    let nextY = Math.max(0, Math.min(88, dragStateRef.current.origY + dyPct));

    if (snapToGrid) {
      nextX = Math.round(nextX / 2) * 2;
      nextY = Math.round(nextY / 2) * 2;
    } else {
      nextX = Math.round(nextX);
      nextY = Math.round(nextY);
    }

    onMoveElement?.(face, dragStateRef.current.key, nextX, nextY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editable || !dragStateRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragStateRef.current = null;
  };

  const wrapDraggable = (
    key: string,
    pos: IdCardElementPos,
    label: string,
    children: React.ReactNode,
    extraStyle?: React.CSSProperties
  ) => {
    if (!pos.visible) return null;
    const isSelected = editable && selectedKey === key;
    const scale = pos.scale ?? 1;

    return (
      <div
        key={key}
        onPointerDown={handlePointerDown(key, pos.x, pos.y)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{
          position: 'absolute',
          left: `${pos.x}%`,
          top: `${pos.y}%`,
          transform: scale !== 1 ? `scale(${scale})` : undefined,
          transformOrigin: 'top left',
          cursor: editable ? 'grab' : 'default',
          userSelect: editable ? 'none' : 'auto',
          touchAction: editable ? 'none' : 'auto',
          outline: isSelected
            ? '2px solid #38bdf8'
            : editable
              ? '1px dashed rgba(255,255,255,0.28)'
              : 'none',
          outlineOffset: '3px',
          borderRadius: '6px',
          zIndex: isSelected ? 20 : 5,
          transition: 'outline-color 0.15s',
          ...extraStyle,
        }}
        title={editable ? `Drag to move ${label}` : undefined}
      >
        {isSelected && (
          <div
            style={{
              position: 'absolute',
              top: '-20px',
              left: 0,
              background: '#0284c7',
              color: '#fff',
              fontSize: '9px',
              fontWeight: 800,
              padding: '2px 6px',
              borderRadius: '4px',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
            }}
          >
            {label} ({pos.x}%, {pos.y}%)
          </div>
        )}
        {children}
      </div>
    );
  };

  const textColor = layout.textColor || '#ffffff';
  const accentColor = layout.accentColor || '#38bdf8';

  const logoSize = compact ? 30 : 38;
  const photoW = compact ? 64 : 78;
  const photoH = compact ? 78 : 94;
  const qrSize = compact ? 60 : 72;

  return (
    <div
      ref={containerRef}
      className="id-card-face"
      onClick={() => editable && onSelectElement?.(null)}
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '1.586 / 1',
        minHeight: compact ? '210px' : '240px',
        borderRadius: '14px',
        overflow: 'hidden',
        color: textColor,
        fontFamily: 'Inter, system-ui, sans-serif',
        ...getBackgroundCss(),
      }}
    >
      {/* Decorative Pattern Layer */}
      {layout.pattern === 'dots' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `radial-gradient(rgba(255,255,255,0.14) 1.2px, transparent 1.2px)`,
            backgroundSize: '16px 16px',
            pointerEvents: 'none',
          }}
        />
      )}
      {layout.pattern === 'stripes' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `repeating-linear-gradient(45deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 8px, transparent 8px, transparent 18px)`,
            pointerEvents: 'none',
          }}
        />
      )}
      {layout.pattern === 'waves' && (
        <svg
          viewBox="0 0 400 250"
          preserveAspectRatio="none"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
        >
          <path d="M0,185 Q110,145 230,195 T400,175 L400,250 L0,250 Z" fill={accentColor} opacity="0.16" />
          <path d="M0,210 Q140,175 270,220 T400,200 L400,250 L0,250 Z" fill="#ffffff" opacity="0.08" />
          <circle cx="365" cy="35" r="55" fill={accentColor} opacity="0.1" />
        </svg>
      )}

      {/* Subtle Editable Grid Overlay */}
      {editable && snapToGrid && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
            backgroundSize: '10% 10%',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Top Accent Bar */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '4px',
          background: accentColor,
          pointerEvents: 'none',
        }}
      />

      {face === 'front' ? (
        <>
          {/* Front: School Logo */}
          {wrapDraggable(
            'logo',
            layout.front.logo,
            'School Logo',
            <div
              style={{
                width: logoSize,
                height: logoSize,
                borderRadius: '8px',
                background: 'rgba(255,255,255,0.92)',
                padding: '3px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 8px rgba(0,0,0,0.22)',
              }}
            >
              {school.logoUrl ? (
                <img src={school.logoUrl} alt="School Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              ) : (
                <span style={{ fontSize: compact ? '16px' : '20px' }}>🎓</span>
              )}
            </div>
          )}

          {/* Front: School Name & Subtitle */}
          {wrapDraggable(
            'schoolTitle',
            layout.front.schoolTitle,
            'School Name',
            <div style={{ maxWidth: compact ? '210px' : '280px' }}>
              <div
                style={{
                  fontSize: compact ? '12px' : '14px',
                  fontWeight: 900,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  lineHeight: 1.15,
                  color: textColor,
                  textShadow: '0 1px 2px rgba(0,0,0,0.25)',
                }}
              >
                {school.name || 'School Name'}
              </div>
              <div
                style={{
                  fontSize: compact ? '8px' : '9px',
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: accentColor,
                  marginTop: '2px',
                }}
              >
                {layout.headerSubtitle || 'OFFICIAL STUDENT ID CARD'}
              </div>
            </div>
          )}

          {/* Front: Student Photo */}
          {wrapDraggable(
            'photo',
            layout.front.photo,
            'Student Photo',
            <div
              onClick={!editable && onPhotoClick ? onPhotoClick : undefined}
              title={!editable && onPhotoClick ? 'Click to upload or replace student photo' : undefined}
              style={{
                width: photoW,
                height: photoH,
                borderRadius: '8px',
                border: `2px solid ${accentColor}`,
                backgroundColor: 'rgba(255,255,255,0.14)',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                cursor: editable ? 'grab' : onPhotoClick ? 'pointer' : 'default',
                boxShadow: '0 4px 12px rgba(0,0,0,0.28)',
              }}
            >
              {uploadingPhoto ? (
                <span style={{ fontSize: '9px', fontWeight: 800, color: '#fff' }}>Uploading...</span>
              ) : student.photoUrl ? (
                <img
                  src={student.photoUrl}
                  alt={student.name}
                  draggable={false}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.75)' }}>
                  <div style={{ fontSize: compact ? '24px' : '28px' }}>👤</div>
                  {!editable && onPhotoClick && (
                    <div className="no-print" style={{ fontSize: '8px', fontWeight: 800, color: accentColor }}>
                      + Photo
                    </div>
                  )}
                </div>
              )}
              {!editable && onPhotoClick && (
                <div
                  className="no-print"
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    background: 'rgba(15, 23, 42, 0.78)',
                    color: '#fff',
                    fontSize: '7.5px',
                    textAlign: 'center',
                    padding: '2px 0',
                  }}
                >
                  📷 Upload
                </div>
              )}
            </div>
          )}

          {/* Front: Student Details */}
          {wrapDraggable(
            'studentInfo',
            layout.front.studentInfo,
            'Student Details',
            <div style={{ maxWidth: compact ? '150px' : '195px' }}>
              <div
                style={{
                  fontSize: compact ? '13px' : '15px',
                  fontWeight: 900,
                  lineHeight: 1.2,
                  color: textColor,
                  textShadow: '0 1px 2px rgba(0,0,0,0.3)',
                }}
              >
                {student.name || 'Student Name'}
              </div>
              <div
                style={{
                  fontSize: compact ? '10px' : '11px',
                  fontWeight: 700,
                  color: accentColor,
                  marginTop: '3px',
                }}
              >
                {student.className || 'Form 4A'}
                {student.classLevel ? ` • ${student.classLevel}` : ''}
              </div>
              <div style={{ fontSize: compact ? '9.5px' : '10.5px', opacity: 0.9, marginTop: '4px' }}>
                {studentIdTerm}: <strong>{student.regNo || 'STU-000001'}</strong>
              </div>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '5px' }}>
                {student.boardingStatus && (
                  <span
                    style={{
                      fontSize: '8.5px',
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: 'rgba(255,255,255,0.16)',
                      color: textColor,
                    }}
                  >
                    {student.boardingStatus}
                  </span>
                )}
                {student.gender && (
                  <span
                    style={{
                      fontSize: '8.5px',
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: 'rgba(255,255,255,0.12)',
                      color: textColor,
                    }}
                  >
                    {student.gender}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Front: Gate / Verification QR */}
          {wrapDraggable(
            'qr',
            layout.front.qr,
            'QR Code',
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  width: qrSize,
                  height: qrSize,
                  background: '#ffffff',
                  borderRadius: '7px',
                  padding: '3px',
                  boxShadow: '0 3px 10px rgba(0,0,0,0.28)',
                }}
              >
                <img
                  src={frontQrUrl}
                  alt="Student ID QR"
                  draggable={false}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                />
              </div>
              <div style={{ fontSize: '7px', fontWeight: 800, letterSpacing: '0.06em', marginTop: '3px', opacity: 0.85 }}>
                GATE PASS
              </div>
            </div>
          )}

          {/* Front: Motto / Session Footer */}
          {wrapDraggable(
            'motto',
            layout.front.motto,
            'Motto & Session',
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {layout.sessionLabel && (
                <span
                  style={{
                    fontSize: '8.5px',
                    fontWeight: 800,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: 'rgba(255,255,255,0.16)',
                    color: accentColor,
                  }}
                >
                  {layout.sessionLabel}
                </span>
              )}
              {school.motto && (
                <span style={{ fontSize: '9px', fontStyle: 'italic', opacity: 0.82 }}>
                  &ldquo;{school.motto}&rdquo;
                </span>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {/* Back: School Logo */}
          {wrapDraggable(
            'logo',
            layout.back.logo,
            'School Logo',
            <div
              style={{
                width: logoSize + 4,
                height: logoSize + 4,
                borderRadius: '8px',
                background: 'rgba(255,255,255,0.92)',
                padding: '3px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 8px rgba(0,0,0,0.22)',
              }}
            >
              {school.logoUrl ? (
                <img src={school.logoUrl} alt="School Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              ) : (
                <span style={{ fontSize: compact ? '16px' : '20px' }}>🎓</span>
              )}
            </div>
          )}

          {/* Back: School Name */}
          {wrapDraggable(
            'schoolTitle',
            layout.back.schoolTitle,
            'School Name',
            <div style={{ textAlign: 'center', minWidth: compact ? '160px' : '210px' }}>
              <div style={{ fontSize: compact ? '12px' : '14px', fontWeight: 900, letterSpacing: '0.04em', textTransform: 'uppercase', color: textColor }}>
                {school.name || 'School Name'}
              </div>
            </div>
          )}

          {/* Back: School Motto */}
          {wrapDraggable(
            'motto',
            layout.back.motto,
            'School Motto',
            <div style={{ textAlign: 'center', minWidth: compact ? '180px' : '240px' }}>
              <div style={{ fontSize: '8px', fontWeight: 800, letterSpacing: '0.12em', opacity: 0.65, textTransform: 'uppercase' }}>
                MOTTO
              </div>
              <div style={{ fontSize: compact ? '11.5px' : '13px', fontWeight: 700, fontStyle: 'italic', color: accentColor, marginTop: '2px' }}>
                &ldquo;{school.motto || 'Excellence in Education'}&rdquo;
              </div>
            </div>
          )}

          {/* Back: Contact Info */}
          {wrapDraggable(
            'contact',
            layout.back.contact,
            'Contact Info',
            <div style={{ fontSize: compact ? '9px' : '10px', lineHeight: 1.5, opacity: 0.88, maxWidth: compact ? '185px' : '230px' }}>
              {school.phone && <div>📞 {school.phone}</div>}
              {school.email && <div>✉️ {school.email}</div>}
              {school.website && <div>🌐 {school.website}</div>}
              {school.address && <div>📍 {school.address}</div>}
            </div>
          )}

          {/* Back: Verification QR */}
          {wrapDraggable(
            'qr',
            layout.back.qr,
            'Verification QR',
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  width: qrSize - 6,
                  height: qrSize - 6,
                  background: '#ffffff',
                  borderRadius: '7px',
                  padding: '3px',
                  boxShadow: '0 3px 10px rgba(0,0,0,0.28)',
                }}
              >
                <img
                  src={verifyQrUrl}
                  alt="Verify Student ID QR"
                  draggable={false}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                />
              </div>
              <div style={{ fontSize: '7px', fontWeight: 800, letterSpacing: '0.06em', marginTop: '3px', opacity: 0.82 }}>
                VERIFY ID
              </div>
            </div>
          )}

          {/* Back: Return Notice */}
          {wrapDraggable(
            'notice',
            layout.back.notice,
            'Return Notice',
            <div
              style={{
                padding: '5px 10px',
                background: 'rgba(255,255,255,0.12)',
                borderRadius: '6px',
                fontSize: compact ? '8.5px' : '9.5px',
                color: textColor,
                opacity: 0.9,
                maxWidth: compact ? '260px' : '340px',
              }}
            >
              {layout.returnNotice || 'If found, please return to the school above'}
            </div>
          )}
        </>
      )}
    </div>
  );
};
