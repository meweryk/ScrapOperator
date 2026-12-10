import { useEffect, useState } from 'react';
import { isNative } from '../native/platform';
import { checkLatest, onUpdate, openApkDownload, setAvailable, updateAvailable } from '../native/updates';

export { newer } from '../native/updates';

/**
 * Полоска «Доступна новая версия».
 * Android-приложение: при запуске и при возврате в приложение проверяет последний выпуск на GitHub, кнопка «Скачать» открывает APK.
 * Веб-версия (PWA): новая версия скачивается в фоне, включается по кнопке «Обновить».
 */
export function UpdateBanner() {
  const [apk, setApk] = useState<string | null>(updateAvailable());
  const [sw, setSw] = useState<ServiceWorker | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!isNative) return;
    let last = 0;
    const check = async () => {
      if (Date.now() - last < 10 * 60 * 1000) return;
      last = Date.now();
      const r = await checkLatest();
      if (r.ok && r.available && localStorage.getItem('so-skip-version') !== r.latest) setAvailable(r.latest);
    };
    const off = onUpdate((v) => { setApk(v); if (v) setHidden(false); });
    check();
    const onVis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    return () => { off(); document.removeEventListener('visibilitychange', onVis); };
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
        <button className="btn small" onClick={openApkDownload}>Скачать</button>
      ) : (
        <button className="btn small" onClick={() => sw?.postMessage({ type: 'SKIP_WAITING' })}>Обновить</button>
      )}
      <button className="btn ghost small" onClick={() => { if (apk) localStorage.setItem('so-skip-version', apk); setHidden(true); }}>Позже</button>
    </div>
  );
}
