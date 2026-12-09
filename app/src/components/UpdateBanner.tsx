import { useEffect, useState } from 'react';
import { APP_VERSION } from '../data/versions';
import { isNative } from '../native/platform';

const REPO = 'meweryk/ScrapOperator';
const APK_URL = `https://github.com/${REPO}/releases/latest/download/ScrapOperator.apk`;

/** 0.7.10 > 0.7.9 */
export function newer(a: string, b: string) {
  const pa = a.replace(/^v/, '').split('.').map(Number), pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

/**
 * Полоска «Доступна новая версия».
 * Android-приложение: при запуске и при возврате в приложение проверяет последний выпуск на GitHub, кнопка «Скачать» открывает APK.
 * Веб-версия (PWA): новая версия скачивается в фоне, включается по кнопке «Обновить».
 */
export function UpdateBanner() {
  const [apk, setApk] = useState<string | null>(null);
  const [sw, setSw] = useState<ServiceWorker | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!isNative) return;
    let last = 0;
    const check = async () => {
      if (Date.now() - last < 30 * 60 * 1000 || !navigator.onLine) return;
      last = Date.now();
      try {
        const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
        if (!r.ok) return;
        const tag = String((await r.json()).tag_name ?? '').replace(/^v/, '');
        if (tag && newer(tag, APP_VERSION) && localStorage.getItem('so-skip-version') !== tag) setApk(tag);
      } catch {
        /* нет сети — проверим позже */
      }
    };
    check();
    const onVis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (isNative || !('serviceWorker' in navigator)) return;
    let reg: ServiceWorkerRegistration | undefined;
    const watch = (w: ServiceWorker | null) => {
      if (!w) return;
      if (w.state === 'installed' && navigator.serviceWorker.controller) setSw(w);
      else w.addEventListener('statechange', () => w.state === 'installed' && navigator.serviceWorker.controller && setSw(w));
    };
    navigator.serviceWorker.getRegistration().then((r) => {
      reg = r;
      if (!r) return;
      watch(r.waiting);
      r.addEventListener('updatefound', () => watch(r.installing));
    });
    // проверка обновления раз в час, пока страница открыта
    const t = window.setInterval(() => reg?.update().catch(() => undefined), 60 * 60 * 1000);
    let reloading = false;
    const onCtrl = () => { if (!reloading) { reloading = true; location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', onCtrl);
    return () => { clearInterval(t); navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); };
  }, []);

  if (hidden || (!apk && !sw)) return null;
  return (
    <div className="update-banner" role="status">
      <span>{apk ? `Доступна новая версия ${apk}` : 'Доступна новая версия программы'}</span>
      {apk ? (
        <a className="btn small" href={APK_URL}>Скачать</a>
      ) : (
        <button className="btn small" onClick={() => sw?.postMessage({ type: 'SKIP_WAITING' })}>Обновить</button>
      )}
      <button className="btn ghost small" onClick={() => { if (apk) localStorage.setItem('so-skip-version', apk); setHidden(true); }}>Позже</button>
    </div>
  );
}
