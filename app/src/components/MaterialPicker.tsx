import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ELEMENTS } from '../calc';
import { db, type Chem } from '../db/db';
import { alive } from '../db/repo';
import { Modal } from './ui';

export interface Picked {
  name: string;
  kind: 'scrap' | 'ferro';
  chem: Chem;
  source: 'scrap' | 'ferro';
  refId: string;
}

const chemLine = (c: Chem) =>
  ELEMENTS.filter((e) => c[e])
    .map((e) => `${e} ${c[e]}`)
    .join(' · ');

/** Выбор материала из справочника скрапа или ферросплавов. */
export function MaterialPicker({ open, mode, onClose, onPick }: { open: boolean; mode: 'scrap' | 'ferro'; onClose: () => void; onPick: (p: Picked) => void }) {
  const scrap = alive(useLiveQuery(() => db.scrap.toArray(), []) ?? []);
  const ferro = alive(useLiveQuery(() => db.ferro.toArray(), []) ?? []);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const f = q.trim().toLowerCase();
    const items =
      mode === 'scrap'
        ? scrap.map((s) => ({ id: s.id, title: s.code, sub: s.custom ? 'свой' : s.group ?? s.section, chem: s.chem, custom: s.custom }))
        : ferro.map((x) => ({ id: x.id, title: x.grade, sub: x.name, chem: x.chem, custom: false }));
    return items
      .filter((i) => !f || i.title.toLowerCase().includes(f) || (i.sub ?? '').toLowerCase().includes(f))
      .sort((a, b) => Number(!!b.custom) - Number(!!a.custom))
      .slice(0, 200);
  }, [scrap, ferro, q, mode]);
  return (
    <Modal open={open} onClose={onClose} title={mode === 'scrap' ? 'Выбор скрапа' : 'Выбор ферросплава'}>
      <input className="search wide" autoFocus placeholder="Поиск…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="pick-list">
        {list.map((i) => (
          <button
            key={i.id}
            className="pick-item"
            onClick={() => {
              onPick({ name: i.title, kind: mode, chem: i.chem, source: mode, refId: i.id });
              setQ('');
            }}
          >
            <span className="pick-title">{i.title}</span>
            <span className="pick-sub">{i.sub}</span>
            <span className="pick-chem">{chemLine(i.chem)}</span>
          </button>
        ))}
        {list.length === 0 && <p className="hint">Ничего не найдено. Свой материал можно добавить в разделе «Скрап» или «Ферросплавы».</p>}
      </div>
    </Modal>
  );
}
