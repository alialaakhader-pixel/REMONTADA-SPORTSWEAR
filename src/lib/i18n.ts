import { useEffect, useState } from 'react';
import { EN } from './translations';

export type Lang = 'ar' | 'en';

const STORAGE_KEY = 'remontada_lang';
const listeners = new Set<() => void>();

let current: Lang = 'ar';

const TITLES = {
  ar: 'REMONTADA SPORTSWEAR — ارتقِ إلى مستواك التالي',
  en: 'REMONTADA SPORTSWEAR — Level up your game',
};

function applyDocument() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('lang', current);
  root.setAttribute('dir', current === 'ar' ? 'rtl' : 'ltr');
  document.title = TITLES[current];
}

export function getLang(): Lang {
  return current;
}

/** Read the saved choice and sync <html lang/dir> before the first render. */
export function initLang(): Lang {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('lang');
    if (fromUrl === 'en' || fromUrl === 'ar') {
      current = fromUrl;
      localStorage.setItem(STORAGE_KEY, current);
      applyDocument();
      return current;
    }
  } catch {
    /* ignore */
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') current = saved;
  } catch {
    /* private mode: keep the default */
  }
  applyDocument();
  return current;
}

export function setLang(next: Lang) {
  current = next === 'en' ? 'en' : 'ar';
  try {
    localStorage.setItem(STORAGE_KEY, current);
  } catch {
    /* ignore */
  }
  applyDocument();
  listeners.forEach((fn) => fn());
}

export function subscribeLang(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Translate an Arabic UI string. Placeholders look like {0}, {1}. */
export function t(ar: string, ...args: Array<string | number>): string {
  const key = String(ar ?? '');
  let out = current === 'en' ? EN[key] ?? key : key;
  if (args.length) {
    out = out.replace(/\{(\d+)\}/g, (match: string, index: string) => {
      const value = args[Number(index)];
      return value === undefined || value === null ? match : String(value);
    });
  }
  return out;
}

/** Store content (product titles, category names, banner text): prefer the English copy when there is one. */
export function pick(ar?: string | null, en?: string | null): string {
  const english = String(en ?? '').trim();
  if (current === 'en' && english) return english;
  return String(ar ?? '');
}

/** "rtl" for Arabic, "ltr" for English — read at render time. */
export function dirAttr(): 'rtl' | 'ltr' {
  return current === 'ar' ? 'rtl' : 'ltr';
}

/** Re-render the tree when the visitor switches language. */
export function useLang(): [Lang, (next: Lang) => void] {
  const [lang, setLangState] = useState<Lang>(getLang());
  useEffect(() => subscribeLang(() => setLangState(getLang())), []);
  return [lang, setLang];
}
