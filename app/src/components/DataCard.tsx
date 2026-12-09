import { useRef, useState } from 'react';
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
      {msg && <p className={msg.startsWith('Ошибка') ? 'warn' : 'hint'}>{msg}</p>}
      <p className="hint">Резервная копия переносит все плавки и справочники на другое устройство; при восстановлении более свежие записи побеждают. Справочники можно править в Excel и загружать обратно (листы «Скрап», «Ферросплавы», «Усвоение»).</p>
    </Card>
  );
}
