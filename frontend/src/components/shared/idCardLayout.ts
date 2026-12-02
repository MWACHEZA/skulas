export interface IdCardElementPos {
  x: number; // % from left (0..92)
  y: number; // % from top (0..90)
  visible: boolean;
  scale?: number; // 0.7..1.35
}

export type FrontElementKey = 'logo' | 'schoolTitle' | 'photo' | 'studentInfo' | 'qr' | 'motto';
export type BackElementKey = 'logo' | 'schoolTitle' | 'motto' | 'contact' | 'notice' | 'qr';

export interface IdCardLayoutConfig {
  mode: 'custom' | 'builtin';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  textColor: string;
  bgStyle: 'gradient' | 'solid' | 'split';
  pattern: 'none' | 'dots' | 'stripes' | 'waves';
  headerSubtitle: string;
  returnNotice: string;
  sessionLabel: string;
  front: Record<FrontElementKey, IdCardElementPos>;
  back: Record<BackElementKey, IdCardElementPos>;
}

export const FRONT_ELEMENT_META: { key: FrontElementKey; label: string; icon: string }[] = [
  { key: 'logo', label: 'School Logo', icon: 'fa-shield-alt' },
  { key: 'schoolTitle', label: 'School Name', icon: 'fa-school' },
  { key: 'photo', label: 'Student Photo', icon: 'fa-user-circle' },
  { key: 'studentInfo', label: 'Student Details', icon: 'fa-id-badge' },
  { key: 'qr', label: 'Gate / Verify QR', icon: 'fa-qrcode' },
  { key: 'motto', label: 'Motto / Session', icon: 'fa-quote-left' },
];

export const BACK_ELEMENT_META: { key: BackElementKey; label: string; icon: string }[] = [
  { key: 'logo', label: 'School Logo', icon: 'fa-shield-alt' },
  { key: 'schoolTitle', label: 'School Name', icon: 'fa-school' },
  { key: 'motto', label: 'School Motto', icon: 'fa-quote-left' },
  { key: 'contact', label: 'Contact Info', icon: 'fa-phone' },
  { key: 'notice', label: 'Return Notice', icon: 'fa-info-circle' },
  { key: 'qr', label: 'Verification QR', icon: 'fa-qrcode' },
];

export const DEFAULT_ID_CARD_LAYOUT: IdCardLayoutConfig = {
  mode: 'custom',
  primaryColor: '#0f172a',
  secondaryColor: '#1e3a8a',
  accentColor: '#38bdf8',
  textColor: '#ffffff',
  bgStyle: 'gradient',
  pattern: 'waves',
  headerSubtitle: 'OFFICIAL STUDENT ID CARD',
  returnNotice: 'If found, please return to the school above',
  sessionLabel: 'Session 2026 / 2027',
  front: {
    logo:        { x: 4,  y: 6,  visible: true, scale: 1 },
    schoolTitle: { x: 16, y: 6,  visible: true, scale: 1 },
    photo:       { x: 5,  y: 30, visible: true, scale: 1 },
    studentInfo: { x: 28, y: 30, visible: true, scale: 1 },
    qr:          { x: 76, y: 46, visible: true, scale: 1 },
    motto:       { x: 5,  y: 84, visible: true, scale: 1 },
  },
  back: {
    logo:        { x: 44, y: 6,  visible: true, scale: 1 },
    schoolTitle: { x: 20, y: 26, visible: true, scale: 1 },
    motto:       { x: 14, y: 40, visible: true, scale: 1 },
    contact:     { x: 6,  y: 56, visible: true, scale: 1 },
    qr:          { x: 76, y: 48, visible: true, scale: 1 },
    notice:      { x: 6,  y: 82, visible: true, scale: 1 },
  },
};

export function mergeIdCardLayout(partial?: Partial<IdCardLayoutConfig> | null): IdCardLayoutConfig {
  if (!partial) return structuredClone(DEFAULT_ID_CARD_LAYOUT);
  return {
    ...DEFAULT_ID_CARD_LAYOUT,
    ...partial,
    front: {
      ...DEFAULT_ID_CARD_LAYOUT.front,
      ...(partial.front || {}),
    },
    back: {
      ...DEFAULT_ID_CARD_LAYOUT.back,
      ...(partial.back || {}),
    },
  };
}

