import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_RECOVERY, type RecoveryTable } from '../calc';
import { db, type Process } from './db';
import { alive } from './repo';

/** Процессы выплавки и таблица усвоения для расчёта. */
export function useProcesses() {
  const all = useLiveQuery(() => db.processes.toArray(), []);
  const list: Process[] = alive(all ?? []).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  const table: RecoveryTable = { ...DEFAULT_RECOVERY };
  (all ?? []).forEach((p) => (table[p.id] = { scrap: p.scrap, ferro: p.ferro }));
  const label = (id: string) => (all ?? []).find((p) => p.id === id)?.name ?? 'Переплав отходов';
  return { list, table, label };
}

export function ProcessSelect({ value, onChange, list, title }: { value: string; onChange: (v: string) => void; list: Process[]; title?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} title={title ?? 'Процесс: определяет усвоение'}>
      {list.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
      {!list.some((p) => p.id === value) && <option value={value}>(удалённый процесс)</option>}
    </select>
  );
}
