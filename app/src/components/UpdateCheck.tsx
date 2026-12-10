import { useState } from 'react';
import { APP_VERSION } from '../data/versions';
import { isNative } from '../native/platform';
import { checkLatest, openApkDownload, setAvailable } from '../native/updates';

/** Кнопка «Проверить обновления» с результатом проверки. */
export function UpdateCheck({ compact }: { compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; latest?: string; warn?: boolean } | null>(null);
  const run = async () => {
    setBusy(true);
    setMsg(null);
    if (!isNative) await navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => undefined);
    const r = await checkLatest();
    setBusy(false);
    if (!r.ok) return setMsg({ text: `Не удалось проверить: ${r.error}.`, warn: true });
    if (!r.available) return setMsg({ text: `У вас последняя версия ${APP_VERSION}.` });
    localStorage.removeItem('so-skip-version');
    setAvailable(r.latest);
    setMsg({ text: isNative ? `Доступна версия ${r.latest} (у вас ${APP_VERSION}).` : `Доступна версия ${r.latest}. Страница обновится после загрузки — нажмите «Обновить» в полоске сверху.`, latest: r.latest });
  };
  return (
    <div className={compact ? 'update-check compact' : 'update-check'}>
      <button className={`btn ${compact ? 'ghost small' : ''}`} disabled={busy} onClick={run}>{busy ? 'Проверяю…' : 'Проверить обновления'}</button>
      {msg && (
        <p className={msg.warn ? 'warn' : 'hint'}>
          {msg.text}{' '}
          {msg.latest && isNative && <button className="btn small" onClick={openApkDownload}>Скачать {msg.latest}</button>}
        </p>
      )}
    </div>
  );
}
