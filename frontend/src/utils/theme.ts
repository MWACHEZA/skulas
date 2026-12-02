/**
 * ACADEX Theme & Multi-Tenant Brand Colour Manager
 * Derives accessible brand tokens (--brand, --brand-hover, --brand-active, --brand-subtle,
 * --brand-ring, --on-brand) programmatically from the school's primary colour with
 * WCAG 2.1 AA (4.5:1) contrast enforcement.
 */

export interface SchoolColors {
  primaryColor?: string | null;
  accentColor?: string | null;
  bannerTitleColor?: string | null;
}

export interface BrandContrastReport {
  primaryHex: string;
  onBrandHex: '#ffffff' | '#0f172a';
  contrastOnBrand: number;
  contrastOnWhite: number;
  meetsAAOnBrand: boolean;
  meetsAAOnWhite: boolean;
}

export function hexToRgb(hex?: string | null): { r: number; g: number; b: number } | null {
  if (!hex || typeof hex !== 'string') return null;
  let clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean.split('').map((x) => x + x).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  return `#${((1 << 24) + (clamp(r) << 16) + (clamp(g) << 8) + clamp(b)).toString(16).slice(1)}`;
}

/**
 * WCAG 2.1 relative luminance (0 = black, 1 = white)
 */
function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * WCAG 2.1 contrast ratio between two hex colors (range 1 to 21)
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return 1;
  const l1 = relativeLuminance(a.r, a.g, a.b);
  const l2 = relativeLuminance(b.r, b.g, b.b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/**
 * Picks white (#ffffff) or dark slate (#0f172a) for text on top of a brand colour
 * to maximize contrast and satisfy WCAG AA (4.5:1).
 */
export function getAccessibleTextOnColor(hex: string): '#ffffff' | '#0f172a' {
  const whiteContrast = getContrastRatio(hex, '#ffffff');
  const darkContrast = getContrastRatio(hex, '#0f172a');
  return whiteContrast >= darkContrast ? '#ffffff' : '#0f172a';
}

/**
 * Evaluates a candidate school primary colour for WCAG AA compliance (used in settings UI warnings).
 */
export function checkBrandContrast(hex: string): BrandContrastReport {
  const primaryHex = hexToRgb(hex) ? hex.trim() : '#1d4ed8';
  const onBrandHex = getAccessibleTextOnColor(primaryHex);
  const contrastOnBrand = getContrastRatio(primaryHex, onBrandHex);
  const contrastOnWhite = getContrastRatio(primaryHex, '#ffffff');
  return {
    primaryHex,
    onBrandHex,
    contrastOnBrand,
    contrastOnWhite,
    meetsAAOnBrand: contrastOnBrand >= 4.5,
    meetsAAOnWhite: contrastOnWhite >= 4.5,
  };
}

export function adjustBrightness(hex: string, percent: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const factor = 1 + percent / 100;
  return rgbToHex(rgb.r * factor, rgb.g * factor, rgb.b * factor);
}

function mixWithWhite(hex: string, ratio: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#eff6ff';
  const r = rgb.r * ratio + 255 * (1 - ratio);
  const g = rgb.g * ratio + 255 * (1 - ratio);
  const b = rgb.b * ratio + 255 * (1 - ratio);
  return rgbToHex(r, g, b);
}

/**
 * Checks if the current pathname belongs to ACADEX's public platform / SaaS pages
 * which preserve platform branding rather than tenant school branding.
 */
export function isAcadexPlatformPath(pathname: string): boolean {
  if (!pathname) return true;
  const p = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (
    p === '/' ||
    p === '/features' ||
    p === '/pricing' ||
    p === '/contact' ||
    p === '/privacy-policy' ||
    p === '/terms' ||
    p === '/register/school' ||
    p === '/request-trial'
  ) {
    return true;
  }
  return p.startsWith('/acadex');
}

function applyBrandVariables(primaryHex: string, accentHex: string, bannerTitleColor?: string | null) {
  const root = document.documentElement;
  const safePrimary = hexToRgb(primaryHex) ? primaryHex.trim() : '#1d4ed8';
  const safeAccent = hexToRgb(accentHex) ? accentHex.trim() : '#475569';
  const rgb = hexToRgb(safePrimary)!;

  const hover = adjustBrightness(safePrimary, -12);
  const active = adjustBrightness(safePrimary, -22);
  const subtle = mixWithWhite(safePrimary, 0.08);
  const onBrand = getAccessibleTextOnColor(safePrimary);

  // Canonical design system brand tokens
  root.style.setProperty('--brand', safePrimary);
  root.style.setProperty('--brand-hover', hover);
  root.style.setProperty('--brand-active', active);
  root.style.setProperty('--brand-subtle', subtle);
  root.style.setProperty('--brand-ring', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.25)`);
  root.style.setProperty('--on-brand', onBrand);

  // Backwards-compatible aliases consumed by existing stylesheets
  root.style.setProperty('--school-primary', safePrimary);
  root.style.setProperty('--school-primary-dark', hover);
  root.style.setProperty('--school-primary-light', mixWithWhite(safePrimary, 0.35));
  root.style.setProperty('--school-primary-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
  root.style.setProperty('--portal-primary', safePrimary);
  root.style.setProperty('--primary-color', safePrimary);
  root.style.setProperty('--admin-primary', safePrimary);
  root.style.setProperty('--school-accent', safeAccent);
  root.style.setProperty('--accent-color', safeAccent);
  root.style.setProperty('--school-secondary', safeAccent);

  if (bannerTitleColor && hexToRgb(bannerTitleColor)) {
    root.style.setProperty('--banner-title-color', bannerTitleColor.trim());
  }
}

/**
 * Resets document styling and favicon to ACADEX platform defaults.
 */
export function resetToAcadexTheme() {
  applyBrandVariables('#1d4ed8', '#334155');

  const links = document.querySelectorAll("link[rel*='icon']");
  links.forEach((l) => ((l as HTMLLinkElement).href = '/favicon.svg'));
  if (links.length === 0) {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    link.href = '/favicon.svg';
    document.head.appendChild(link);
  }
}

/**
 * Applies a school's tenant colour scheme to the entire document.
 */
export function applySchoolTheme(colors: SchoolColors) {
  const primary = colors.primaryColor?.trim() || '#1d4ed8';
  const accent = colors.accentColor?.trim() || '#475569';
  applyBrandVariables(primary, accent, colors.bannerTitleColor);
}
