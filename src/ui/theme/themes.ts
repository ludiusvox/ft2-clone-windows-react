export interface Theme {
  name: string;
  bg: string;
  panel: string;
  border: string;
  accent: string;
  accentHover: string;
  text: string;
  textDim: string;
}

export const THEMES: Record<string, Theme> = {
  'Dark mode': {
    name: 'Dark mode',
    bg: '#0F1115',
    panel: '#1A1D24',
    border: '#2A2E39',
    accent: '#4F8DFA',
    accentHover: '#3D74D9',
    text: '#E2E8F0',
    textDim: '#8B949E',
  },
  'Blues': {
    name: 'Blues',
    bg: '#0B192C',
    panel: '#1E3E62',
    border: '#2E5077',
    accent: '#008DDA',
    accentHover: '#0071B0',
    text: '#FFFFFF',
    textDim: '#90C8EC',
  },
  'Arctic': {
    name: 'Arctic',
    bg: '#0F172A',
    panel: '#1E293B',
    border: '#334155',
    accent: '#38BDF8',
    accentHover: '#0284C7',
    text: '#F8FAFC',
    textDim: '#94A3B8',
  },
  'Gold': {
    name: 'Gold',
    bg: '#1C1917',
    panel: '#292524',
    border: '#44403C',
    accent: '#F59E0B',
    accentHover: '#D97706',
    text: '#FEF3C7',
    textDim: '#A8A29E',
  },
  'Jungle': {
    name: 'Jungle',
    bg: '#064E3B',
    panel: '#047857',
    border: '#065F46',
    accent: '#34D399',
    accentHover: '#10B981',
    text: '#ECFDF5',
    textDim: '#6EE7B7',
  },
  'Rose': {
    name: 'Rose',
    bg: '#181825',
    panel: '#313244',
    border: '#45475A',
    accent: '#F5C2E7',
    accentHover: '#CBA6F7',
    text: '#CDD6F4',
    textDim: '#A6ADC8',
  },
  'Heavy Metal': {
    name: 'Heavy Metal',
    bg: '#121212',
    panel: '#1E1E1E',
    border: '#333333',
    accent: '#EF4444',
    accentHover: '#DC2626',
    text: '#E0E0E0',
    textDim: '#888888',
  },
  'Violent': {
    name: 'Violent',
    bg: '#2A0036',
    panel: '#3E0052',
    border: '#5B007A',
    accent: '#E056FD',
    accentHover: '#BE2ED6',
    text: '#F3CCFF',
    textDim: '#D188FF',
  },
  'LiTHe dark': {
    name: 'LiTHe dark',
    bg: '#12171A',
    panel: '#1C2329',
    border: '#2C3640',
    accent: '#00B4D8',
    accentHover: '#0096C7',
    text: '#EDF6F9',
    textDim: '#8D99AE',
  },
  'Aurora Borealis': {
    name: 'Aurora Borealis',
    bg: '#2E3440',
    panel: '#3B4252',
    border: '#4C566A',
    accent: '#88C0D0',
    accentHover: '#81A1C1',
    text: '#ECEFF4',
    textDim: '#D8DEE9',
  },
  'Why colors?': {
    name: 'Why colors?',
    bg: '#000000',
    panel: '#181818',
    border: '#444444',
    accent: '#FFFFFF',
    accentHover: '#CCCCCC',
    text: '#FFFFFF',
    textDim: '#888888',
  },
};

let currentThemeName = (typeof localStorage !== 'undefined' && localStorage.getItem('ft2_theme')) || 'Dark mode';

export function getCurrentTheme(): string {
  return currentThemeName;
}

export function applyTheme(themeName: string) {
  const theme = THEMES[themeName] || THEMES['Dark mode'];
  currentThemeName = theme.name;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('ft2_theme', theme.name);
  }

  const root = document.documentElement;
  root.style.setProperty('--color-bg', theme.bg);
  root.style.setProperty('--color-panel', theme.panel);
  root.style.setProperty('--color-border', theme.border);
  root.style.setProperty('--color-accent', theme.accent);
  root.style.setProperty('--color-accent-hover', theme.accentHover);
  root.style.setProperty('--color-text', theme.text);
  root.style.setProperty('--color-text-dim', theme.textDim);
}

// Initial application of active theme
applyTheme(currentThemeName);
