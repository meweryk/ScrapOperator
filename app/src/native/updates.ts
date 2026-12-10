import { CapacitorHttp } from '@capacitor/core';
import { APP_VERSION } from '../data/versions';
import { isNative } from './platform';

export const REPO = 'meweryk/ScrapOperator';
export const APK_URL = `https://github.com/${REPO}/releases/latest/download/ScrapOperator.apk`;
const API = `https://api.github.com/repos/${REPO}/releases/latest`;

/** 0.7.10 > 0.7.9 */
export function newer(a: string, b: string) {
  const pa = a.replace(/^v/, '').split('.').map(Number), pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

export type UpdateResult = { ok: true; latest: string; available: boolean } | { ok: false; error: string };

/**
 * Последний выпуск на GitHub. В Android-приложении запрос идёт нативно (CapacitorHttp),
 * мимо WebView, поэтому не зависит от CORS и кэша.
 */
export async function checkLatest(): Promise<UpdateResult> {
  try {
    let tag: string;
    if (isNative) {
      const r = await CapacitorHttp.get({ url: API, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ScrapOperator' }, connectTimeout: 10000, readTimeout: 10000 });
      if (r.status !== 200) return { ok: false, error: `GitHub ответил ${r.status}` };
      const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      tag = String(data?.tag_name ?? '');
    } else {
      const r = await fetch(API, { cache: 'no-store' });
      if (!r.ok) return { ok: false, error: `GitHub ответил ${r.status}` };
      tag = String((await r.json()).tag_name ?? '');
    }
    const latest = tag.replace(/^v/, '');
    if (!latest) return { ok: false, error: 'GitHub не вернул номер версии' };
    return { ok: true, latest, available: newer(latest, APP_VERSION) };
  } catch (e) {
    return { ok: false, error: `нет связи с GitHub (${(e as Error)?.message ?? e})` };
  }
}

/** Открыть скачивание APK во внешнем браузере (WebView сам APK не скачивает). */
export async function openApkDownload() {
  if (isNative) {
    // ссылка на чужой сайт в Capacitor открывается системным браузером
    window.location.href = APK_URL;
  } else window.open(APK_URL, '_blank', 'noopener');
}

// Общее состояние: полоска сверху и кнопка «Проверить обновления» видят одно и то же.
let available: string | null = null;
const subs = new Set<(v: string | null) => void>();
export const updateAvailable = () => available;
export const onUpdate = (f: (v: string | null) => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setAvailable(v: string | null) { available = v; subs.forEach((f) => f(v)); }
