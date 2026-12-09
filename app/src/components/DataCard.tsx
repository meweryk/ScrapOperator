import { useEffect, useRef, useState } from 'react';
import { flush, mirrorState, onMirror } from '../native/mirror';
import { Card } from './ui';
import { backupJson, catalogWorkbook, importCatalog, restoreJson } from '../io/backup';
import { download, XLSX_TYPE } from '../io/download';
import { useProcesses } from '../db/processes';

/** Обмен данными: Excel и резервная копия. */
export function DataCard() {
  const procs = useProcesses();
  const jsonIn = useRef<HTMLInputElement>(null);
  const xlsIn = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg('');
    try {
      const m = await fn();
      if (m) setMsg(m);
    } catch (e) {
      setMsg(`Ошибка: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <Card title="Данные: Excel и резервная копия" className="span-2">
      <div className="data-actions">
        <button className="btn" disabled={busy} onClick={() => run(async () => {
          const wb = await catalogWorkbook(procs.label);
          download(await wb.xlsx.writeBuffer(), `ScrapOperator_журнал_${stamp}.xlsx`, XLSX_TYPE);
        })}>Журнал и справочники → Excel</button>
        <button className="btn ghost" disabled={busy} onClick={() => xlsIn.current?.click()}>Загрузить справочники из Excel</button>
        <button className="btn ghost" disabled={busy} onClick={() => run(async () => download(await backupJson(), `ScrapOperator_копия_${stamp}.json`, 'application/json'))}>Резервная копия</button>
        <button className="btn ghost" disabled={busy} onClick={() => jsonIn.current?.click()}>Восстановить из копии</button>
      </div>
      <input ref={xlsIn} type="file" accept=".xlsx" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) run(async () => importCatalog(await f.arrayBuffer()));
      }} />
      <input ref={jsonIn} type="file" accept=".json,application/json" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) run(async () => {
          const r = await restoreJson(await f.text());
          return `Восстановлено: новых ${r.added}, обновлено ${r.updated}, без изменений ${r.skipped}.`;
        });
      }} />
      <StorageLine />
      {msg && <p className={msg.startsWith('Ошибка') ? 'warn' : 'hint'}>{msg}</p>}
      <p className="hint">Резервная копия переносит все плавки и справочники на другое устройство; при восстановлении более свежие записи побеждают. Справочники можно править в Excel и загружать обратно (листы «Скрап», «Ферросплавы», «Усвоение»).</p>
    </Card>
  );
}

/** Где лежат данные: файл на телефоне (Android-приложение) или хранилище браузера (PWA). */
function StorageLine() {
  const [m, setM] = useState(mirrorState());
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => onMirror(setM), []);
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => undefined); }, []);
  if (m.enabled)
    return (
      <p className={m.error ? 'warn' : 'hint'}>
        База хранится в файле телефона: <b>{m.place}/scrapoperator-db.json</b>, фото в папке photos, ежедневные копии в backups.
        {m.lastSaved ? ` Сохранено в ${new Date(m.lastSaved).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.` : ''}
        {m.error ? ` Ошибка записи: ${m.error}` : ''}{' '}
        <button className="btn ghost small" onClick={() => flush()}>Сохранить сейчас</button>
      </p>
    );
  return (
    <p className="hint">
      В браузере база хранится в памяти сайта{persisted ? ' (защищена от автоочистки)' : ''}. Очистка данных сайта в браузере её удалит, поэтому делайте резервную копию или установите Android-приложение, оно пишет базу в файл на телефоне.
    </p>
  );
}
