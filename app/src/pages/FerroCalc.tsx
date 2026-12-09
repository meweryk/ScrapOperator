import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { calcFerro, DEFAULT_RECOVERY, ELEMENTS, idx, METHOD_LABEL, targetChem, type Element, type Method } from '../calc';
import { db } from '../db/db';
import { alive } from '../db/repo';
import { usePersistent } from '../hooks';
import { Card, ChemGrid, NumInput, type ChemStr } from '../components/ui';
import { fmt, kg, num } from '../format';

interface Draft {
  method: Method;
  meltMass: string;
  meltChem: ChemStr;
  min: ChemStr;
  max: ChemStr;
  alloyIds: string[];
  massGain: 'lead' | 'full';
}

const EMPTY: Draft = { method: 'remelt', meltMass: '', meltChem: {}, min: {}, max: {}, alloyIds: [], massGain: 'lead' };
const toVec = (c: ChemStr) => ELEMENTS.map((e) => num(c[e]));

export default function FerroCalc() {
  const [d, setD] = usePersistent<Draft>('draft-ferro', EMPTY);
  const ferro = alive(useLiveQuery(() => db.ferro.toArray(), []) ?? []);
  const recovery = useLiveQuery(() => db.settings.get('recovery'), [])?.value as typeof DEFAULT_RECOVERY | undefined;
  const K = (recovery ?? DEFAULT_RECOVERY)[d.method].ferro;
  const set = (p: Partial<Draft>) => setD((o) => ({ ...o, ...p }));

  const min = toVec(d.min), max = toVec(d.max);
  const target = targetChem(min, max);
  const chosen = d.alloyIds.map((id) => ferro.find((f) => f.id === id)).filter(Boolean) as typeof ferro;

  const res = useMemo(() => {
    const mass = num(d.meltMass);
    if (!(mass > 0) || chosen.length === 0) return null;
    const usable = chosen.filter((a) => target[idx(a.lead)] > 0);
    if (usable.length === 0) return null;
    return {
      usable,
      r: calcFerro({
        meltMass: mass,
        meltPct: toVec(d.meltChem),
        target,
        K,
        massGain: d.massGain,
        alloys: usable.map((a) => ({ lead: idx(a.lead), chem: ELEMENTS.map((e) => a.chem[e] ?? 0), name: a.grade })),
      }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(d), JSON.stringify(chosen), JSON.stringify(K)]);

  const toggle = (id: string) => {
    const f = ferro.find((x) => x.id === id)!;
    const has = d.alloyIds.includes(id);
    // на один ведущий элемент — один сплав, как в исходной программе
    const others = d.alloyIds.filter((x) => ferro.find((y) => y.id === x)?.lead !== f.lead);
    set({ alloyIds: has ? d.alloyIds.filter((x) => x !== id) : [...others, id] });
  };

  const status = (i: number, v: number) => (!v ? '' : max[i] > 0 && v > max[i] ? 'over' : min[i] > 0 && v < min[i] ? 'under' : 'ok');
  const noTarget = chosen.filter((a) => !(target[idx(a.lead)] > 0));

  return (
    <div className="page-grid">
      <Card title="Марка: химсостав по ТУ" className="span-2">
        <div className="two-rows">
          <div>
            <div className="sub-label">Нижняя граница, %</div>
            <ChemGrid value={d.min} onChange={(min) => set({ min })} />
          </div>
          <div>
            <div className="sub-label">Верхняя граница, %</div>
            <ChemGrid value={d.max} onChange={(max) => set({ max })} />
          </div>
        </div>
        <p className="hint">Расчёт ведётся на содержание «ниже среднего»: (7·min + 3·max)/10.</p>
      </Card>

      <Card title="Расплав (взвешенный полупродукт)">
        <div className="row-fields">
          <NumInput label="Масса" suffix="т" value={d.meltMass} onChange={(meltMass) => set({ meltMass })} />
          <label className="field">
            <span className="field-label">Метод выплавки</span>
            <select value={d.method} onChange={(e) => set({ method: e.target.value as Method })}>
              {(Object.keys(METHOD_LABEL) as Method[]).map((m) => (
                <option key={m} value={m}>{METHOD_LABEL[m]}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="sub-label">Химсостав пробы, %</div>
        <ChemGrid value={d.meltChem} onChange={(meltChem) => set({ meltChem })} />
      </Card>

      <Card title="Ферросплавы" actions={<button className="btn ghost" onClick={() => set({ alloyIds: [] })}>Сброс</button>}>
        <div className="chips">
          {ferro.map((f) => (
            <button key={f.id} className={`chip ${d.alloyIds.includes(f.id) ? 'on' : ''}`} onClick={() => toggle(f.id)} title={f.name}>
              <b>{f.grade}</b>
              <small>{f.lead} {f.chem[f.lead]}%</small>
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={d.massGain === 'full'} onChange={(e) => set({ massGain: e.target.checked ? 'full' : 'lead' })} />
          Прирост массы по всем элементам сплава (по умолчанию — по ведущему, как в исходной программе)
        </label>
        {noTarget.length > 0 && <p className="warn">Не задано содержание в марке для: {noTarget.map((a) => `${a.grade} (${a.lead})`).join(', ')}.</p>}
      </Card>

      <Card title="Результат" className="span-2">
        {!res ? (
          <p className="hint">Введите массу расплава, химсостав марки и выберите ферросплавы.</p>
        ) : (
          <>
            <div className="result-list">
              {res.usable.map((a, j) => (
                <div key={a.id} className="result-item">
                  <span className="result-grade">{a.grade}</span>
                  <span className="result-mass">{kg(res.r.masses[j])}</span>
                  <small>по {a.lead}: {fmt(target[idx(a.lead)], 3)}%</small>
                </div>
              ))}
              <div className="result-item total">
                <span className="result-grade">Расплав после добавок</span>
                <span className="result-mass">{fmt(res.r.meltMass, 3)} т</span>
              </div>
            </div>
            {res.r.warnings.map((w) => (
              <p key={w} className="warn">{w}</p>
            ))}
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th className="sticky">%</th>
                    {ELEMENTS.map((e) => <th key={e}>{e}</th>)}
                  </tr>
                </thead>
                <tbody>
                  <tr><th className="sticky">min</th>{min.map((v, i) => <td key={i}>{fmt(v, 3)}</td>)}</tr>
                  <tr><th className="sticky">max</th>{max.map((v, i) => <td key={i}>{fmt(v, 3)}</td>)}</tr>
                  <tr><th className="sticky">Цель</th>{target.map((v, i) => <td key={i}>{fmt(v, 3)}</td>)}</tr>
                  <tr><th className="sticky">Проба</th>{toVec(d.meltChem).map((v, i) => <td key={i} className={status(i, v)}>{fmt(v, 3)}</td>)}</tr>
                  <tr className="strong"><th className="sticky">Прогноз</th>{res.r.meltPct.map((v, i) => <td key={i} className={status(i, v)}>{fmt(v, 3)}</td>)}</tr>
                </tbody>
              </table>
            </div>
            <p className="hint">Усвоение ({METHOD_LABEL[d.method].toLowerCase()}, ферросплавы): {ELEMENTS.map((e: Element, i) => `${e} ${K[i]}`).join(' · ')}</p>
          </>
        )}
      </Card>
    </div>
  );
}
