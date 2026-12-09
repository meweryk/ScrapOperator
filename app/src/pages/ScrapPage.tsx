import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ELEMENTS, type Element } from '../calc';
import { db, type ScrapType } from '../db/db';
import { alive, remove, save } from '../db/repo';
import { Card, ChemGrid, Modal, type ChemStr } from '../components/ui';
import { fmt, num } from '../format';
import { SCRAP_A_SECTION } from '../data/scrapA';

const COLS = ELEMENTS as unknown as Element[];

export default function ScrapPage() {
  const rows = alive(useLiveQuery(() => db.scrap.toArray(), []) ?? []);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<ScrapType> | null>(null);
  const [chem, setChem] = useState<ChemStr>({});
  // раскрытые разделы (аккордеон); при поиске раскрыты все найденные
  const [openSec, setOpenSec] = useState<Set<string>>(() => new Set(['СВОИ ВИДЫ СКРАПА']));
  const toggle = (sec: string) => setOpenSec((o) => { const n = new Set(o); if (n.has(sec)) n.delete(sec); else n.add(sec); return n; });

  const groups = useMemo(() => {
    const f = q.trim().toLowerCase();
    const m = new Map<string, ScrapType[]>();
    rows
      .filter((r) => !f || r.code.toLowerCase().includes(f) || (r.group ?? '').toLowerCase().includes(f) || r.section.toLowerCase().includes(f))
      .forEach((r) => {
        const k = r.custom ? 'СВОИ ВИДЫ СКРАПА' : r.section;
        m.set(k, [...(m.get(k) ?? []), r]);
      });
    const rank = (k: string) => (k.startsWith('СВОИ') ? 0 : k === SCRAP_A_SECTION ? 1 : 2);
    return [...m.entries()].sort(([a], [b]) => rank(a) - rank(b));
  }, [rows, q]);

  const open = (r?: ScrapType) => {
    setEdit(r ?? { custom: true, section: 'СВОИ ВИДЫ СКРАПА', code: '' });
    setChem(Object.fromEntries(Object.entries(r?.chem ?? {}).map(([k, v]) => [k, String(v)])));
  };
  const submit = async () => {
    if (!edit?.code) return;
    const c = Object.fromEntries(Object.entries(chem).filter(([, v]) => num(v) > 0).map(([k, v]) => [k, num(v)]));
    await save(db.scrap, { ...(edit as ScrapType), chem: c });
    setEdit(null);
  };

  return (
    <div className="page-grid">
      <Card
        title={`Скрап: группы отходов (${rows.length})`}
        className="span-2"
        actions={
          <>
            <input className="search" placeholder="Поиск по группе…" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn ghost small" onClick={() => setOpenSec(new Set(groups.map(([g]) => g)))}>Развернуть все</button>
            <button className="btn ghost small" onClick={() => setOpenSec(new Set())}>Свернуть все</button>
            <button className="btn" onClick={() => open()}>+ Свой скрап</button>
          </>
        }
      >
        <p className="hint">Составы прикидочные; C и P — типовые по разделу. Точный состав партии по входному контролю правится в добавке плавки.</p>
        <div className="table-wrap tall">
          <table className="data">
            <thead>
              <tr>
                <th className="sticky">Группа</th>
                {COLS.map((e) => <th key={e}>{e}%</th>)}
              </tr>
            </thead>
            {groups.map(([sec, list]) => {
              const isOpen = !!q.trim() || openSec.has(sec);
              return (
              <tbody key={sec}>
                <tr className={`section-row clickable ${isOpen ? 'open' : ''}`} onClick={() => toggle(sec)}>
                  <th className="sticky" colSpan={COLS.length + 1}><span className="chev">{isOpen ? '▾' : '▸'}</span> {sec} <small className="muted">({list.length})</small></th>
                </tr>
                {isOpen && list.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => open(r)} title={[r.group, r.note].filter(Boolean).join(' · ')}>
                    <th className="sticky">{r.code}</th>
                    {COLS.map((e) => <td key={e}>{fmt(r.chem[e] ?? 0, 3)}</td>)}
                  </tr>
                ))}
              </tbody>
              );
            })}
          </table>
        </div>
      </Card>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Скрап ${edit.code}` : 'Новый вид скрапа'}>
        {edit && (
          <div className="form">
            <label className="field"><span className="field-label">Обозначение</span>
              <span className="field-box"><input value={edit.code ?? ''} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></span></label>
            <label className="field"><span className="field-label">Раздел / группа</span>
              <span className="field-box"><input value={edit.group ?? ''} onChange={(e) => setEdit({ ...edit, group: e.target.value })} /></span></label>
            <div className="sub-label">Химсостав, %</div>
            <ChemGrid value={chem} onChange={setChem} />
            <label className="field"><span className="field-label">Примечание</span>
              <span className="field-box"><input value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></span></label>
            <div className="modal-actions">
              {edit.id && edit.custom && <button className="btn danger" onClick={async () => { await remove(db.scrap, edit.id!); setEdit(null); }}>Удалить</button>}
              <button className="btn" onClick={submit}>Сохранить</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
