import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { type Element } from '../calc';
import { db, type ScrapType } from '../db/db';
import { alive, remove, save } from '../db/repo';
import { Card, ChemGrid, Modal, type ChemStr } from '../components/ui';
import { fmt, num } from '../format';
import { SCRAP_A, SCRAP_A_SECTION } from '../data/scrapA';

// Порядок колонок как в таблице групп отходов (MetalWasteGroup): легирующие, затем типовые C и P
const COLS: Element[] = ['Ni', 'Cr', 'Mo', 'Cu', 'Mn', 'W', 'V', 'Co', 'Si', 'Ti', 'Al', 'Nb'];
const TYPICAL: Element[] = ['C', 'P'];
const OWN = 'СВОИ ВИДЫ СКРАПА';

type Sub = { name: string; key: string; rows: ScrapType[] };
type Sec = { name: string; subs: Sub[] };

export default function ScrapPage() {
  const rows = alive(useLiveQuery(() => db.scrap.toArray(), []) ?? []);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<ScrapType> | null>(null);
  const [chem, setChem] = useState<ChemStr>({});
  // аккордеон по подгруппам: открыта одна подгруппа (как в исходной таблице)
  const [openSub, setOpenSub] = useState<string | null>(null);
  const searching = !!q.trim();

  const sections = useMemo(() => {
    const f = q.trim().toLowerCase();
    const secs = new Map<string, Map<string, ScrapType[]>>();
    // порядок как в исходной таблице: по номеру строки справочника, группа А — по порядку видов
    const order = (r: ScrapType) => {
      const a = SCRAP_A.findIndex((x) => `seed-scrap-a-${x.code}` === r.id);
      if (a >= 0) return a;
      const m = /^seed-scrap-(\d+)$/.exec(r.id);
      return m ? 1000 + Number(m[1]) : 100000 + r.updatedAt / 1e13;
    };
    for (const r of [...rows].sort((x, y) => order(x) - order(y))) {
      if (f && !`${r.code} ${r.group ?? ''} ${r.note ?? ''}`.toLowerCase().includes(f)) continue;
      const sec = r.custom ? OWN : r.section;
      const sub = r.custom ? 'Свои виды' : r.group || r.section;
      if (!secs.has(sec)) secs.set(sec, new Map());
      const m = secs.get(sec)!;
      m.set(sub, [...(m.get(sub) ?? []), r]);
    }
    const rank = (k: string) => (k === OWN ? 0 : k === SCRAP_A_SECTION ? 1 : 2);
    return [...secs.entries()]
      .sort(([a], [b]) => rank(a) - rank(b))
      .map(([name, m]): Sec => ({ name, subs: [...m.entries()].map(([sub, list]) => ({ name: sub, key: `${name}|${sub}`, rows: list })) }));
  }, [rows, q]);

  const open = (r?: ScrapType) => {
    setEdit(r ?? { custom: true, section: OWN, code: '' });
    setChem(Object.fromEntries(Object.entries(r?.chem ?? {}).map(([k, v]) => [k, String(v)])));
  };
  const submit = async () => {
    if (!edit?.code) return;
    const c = Object.fromEntries(Object.entries(chem).filter(([, v]) => num(v) > 0).map(([k, v]) => [k, num(v)]));
    await save(db.scrap, { ...(edit as ScrapType), chem: c });
    setEdit(null);
  };
  const span = COLS.length + TYPICAL.length + 2;

  return (
    <div className="page-grid">
      <Card
        title={`Группы отходов (${rows.length})`}
        className="span-2"
        actions={
          <>
            <input className="search" placeholder="По группе…" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn" onClick={() => open()}>+ Свой скрап</button>
          </>
        }
      >
        <p className="hint">Нажмите подгруппу, чтобы увидеть виды отходов и их химсостав. Составы прикидочные; C и P — типовые по разделу. Точный состав партии — по входному контролю.</p>
        <div className="table-wrap tall">
          <table className="data scrap-tree">
            <thead>
              <tr>
                <th className="sticky">Группа отходов</th>
                {COLS.map((e) => <th key={e}>{e}%</th>)}
                {TYPICAL.map((e) => <th key={e} className="typ" title="Типовое содержание">{e}%</th>)}
                <th className="left">Прим.</th>
              </tr>
            </thead>
            {sections.map((sec) => (
              <tbody key={sec.name}>
                <tr className="sec-row"><th colSpan={span}><span className="tree-label">{sec.name}</span></th></tr>
                {sec.subs.map((sub) => {
                  const isOpen = searching || openSub === sub.key;
                  return [
                    <tr key={sub.key} className={`sub-row ${isOpen ? 'open' : ''}`} onClick={() => setOpenSub(isOpen && !searching ? null : sub.key)}>
                      <th colSpan={span}><span className="tree-label"><span className="chev">{isOpen ? '▾' : '▸'}</span>{sub.name} <small>({sub.rows.length})</small></span></th>
                    </tr>,
                    ...(isOpen
                      ? sub.rows.map((r) => (
                          <tr key={r.id} className="clickable" onClick={() => open(r)}>
                            <th className="sticky code">{r.code}</th>
                            {COLS.map((e) => <td key={e}>{r.chem[e] ? fmt(r.chem[e]!, 3) : ''}</td>)}
                            {TYPICAL.map((e) => <td key={e} className="typ">{r.chem[e] ? fmt(r.chem[e]!, 3) : ''}</td>)}
                            <td className="left muted">{r.note ?? ''}</td>
                          </tr>
                        ))
                      : []),
                  ];
                })}
              </tbody>
            ))}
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
