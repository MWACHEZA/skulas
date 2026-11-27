import { Outlet, useParams } from 'react-router-dom';
import { useEffect, useState, createContext, useContext } from 'react';
import api from '../../lib/api';
import { applySchoolTheme } from '../../utils/theme';
import TopBar from './TopBar';
import Header from './Header';
import Footer from './Footer';
import AIChatBot from '../shared/AIChatBot';
import CookieNotice from '../shared/CookieNotice';

// ── Timezone overrides ───────────────────────────────────────────────────────
type WindowWithDateOverride = Window & typeof globalThis & {
  __date_overridden__?: boolean;
};

const win = typeof window !== 'undefined' ? (window as WindowWithDateOverride) : undefined;

if (win && !win.__date_overridden__) {
  win.__date_overridden__ = true;

  const originalToLocaleDateString = Date.prototype.toLocaleDateString;
  Date.prototype.toLocaleDateString = function (
    this: Date,
    locales?: string | string[],
    options?: Intl.DateTimeFormatOptions
  ) {
    let tz: string | undefined = undefined;
    try {
      const localPrefs = localStorage.getItem('personal_prefs');
      if (localPrefs) {
        const prefs = JSON.parse(localPrefs);
        if (prefs.preferredTimezone) tz = prefs.preferredTimezone;
      }
    } catch {
      // Ignore preference parse errors and fall back to system default
    }
    const opts = { timeZone: tz, ...options };
    return originalToLocaleDateString.call(this, locales, opts);
  };

  const originalToLocaleTimeString = Date.prototype.toLocaleTimeString;
  Date.prototype.toLocaleTimeString = function (
    this: Date,
    locales?: string | string[],
    options?: Intl.DateTimeFormatOptions
  ) {
    let tz: string | undefined = undefined;
    try {
      const localPrefs = localStorage.getItem('personal_prefs');
      if (localPrefs) {
        const prefs = JSON.parse(localPrefs);
        if (prefs.preferredTimezone) tz = prefs.preferredTimezone;
      }
    } catch {
      // Ignore preference parse errors and fall back to system default
    }
    const opts = { timeZone: tz, ...options };
    return originalToLocaleTimeString.call(this, locales, opts);
  };

  const originalToLocaleString = Date.prototype.toLocaleString;
  Date.prototype.toLocaleString = function (
    this: unknown,
    locales?: string | string[],
    options?: Intl.DateTimeFormatOptions
  ) {
    let tz: string | undefined = undefined;
    try {
      const localPrefs = localStorage.getItem('personal_prefs');
      if (localPrefs) {
        const prefs = JSON.parse(localPrefs);
        if (prefs.preferredTimezone) tz = prefs.preferredTimezone;
      }
    } catch {
      // Ignore preference parse errors and fall back to system default
    }
    if (this instanceof Date) {
      const opts = { timeZone: tz, ...options };
      return originalToLocaleString.call(this, locales, opts);
    }
    return originalToLocaleString.call(this as Date, locales, options);
  };
}


// ── School Context ───────────────────────────────────────────────────────────
export interface SchoolBranding {
  primaryColor?: string;
  accentColor?: string;
  logo?: string;
  crest?: string;
  motto?: string;
  facebook?: string;
  twitter?: string;
  linkedin?: string;
  instagram?: string;
  youtube?: string;
  tiktok?: string;
  updatedAt?: string | number;
}

export interface SchoolSettingData {
  address?: string;
  phone?: string;
  systemEmail?: string;
  themeColour?: string;
  facebook?: string;
  twitter?: string;
  linkedin?: string;
  instagram?: string;
  youtube?: string;
  tiktok?: string;
  features?: string[];
}

export interface WebsiteSettingsData {
  schoolPrimaryColor?: string;
  bannerTitleColor?: string;
  bannerTitle?: string;
  bannerSubTitleOne?: string;
  bannerSubTitleTwo?: string;
  contactBanner?: string;
  bannerImage?: string;
  heroBg?: string;
  yearOfEstablishment?: string;
  updatedAt?: string | number;
}

export interface SchoolData {
  id: string;
  code: string;
  name: string;
  type: string;
  address?: string;
  phone?: string;
  email?: string;
  branding?: SchoolBranding;
  customContent?: Record<string, unknown>;
  schoolSetting?: SchoolSettingData;
  websiteSettings?: WebsiteSettingsData;
  plan?: { name: string; features: string[] };
  yearsOfExcellence?: number;
  firstAttendedYear?: number;
  sportsCount?: number;
  clubsCount?: number;
}

const SchoolContext = createContext<SchoolData | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export const useSchool = () => useContext(SchoolContext);

// ── Layout ───────────────────────────────────────────────────────────────────
export default function Layout() {
  const { schoolCode } = useParams<{ schoolCode: string }>();
  const [school, setSchool] = useState<SchoolData | null>(null);
  const [loading, setLoading] = useState(() => Boolean(schoolCode));

  useEffect(() => {
    if (!schoolCode) return;
    api.get(`/api/schools/${schoolCode.toUpperCase()}`)
      .then(res => setSchool(res.data))
      .catch(() => setSchool(null))
      .finally(() => setLoading(false));
  }, [schoolCode]);

  // Apply school branding CSS variables across the entire public layout
  useEffect(() => {
    const branding = school?.branding as { primaryColor?: string; accentColor?: string } | undefined;
    const websiteSettings = school?.websiteSettings as { schoolPrimaryColor?: string; bannerTitleColor?: string } | undefined;
    const schoolSetting = school?.schoolSetting as { themeColour?: string } | undefined;

    const primaryColor = branding?.primaryColor || websiteSettings?.schoolPrimaryColor || schoolSetting?.themeColour;
    const accentColor = branding?.accentColor;
    const bannerTitleColor = websiteSettings?.bannerTitleColor;
    if (primaryColor) {
      applySchoolTheme({ primaryColor, accentColor, bannerTitleColor });
    }
    // Dynamic page title
    if (school?.name) {
      document.title = school.name;
    }
  }, [school]);

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center' }}>
        <i className="fas fa-spinner fa-spin" style={{ fontSize: '2rem', color: 'var(--school-primary, #0056b3)' }}></i>
        <p style={{ marginTop: '12px', color: '#666' }}>Loading school website…</p>
      </div>
    </div>
  );

  return (
    <SchoolContext.Provider value={school}>
      {/* TopBar and Header define their own loose SchoolData interfaces; pass through safely */}
      <TopBar school={school as any} />
      <Header school={school as any} />
      <main style={{ paddingTop: '110px' }}>
        <Outlet />
      </main>
      <Footer school={school} />
      <AIChatBot />
      <CookieNotice />
    </SchoolContext.Provider>
  );
}
