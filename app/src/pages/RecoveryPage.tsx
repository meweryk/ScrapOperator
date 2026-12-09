import { useState } from 'react';
import { DEFAULT_RECOVERY, ELEMENTS, type MaterialKind, type PresetMethod } from '../calc';
import { db, type Process } from '../db/db';
import { remove, save } from '../db/repo';
import { useProcesses } from '../db/processes';
import { Card, Num } from '../components/ui';

const KIND: Record<MaterialKind, string> = { scrap: 'Из шихты', ferro: 'Из ферросплавов' };

export default function RecoveryPage() {
  const { list } = useProcesses();
  const [newName, setNewName] = useState('');
  const [from, setFrom] = useState('remelt');

  const add = async () => {
    const src = list.find((p) => p.id === from) ?? list[0];
    if (!newName.trim() || !src) return;
    await save(db.processes, { name: newName.trim(), scrap: src.scrap.slice(), ferro: src.ferro.slice(), order: 100 + list.length } as Process);
    setNewName('');
  };
  const patch = (p: Process, fn: (p: Process) => void) => {
    const n = structuredClone(p);
    fn(n);
    save(db.processes, n);
  };

  return (
    <div className="page-grid">
      <Card title="Новый процесс" className="span-2">
        <div className="row-fields">
          <label className="field">
            <span className="field-label">Название (например, «Окислительный, ДСП-12» или «Вакуумирование»)</span>
            <span className="field-box"><input value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} /></span>
          </label>
          <label className="field">
            <span className="field-label">Скопировать коэффициенты из</span>
            <select value={from} onChange={(e) => setFrom(e.target.value)}>
              {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" disabled={!newName.trim()} onClick={add}>+ Добавить процесс</button>
          </div>
        </div>
        <p className="hint">Процесс выбирается на каждом этапе плавки и в калькуляторе. Предустановки взяты из исходной программы.</p>
      </Card>

      {list.map((p) => (
        <Card
          key={p.id}
          className="span-2"
          title={<input className="title-input" value={p.name} onChange={(e) => patch(p, (n) => { n.name = e.target.value; })} />}
          actions={
            <>
              {p.builtin && (
                <button className="btn ghost small" onClick={() => patch(p, (n) => { n.scrap = DEFAULT_RECOVERY[p.id as PresetMethod].scrap.slice(); n.ferro = DEFAULT_RECOVERY[p.id as PresetMethod].ferro.slice(); })}>
                  Исходные значения
                </button>
              )}
              {!p.builtin && <button className="btn danger small" onClick={() => remove(db.processes, p.id)}>Удалить</button>}
            </>
          }
        >
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th className="sticky">Усвоение</th>{ELEMENTS.map((e) => <th key={e}>{e}</th>)}</tr>
              </thead>
              <tbody>
                {(['scrap', 'ferro'] as MaterialKind[]).map((k) => (
                  <tr key={k}>
                    <th className="sticky">{KIND[k]}</th>
                    {ELEMENTS.map((e, i) => (
                      <td key={e} className="edit-cell">
                        <Num value={p[k][i]} onChange={(v) => patch(p, (n) => { n[k][i] = v; })} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.author && <p className="hint">Изменил: {p.author}</p>}
        </Card>
      ))}
    </div>
  );
}
