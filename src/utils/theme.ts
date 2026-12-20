export type ThemeId = 'red' | 'blue' | 'green' | 'amber' | 'purple' | 'teal' | 'indigo';

export interface AppThemeOption {
  id: ThemeId;
  nameBn: string;
  nameEn: string;
  swatch: string;
  primary: string;
  dark: string;
  deep: string;
  mid: string;
  light: string;
  soft: string;
  softHover: string;
}

export const APP_THEMES: AppThemeOption[] = [
  {
    id: 'red',
    nameBn: 'মেরুন রেড',
    nameEn: 'Maroon Red',
    swatch: '#8C0D18',
    primary: '#8C0D18',
    dark: '#700912',
    deep: '#52050B',
    mid: '#7A0A14',
    light: '#99101C',
    soft: '#FDF0F1',
    softHover: '#FBE4E6',
  },
  {
    id: 'blue',
    nameBn: 'রয়্যাল ব্লু',
    nameEn: 'Royal Blue',
    swatch: '#1D4ED8',
    primary: '#1D4ED8',
    dark: '#1E40AF',
    deep: '#172554',
    mid: '#1E3A8A',
    light: '#2563EB',
    soft: '#EFF6FF',
    softHover: '#DBEAFE',
  },
  {
    id: 'green',
    nameBn: 'এমারেল্ড গ্রিন',
    nameEn: 'Emerald Green',
    swatch: '#047857',
    primary: '#047857',
    dark: '#065F46',
    deep: '#022C22',
    mid: '#064E3B',
    light: '#059669',
    soft: '#ECFDF5',
    softHover: '#D1FAE5',
  },
  {
    id: 'amber',
    nameBn: 'গোল্ডেন ইয়েলো',
    nameEn: 'Golden Amber',
    swatch: '#D97706',
    primary: '#B45309',
    dark: '#92400E',
    deep: '#451A03',
    mid: '#78350F',
    light: '#D97706',
    soft: '#FFFBEB',
    softHover: '#FEF3C7',
  },
  {
    id: 'purple',
    nameBn: 'রয়্যাল পার্পল',
    nameEn: 'Royal Purple',
    swatch: '#6D28D9',
    primary: '#6D28D9',
    dark: '#5B21B6',
    deep: '#2E1065',
    mid: '#4C1D95',
    light: '#7C3AED',
    soft: '#F5F3FF',
    softHover: '#EDE9FE',
  },
  {
    id: 'teal',
    nameBn: 'ওশান টিল',
    nameEn: 'Ocean Teal',
    swatch: '#0F766E',
    primary: '#0F766E',
    dark: '#115E59',
    deep: '#042F2E',
    mid: '#134E4A',
    light: '#0D9488',
    soft: '#F0FDFA',
    softHover: '#CCFBF1',
  },
  {
    id: 'indigo',
    nameBn: 'ডিপ ইন্ডিগো',
    nameEn: 'Deep Indigo',
    swatch: '#4338CA',
    primary: '#4338CA',
    dark: '#3730A3',
    deep: '#1E1B4B',
    mid: '#312E81',
    light: '#4F46E5',
    soft: '#EEF2FF',
    softHover: '#E0E7FF',
  },
];

const THEME_STORAGE_KEY = 'hn_app_theme_color';

export function getSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (APP_THEMES.some((t) => t.id === raw)) {
      return raw as ThemeId;
    }
  } catch {
    // ignore storage errors
  }
  return 'red';
}

export function applyTheme(themeId: ThemeId): void {
  const found = APP_THEMES.find((t) => t.id === themeId) || APP_THEMES[0];
  try {
    localStorage.setItem(THEME_STORAGE_KEY, found.id);
  } catch {
    // ignore storage errors
  }
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', found.id);
  root.style.setProperty('--hn-primary', found.primary);
  root.style.setProperty('--hn-dark', found.dark);
  root.style.setProperty('--hn-deep', found.deep);
  root.style.setProperty('--hn-mid', found.mid);
  root.style.setProperty('--hn-light', found.light);
  root.style.setProperty('--hn-soft', found.soft);
  root.style.setProperty('--hn-soft-hover', found.softHover);
}
