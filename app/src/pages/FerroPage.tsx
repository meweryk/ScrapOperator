import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ELEMENTS, type Element } from '../calc';
import { db, type FerroAlloy } from '../db/db';
import { alive, remove, save } from '../db/repo';
import { Card, ChemGrid, Modal, type ChemStr } from '../components/ui';
import { fmt, num } from '../format';

export default function FerroPage() {
  const rows = alive(useLiveQuery(() => db.ferro.toArray(), []) ?? []);
  const [edit, setEdit] = useState<Partial<FerroAlloy> | null>(null);
  const [chem, setChem] = useState<ChemStr>({});
  const open = (r?: FerroAlloy) => {
    setEdit(r ?? { name: '', grade: '', lead: 'Cr' });
    setChem(Object.fromEntries(Object.entries(r?.chem ?? {}).map(([k, v]) => [k, String(v)])));
  };
  const submit = async () => {
    if (!edit?.grade) return;
    const c = Object.fromEntries(Object.entries(chem).filter(([, v]) => num(v) > 0).map(([k, v]) => [k, num(v)]));
    await save(db.ferro, { ...(edit as FerroAlloy), chem: c });
    setEdit(null);
  };
  return (
    <div className="page-grid">
      <Card title="Ферросплавы" className="span-2" actions={<button className="btn" onClick={() => open()}>+ Ферросплав</button>}>
        <p className="hint">Типовые составы. Перед расчётом сверяйте с сертификатом партии; нажмите на строку, чтобы изменить.</p>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th className="sticky">Марка</th>
                <th>Ведущий</th>
                {ELEMENTS.map((e) => <th key={e}>{e}%</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => open(r)} title={r.name}>
                  <th className="sticky">{r.grade}</th>
                  <td><b>{r.lead}</b></td>
                  {ELEMENTS.map((e) => <td key={e} className={e === r.lead ? 'lead' : ''}>{fmt(r.chem[e] ?? 0, 3)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Ферросплав ${edit.grade}` : 'Новый ферросплав'}>
        {edit && (
          <div className="form">
            <div className="row-fields">
              <label className="field"><span className="field-label">Марка</span>
                <span className="field-box"><input value={edit.grade ?? ''} onChange={(e) => setEdit({ ...edit, grade: e.target.value })} /></span></label>
              <label className="field"><span className="field-label">Название</span>
                <span className="field-box"><input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></span></label>
              <label className="field"><span className="field-label">Ведущий элемент</span>
                <select value={edit.lead} onChange={(e) => setEdit({ ...edit, lead: e.target.value as Element })}>
                  {ELEMENTS.map((e) => <option key={e}>{e}</option>)}
                </select></label>
            </div>
            <div className="sub-label">Химсостав, %</div>
            <ChemGrid value={chem} onChange={setChem} highlight={[edit.lead as Element]} />
            <div className="modal-actions">
              {edit.id && <button className="btn danger" onClick={async () => { await remove(db.ferro, edit.id!); setEdit(null); }}>Удалить</button>}
              <button className="btn" onClick={submit}>Сохранить</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
