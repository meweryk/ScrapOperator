import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { calcFerro, ELEMENTS, idx, planCharge, recoveryFor, targetChem, type ElVec, type Element, type RecoveryTable } from '../calc';
import { ProcessSelect, useProcesses } from '../db/processes';
import type { Process } from '../db/db';
import { db, type Chem } from '../db/db';
import { alive, remove, save } from '../db/repo';
import { chemVec, computeStages, computeTotals, newStage, STAGE_LABEL, uid, type Addition, type Heat, type Stage, type StageCalc, type StageKind } from '../heat/model';
import { Card, ChemNums, Modal, Num, NumField, TextField } from '../components/ui';
import { MaterialPicker } from '../components/MaterialPicker';
import { fmt, kg } from '../format';
import { heatWorkbook } from '../io/heatExcel';
import { Report } from '../components/Report';
import { PhotosCard } from '../components/Photos';
import { OcrModal } from '../ocr/OcrModal';
import { download, safeName, XLSX_TYPE } from '../io/download';
import { useStock } from '../stock/useStock';
import { fifo, type BatchStock } from '../stock/stock';

type Tab = 'passport' | 'totals' | string; // string = id этапа

export default function HeatPage({ id, onBack }: { id: string; onBack: () => void }) {
  const stored = useLiveQuery(() => db.heats.get(id), [id]);
  const [h, setH] = useState<Heat | null>(null);
  const [tab, setTab] = useState<Tab>('passport');
  const [report, setReport] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const procs = useProcesses();
  const rec = procs.table;

  useEffect(() => {
    if (stored && !h) setH(stored);
  }, [stored, h]);

  const update = (fn: (x: Heat) => Heat) =>
    setH((prev) => {
      if (!prev) return prev;
      const next = fn(structuredClone(prev));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => save(db.heats, next), 250);
      return next;
    });

  const calc = useMemo(() => (h ? computeStages(h, rec) : []), [h, rec]);
  if (stored === undefined || !h) return <div className="empty">Загрузка…</div>;
  if (stored === null || stored.deleted) return <div className="empty">Плавка не найдена. <button className="btn ghost" onClick={onBack}>К списку</button></div>;

  const min = chemVec(h.min), max = chemVec(h.max);
  const target = targetChem(min, max);
  const firstOpen = h.stages.findIndex((s) => !(s.sample && s.sample.mass > 0));
  const stageIdx = h.stages.findIndex((s) => s.id === tab);

  return (
    <div className="heat-page">
      <div className="heat-bar">
        <button className="btn ghost small" onClick={onBack}>← Плавки</button>
        <div className="heat-title">
          <b>Плавка № {h.number}</b> <span className="muted">{h.grade}</span>
        </div>
        <button
          className="btn small push-right"
          onClick={async () => {
            const wb = await heatWorkbook(h, rec, procs.label);
            download(await wb.xlsx.writeBuffer(), safeName(`Плавка_${h.number}_${h.date}.xlsx`), XLSX_TYPE);
          }}
        >
          Excel
        </button>
        <button className="btn ghost small" onClick={() => setReport(true)}>Отчёт / PDF</button>
      </div>
      <div className="stepper">
        <button className={`step ${tab === 'passport' ? 'active' : ''}`} onClick={() => setTab('passport')}>
          <span className="dot">П</span>Паспорт
        </button>
        {h.stages.map((s, i) => (
          <button key={s.id} className={`step ${tab === s.id ? 'active' : ''} ${i < firstOpen || firstOpen === -1 ? 'done' : i === firstOpen ? 'current' : ''}`} onClick={() => setTab(s.id)}>
            <span className="dot">{i < firstOpen || firstOpen === -1 ? '✓' : i + 1}</span>
            {s.name}
          </button>
        ))}
        <button className={`step ${tab === 'totals' ? 'active' : ''}`} onClick={() => setTab('totals')}>
          <span className="dot">Σ</span>Итоги
        </button>
      </div>

      {tab === 'passport' && <Passport h={h} calc={calc} onGo={setTab} procs={procs.list} update={update} onDelete={async () => { await remove(db.heats, h.id); onBack(); }} />}
      {stageIdx >= 0 && (
        <StageView
          key={h.stages[stageIdx].id}
          h={h}
          i={stageIdx}
          calc={calc}
          target={target}
          min={min}
          max={max}
          rec={rec}
          procs={procs.list}
          procLabel={procs.label}
          update={update}
          onRemoved={() => setTab(h.stages[Math.max(0, stageIdx - 1)].id)}
        />
      )}
      {tab === 'totals' && <Totals h={h} calc={calc} />}
      {report && <Report h={h} rec={rec} procLabel={procs.label} onClose={() => setReport(false)} />}
    </div>
  );
}

/* ---------------- Паспорт ---------------- */

function Passport({ h, calc, onGo, procs, update, onDelete }: { h: Heat; calc: StageCalc[]; onGo: (tab: string) => void; procs: Process[]; update: (fn: (x: Heat) => Heat) => void; onDelete: () => void }) {
  const plan = planCharge(h.plan);
  const insertStage = (kind: StageKind) =>
    update((x) => {
      const pour = x.stages.findIndex((s) => s.kind === 'pour');
      x.stages.splice(pour === -1 ? x.stages.length : pour, 0, newStage(kind, x.method));
      return x;
    });
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <div className="page-grid">
      <Card title="Шихта и ферросплавы на плавку" className="span-2 charge-card">
        <p className="hint">Шихта (скрап) и ферросплавы задаются на каждом этапе плавки: завалка — на «Расплавлении», доводка — на «Рафинировке» и следующих этапах. Нажмите этап, чтобы добавить материалы.</p>
        <div className="charge-stages">
          {h.stages.map((s, i) => {
            const scrap = s.additions.filter((a) => a.kind === 'scrap');
            const ferro = s.additions.filter((a) => a.kind === 'ferro');
            const t = (l: typeof scrap) => l.reduce((m, a) => m + a.mass, 0);
            return (
              <button key={s.id} className="charge-stage" onClick={() => onGo(s.id)}>
                <span className="charge-name"><span className="dot">{i + 1}</span>{s.name}</span>
                <span className="charge-line">Шихта: {scrap.length ? `${scrap.length} поз., ${fmt(t(scrap), 3)} т` : '—'}</span>
                <span className="charge-line">Ферросплавы: {ferro.length ? `${ferro.length} поз., ${fmt(t(ferro), 3)} т` : '—'}</span>
                {calc[i] && calc[i].forecast.mass > 0 && <span className="charge-line muted">Металл по прогнозу: {fmt(calc[i].forecast.mass, 3)} т</span>}
                <span className="charge-go">{s.additions.length ? 'Открыть →' : '+ Добавить материалы →'}</span>
              </button>
            );
          })}
        </div>
      </Card>
      <Card title="Паспорт плавки">
        <div className="row-fields">
          <TextField label="Номер плавки *" value={h.number} onChange={(v) => update((x) => ({ ...x, number: v }))} />
          <TextField label="Плавильная карта № *" value={h.meltCard ?? ''} onChange={(v) => update((x) => ({ ...x, meltCard: v }))} />
          <TextField label="Дата *" type="date" value={h.date} onChange={(v) => update((x) => ({ ...x, date: v }))} />
          <TextField label="Начало плавки *" type="time" value={h.startTime ?? ''} onChange={(v) => update((x) => ({ ...x, startTime: v }))} />
          <TextField label="Конец плавки *" type="time" value={h.endTime ?? ''} onChange={(v) => update((x) => ({ ...x, endTime: v }))} />
          <TextField label="Печь / агрегат" value={h.furnace ?? ''} onChange={(v) => update((x) => ({ ...x, furnace: v }))} />
          <TextField label="Марка стали" value={h.grade} onChange={(v) => update((x) => ({ ...x, grade: v }))} />
          <label className="field">
            <span className="field-label">Процесс (по умолчанию для этапов)</span>
            <ProcessSelect
              list={procs}
              value={h.method}
              onChange={(m) => update((x) => ({ ...x, method: m, stages: x.stages.map((s) => (s.additions.length ? s : { ...s, method: m })) }))}
            />
          </label>
        </div>
        {missing(h).length > 0 && <p className="warn">Не заполнено: {missing(h).join(', ')}.</p>}
        {h.startTime && h.endTime && <p className="hint">Длительность плавки: {duration(h.startTime, h.endTime)}</p>}
        {h.author && <p className="hint">Последнее изменение: {h.author}</p>}
      </Card>

      <Card title="Этапы плавки">
        <ol className="stage-list">
          {h.stages.map((s, i) => (
            <li key={s.id}>
              <span>{s.name}</span>
              <span className="stage-ops">
                {s.kind !== 'melt' && s.kind !== 'pour' && (
                  <>
                    <button className="icon-btn" disabled={i <= 1} title="Выше" onClick={() => update((x) => { [x.stages[i - 1], x.stages[i]] = [x.stages[i], x.stages[i - 1]]; return x; })}>↑</button>
                    <button className="icon-btn" disabled={h.stages[i + 1]?.kind === 'pour'} title="Ниже" onClick={() => update((x) => { [x.stages[i + 1], x.stages[i]] = [x.stages[i], x.stages[i + 1]]; return x; })}>↓</button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ol>
        <div className="sub-label">Добавить этап перед разливкой</div>
        <div className="chips">
          {(['refine', 'converter', 'vacuum', 'custom'] as StageKind[]).map((k) => (
            <button key={k} className="chip" onClick={() => insertStage(k)}>+ {STAGE_LABEL[k]}</button>
          ))}
        </div>
      </Card>

      <Card title="Марка: химсостав по ТУ, %" className="span-2">
        <div className="two-rows">
          <div>
            <div className="sub-label">Нижняя граница</div>
            <ChemNums value={h.min} onChange={(v) => update((x) => ({ ...x, min: v }))} />
          </div>
          <div>
            <div className="sub-label">Верхняя граница</div>
            <ChemNums value={h.max} onChange={(v) => update((x) => ({ ...x, max: v }))} />
          </div>
        </div>
        <p className="hint">Расчётное содержание «ниже среднего»: (7·min + 3·max)/10.</p>
      </Card>

      <Card title="План: масса шихты" className="span-2">
        <div className="row-fields">
          <NumField label="Годное" suffix="т" value={h.plan.good} onChange={(v) => update((x) => { x.plan.good = v; return x; })} />
          {h.plan.molds.map((m, j) => (
            <div key={j} className="mold">
              <NumField label={`Изложница ${j + 1}, развес`} suffix="т" value={m.weight} onChange={(v) => update((x) => { x.plan.molds[j].weight = v; return x; })} />
              <NumField label="шт" value={m.count} onChange={(v) => update((x) => { x.plan.molds[j].count = v; return x; })} />
            </div>
          ))}
        </div>
        <div className="sub-label">Отходы и угар, кг на тонну годного</div>
        <div className="row-fields">
          <NumField label="Недоливок" value={h.plan.perTonGood.shortPour} onChange={(v) => update((x) => { x.plan.perTonGood.shortPour = v; return x; })} />
          <NumField label="Литники" value={h.plan.perTonGood.gates} onChange={(v) => update((x) => { x.plan.perTonGood.gates = v; return x; })} />
          <NumField label="Скрап разливки" value={h.plan.perTonGood.pourScrap} onChange={(v) => update((x) => { x.plan.perTonGood.pourScrap = v; return x; })} />
          <NumField label="Скрап из шлака" value={h.plan.perTonGood.slagScrap} onChange={(v) => update((x) => { x.plan.perTonGood.slagScrap = v; return x; })} />
          <NumField label="Угар" value={h.plan.perTonGood.burn} onChange={(v) => update((x) => { x.plan.perTonGood.burn = v; return x; })} />
        </div>
        {h.plan.good > 0 && (
          <div className="kpis">
            <Kpi label="Шихта и ферросплавы" value={`${fmt(plan.charge, 3)} т`} accent />
            <Kpi label="Жидкий металл" value={`${fmt(plan.liquid, 3)} т`} />
            <Kpi label="Развес изложниц" value={`${fmt(plan.moldsTotal, 3)} т`} />
            <Kpi label="Недоливок / литники" value={`${fmt(plan.shortPour, 3)} / ${fmt(plan.gates, 3)} т`} />
            <Kpi label="Угар" value={`${fmt(plan.burn, 3)} т`} />
          </div>
        )}
        {plan.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
      </Card>

      <PhotosCard heat={h} />

      <Card className="span-2">
        {!confirmDel ? (
          <button className="btn danger" onClick={() => setConfirmDel(true)}>Удалить плавку</button>
        ) : (
          <div className="row-inline">
            <span>Удалить плавку № {h.number}?</span>
            <button className="btn danger" onClick={onDelete}>Да, удалить</button>
            <button className="btn ghost" onClick={() => setConfirmDel(false)}>Отмена</button>
          </div>
        )}
      </Card>
    </div>
  );
}

export function missing(h: Heat) {
  const m: string[] = [];
  if (!h.number) m.push('номер плавки');
  if (!h.meltCard) m.push('плавильная карта');
  if (!h.date) m.push('дата');
  if (!h.startTime) m.push('начало');
  if (!h.endTime) m.push('конец');
  return m;
}

export function duration(a: string, b: string) {
  const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number);
  let d = h2 * 60 + m2 - (h1 * 60 + m1);
  if (d < 0) d += 24 * 60; // плавка через полночь
  return `${Math.floor(d / 60)} ч ${d % 60} мин`;
}

function Kpi({ label, value, accent, sub }: { label: string; value: string; accent?: boolean; sub?: string }) {
  return (
    <div className={`kpi ${accent ? 'accent' : ''}`}>
      <small>{label}</small>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

/* ---------------- Этап ---------------- */

const SAMPLE_LABEL: Record<StageKind, string> = {
  melt: 'Взвешенный полупродукт (проба после расплавления)',
  refine: 'Проба после рафинировки',
  converter: 'Проба после конвертера',
  vacuum: 'Проба после вакуумирования',
  custom: 'Проба',
  pour: 'Ковшевая проба',
};

function StageView({ h, i, calc, target, min, max, rec, procs, procLabel, update, onRemoved }: {
  h: Heat; i: number; calc: StageCalc[]; target: ElVec; min: ElVec; max: ElVec; rec: RecoveryTable; procs: Process[]; procLabel: (id: string) => string;
  update: (fn: (x: Heat) => Heat) => void; onRemoved: () => void;
}) {
  const st = h.stages[i];
  const c = calc[i];
  const [picker, setPicker] = useState<'scrap' | 'ferro' | null>(null);
  const [stockPick, setStockPick] = useState(false);
  const [ocr, setOcr] = useState<'chem' | 'additions' | null>(null);
  const [edit, setEdit] = useState<Addition | null>(null);
  const stock = useStock();
  const setStage = (fn: (s: Stage) => Stage) => update((x) => { x.stages[i] = fn(x.stages[i]); return x; });
  const status = (k: number, v: number) => (!v ? '' : max[k] > 0 && v > max[k] ? 'over' : min[k] > 0 && v < min[k] ? 'under' : 'ok');
  const startPct = c.start.el.map((m) => (c.start.mass > 0 ? (100 * m) / c.start.mass : 0));

  const addPicked = (p: { name: string; kind: 'scrap' | 'ferro'; chem: Chem; source: 'scrap' | 'ferro'; refId: string }) => {
    setPicker(null);
    setEdit({ id: uid(), name: p.name, kind: p.kind, chem: p.chem, source: p.source, refId: p.refId, mass: 0, contamination: 0 });
  };
  const saveAdd = (a: Addition) => {
    setStage((s) => {
      const j = s.additions.findIndex((x) => x.id === a.id);
      if (j === -1) s.additions.push(a);
      else s.additions[j] = a;
      return s;
    });
    setEdit(null);
  };

  return (
    <div className="page-grid">
      <Card
        title={st.kind === 'custom' ? <input className="title-input" value={st.name} onChange={(e) => setStage((s) => ({ ...s, name: e.target.value }))} /> : st.name}
        className="span-2"
        actions={
          <>
            <ProcessSelect list={procs} value={st.method} onChange={(m) => setStage((s) => ({ ...s, method: m }))} />
            {st.kind !== 'melt' && st.kind !== 'pour' && (
              <button className="btn danger small" onClick={() => { update((x) => { x.stages.splice(i, 1); return x; }); onRemoved(); }}>Удалить этап</button>
            )}
          </>
        }
      >
        {i > 0 && (
          <p className="hint">
            Начало этапа: {fmt(c.start.mass, 3)} т металла — {c.startFrom === 'sample' ? 'по пробе предыдущего этапа' : 'по прогнозу предыдущего этапа (пробы нет)'}.
          </p>
        )}
        <div className="card-head sub">
          <h3>{st.kind === 'melt' ? 'Шихта (завалка) и ферросплавы' : 'Шихта и ферросплавы этапа'}</h3>
          <div className="card-actions">
            <button className="btn small" onClick={() => setPicker('scrap')}>+ Шихта (скрап)</button>
            <button className="btn small" onClick={() => setPicker('ferro')}>+ Ферросплав</button>
            <button className="btn small" onClick={() => setStockPick(true)}>+ Со склада</button>
            <button className="btn small" onClick={() => setOcr('additions')}>+ С фото</button>
            <button className="btn ghost small" onClick={() => setEdit({ id: uid(), name: '', kind: 'scrap', chem: {}, mass: 0, contamination: 0, source: 'manual' })}>+ Вручную</button>
          </div>
        </div>
        {st.additions.length === 0 ? (
          <p className="hint">Добавок нет. Выберите материал из справочника, масса и засор вводятся после выбора.</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th className="sticky">Материал</th>
                  <th>Вид</th><th>Масса, т</th><th>Засор, %</th><th>Нетто, т</th>
                  {ELEMENTS.map((e) => <th key={e}>{e}%</th>)}
                </tr>
              </thead>
              <tbody>
                {st.additions.map((a, j) => (
                  <tr key={a.id} className="clickable" onClick={() => setEdit(a)}>
                    <th className="sticky">{a.name}{a.batch ? <small className="muted"> · {a.batch}</small> : null}</th>
                    <td>{a.kind === 'ferro' ? 'ферро' : 'шихта'}</td>
                    <td>{fmt(a.mass, 3)}</td>
                    <td>{fmt(a.contamination, 2)}</td>
                    <td>{fmt(c.rows[j]?.net ?? 0, 3)}</td>
                    {ELEMENTS.map((e) => <td key={e}>{fmt(a.chem[e] ?? 0, 3)}</td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="strong">
                  <th className="sticky">Итого</th>
                  <td></td>
                  <td>{fmt(st.additions.reduce((s, a) => s + a.mass, 0), 3)}</td>
                  <td></td>
                  <td>{fmt(c.addedNet, 3)}</td>
                  {c.addedEl.map((m, k) => <td key={k}>{c.addedNet > 0 ? fmt((100 * m) / c.addedNet, 3) : ''}</td>)}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {i > 0 && <FerroCard c={c} target={target} K={recoveryFor(rec, st.method, 'ferro')} procName={procLabel(st.method)} onAdd={(adds) => setStage((s) => ({ ...s, additions: [...s.additions, ...adds] }))} />}

      <Card title={SAMPLE_LABEL[st.kind]} className={i > 0 ? '' : 'span-2'} actions={<button className="btn small" onClick={() => setOcr('chem')}>Химсостав с фото</button>}>
        <div className="row-fields">
          <NumField label="Масса металла" suffix="т" value={st.sample?.mass ?? 0} onChange={(v) => setStage((s) => ({ ...s, sample: { chem: s.sample?.chem ?? {}, ...s.sample, mass: v } }))} />
          <TextField label="Время пробы" type="time" value={st.sample?.time ?? ''} onChange={(v) => setStage((s) => ({ ...s, sample: { mass: s.sample?.mass ?? 0, chem: s.sample?.chem ?? {}, time: v } }))} />
        </div>
        <div className="sub-label">Химсостав, %</div>
        <ChemNums value={st.sample?.chem ?? {}} onChange={(v) => setStage((s) => ({ ...s, sample: { mass: s.sample?.mass ?? 0, ...s.sample, chem: v } }))} />
        {!c.fact && <p className="hint">Пока проба не введена (масса = 0), следующий этап считается от прогноза.</p>}
      </Card>

      <Card title="Химсостав: прогноз и факт" className="span-2">
        <div className="kpis">
          <Kpi label="Прогноз массы металла" value={`${fmt(c.forecast.mass, 3)} т`} accent />
          {c.fact && <Kpi label="Факт" value={`${fmt(c.fact.mass, 3)} т`} />}
          {c.burnPct !== undefined && <Kpi label="Угар на этапе" value={`${fmt(c.burnPct, 2)} %`} />}
          {c.massDelta !== undefined && <Kpi label={c.massDelta > 0 ? 'Сверхугар' : 'Экономия по угару'} value={kg(Math.abs(c.massDelta))} />}
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr><th className="sticky">%</th>{ELEMENTS.map((e) => <th key={e}>{e}</th>)}</tr>
            </thead>
            <tbody>
              <tr><th className="sticky">min</th>{min.map((v, k) => <td key={k}>{fmt(v, 3)}</td>)}</tr>
              <tr><th className="sticky">max</th>{max.map((v, k) => <td key={k}>{fmt(v, 3)}</td>)}</tr>
              <tr><th className="sticky">Цель</th>{target.map((v, k) => <td key={k}>{fmt(v, 3)}</td>)}</tr>
              {i > 0 && <tr><th className="sticky">Начало</th>{startPct.map((v, k) => <td key={k} className={status(k, v)}>{fmt(v, 3)}</td>)}</tr>}
              <tr className="strong"><th className="sticky">Прогноз</th>{c.forecastPct.map((v, k) => <td key={k} className={status(k, v)}>{fmt(v, 3)}</td>)}</tr>
              {c.fact && <tr className="strong"><th className="sticky">Факт</th>{c.fact.pct.map((v, k) => <td key={k} className={status(k, v)}>{fmt(v, 3)}</td>)}</tr>}
              {c.elDelta && (
                <tr>
                  <th className="sticky">Прогноз − факт, кг</th>
                  {c.elDelta.map((d, k) => <td key={k} className={Math.abs(d) < 5e-4 ? '' : d > 0 ? 'loss' : 'gain'}>{Math.abs(d) < 5e-4 ? '' : Math.round(d * 1000)}</td>)}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="hint"><span className="legend over" /> выше max <span className="legend under" /> ниже min — требует корректировки.</p>
        {c.elDelta && <p className="hint">Положительное значение: элемента получено меньше прогноза (разбаланс, потери). Отрицательное: экономия.</p>}
      </Card>

      {st.kind === 'pour' && <ResultsCard h={h} update={update} />}

      {ocr === 'chem' && (
        <OcrModal
          open
          mode="chem"
          title={`${SAMPLE_LABEL[st.kind]}: химсостав с фото`}
          heatId={h.id}
          stageId={st.id}
          caption={`Химанализ · ${st.name}`}
          min={h.min}
          max={h.max}
          onClose={() => setOcr(null)}
          onChem={(chem) => setStage((s) => ({ ...s, sample: { mass: s.sample?.mass ?? 0, ...s.sample, chem } }))}
        />
      )}
      {ocr === 'additions' && (
        <OcrModal
          open
          mode="additions"
          title={`${st.name}: добавки с фото`}
          heatId={h.id}
          stageId={st.id}
          caption={`Добавки · ${st.name}`}
          onClose={() => setOcr(null)}
          onAdditions={(adds) => setStage((s) => ({ ...s, additions: [...s.additions, ...adds] }))}
        />
      )}
      <MaterialPicker open={!!picker} mode={picker ?? 'scrap'} onClose={() => setPicker(null)} onPick={addPicked} />
      <StockPicker open={stockPick} stock={stock} onClose={() => setStockPick(false)} onPick={(b) => {
        setStockPick(false);
        setEdit({ id: uid(), name: b.batch.name, batch: b.batch.batch, kind: b.batch.kind, chem: { ...b.batch.chem }, mass: 0, contamination: b.batch.contamination ?? 0, source: 'stock', refId: b.batch.refId, batchId: b.batch.id });
      }} />
      <AdditionModal a={edit} stock={stock} onClose={() => setEdit(null)} onSave={saveAdd} onDelete={(a) => { setStage((s) => ({ ...s, additions: s.additions.filter((x) => x.id !== a.id) })); setEdit(null); }} />
    </div>
  );
}

function StockPicker({ open, stock, onClose, onPick }: { open: boolean; stock: Map<string, BatchStock> | undefined; onClose: () => void; onPick: (b: BatchStock) => void }) {
  const [q, setQ] = useState('');
  if (!open) return null;
  const f = q.trim().toLowerCase();
  const list = [...(stock?.values() ?? [])]
    .filter((s) => s.remaining > 1e-6 && (!f || `${s.batch.name} ${s.batch.batch} ${s.batch.supplier ?? ''}`.toLowerCase().includes(f)))
    .sort((a, b) => a.batch.name.localeCompare(b.batch.name) || a.batch.date.localeCompare(b.batch.date));
  return (
    <Modal open onClose={onClose} title="Со склада: партия">
      <input className="search wide" autoFocus placeholder="Поиск: материал, партия, поставщик" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.length === 0 ? (
        <p className="hint">На складе нет партий с остатком. Оформите приход на вкладке «Склад».</p>
      ) : (
        <div className="pick-list">
          {list.map((s) => (
            <button key={s.batch.id} className="pick-item stock-item" onClick={() => onPick(s)}>
              <b>{s.batch.name}</b> <small className="muted">{s.batch.kind === 'ferro' ? 'ферро' : 'скрап'} · партия {s.batch.batch || '—'} · {s.batch.date}</small>
              <span className="pick-mass">{fmt(s.remaining, 3)} т</span>
            </button>
          ))}
        </div>
      )}
      <p className="hint">Химсостав и засор подставляются по входному контролю партии, их можно поправить.</p>
    </Modal>
  );
}

function AdditionModal({ a, stock, onClose, onSave, onDelete }: { a: Addition | null; stock: Map<string, BatchStock> | undefined; onClose: () => void; onSave: (a: Addition) => void; onDelete: (a: Addition) => void }) {
  const [d, setD] = useState<Addition | null>(a);
  useEffect(() => setD(a), [a]);
  if (!d) return null;
  const exists = !!a && a.mass > 0;
  const bs = d.batchId ? stock?.get(d.batchId) : undefined;
  // остаток без учёта этой добавки (если она уже сохранена в плавке)
  const avail = bs ? bs.remaining + (a?.batchId === d.batchId ? a?.mass ?? 0 : 0) : undefined;
  return (
    <Modal open onClose={onClose} title={d.name ? `Добавка: ${d.name}` : 'Добавка'}>
      <div className="form">
        <div className="row-fields">
          <TextField label="Материал" value={d.name} onChange={(v) => setD({ ...d, name: v })} />
          <TextField label="Партия" value={d.batch ?? ''} onChange={(v) => setD({ ...d, batch: v })} />
          <label className="field">
            <span className="field-label">Вид (для усвоения)</span>
            <select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as 'scrap' | 'ferro' })}>
              <option value="scrap">шихта</option>
              <option value="ferro">ферросплав</option>
            </select>
          </label>
        </div>
        <div className="row-fields">
          <label className="field">
            <span className="field-label">Масса</span>
            <span className="field-box"><Num autoFocus value={d.mass} onChange={(v) => setD({ ...d, mass: v })} /><span className="field-suffix">т</span></span>
          </label>
          <NumField label="Засор" suffix="%" value={d.contamination} onChange={(v) => setD({ ...d, contamination: v })} />
        </div>
        {d.batchId && (bs ? (
          <p className={d.mass > (avail ?? 0) + 1e-9 ? 'warn' : 'hint'}>
            Склад: партия {bs.batch.batch || '—'}, доступно {fmt(avail ?? 0, 3)} т{d.mass > (avail ?? 0) + 1e-9 ? ` — масса больше остатка на ${fmt(d.mass - (avail ?? 0), 3)} т` : ''}.
          </p>
        ) : <p className="hint">Партия склада удалена — добавка останется без привязки к остатку.</p>)}
        <div className="sub-label">Химсостав, %</div>
        <ChemNums value={d.chem} onChange={(chem) => setD({ ...d, chem })} />
        <div className="modal-actions">
          {exists && <button className="btn danger" onClick={() => onDelete(d)}>Удалить</button>}
          <button className="btn" disabled={!(d.mass > 0) || !d.name} onClick={() => onSave(d)}>Сохранить</button>
        </div>
      </div>
    </Modal>
  );
}

function FerroCard({ c, target, K, procName, onAdd }: { c: StageCalc; target: ElVec; K: ElVec; procName: string; onAdd: (a: Addition[]) => void }) {
  const catalog = alive(useLiveQuery(() => db.ferro.toArray(), []) ?? []);
  const stock = useStock();
  const [sel, setSel] = useState<string[]>([]);
  // выбранная партия склада по каждому сплаву ('' = химия из справочника)
  const [lot, setLot] = useState<Record<string, string>>({});
  const lots = (id: string) => (stock ? fifo(stock, id) : []);
  const lotOf = (id: string) => {
    const v = lot[id];
    if (v === '') return undefined;
    return lots(id).find((b) => b.batch.id === v) ?? lots(id)[0];
  };
  const ferro = catalog.map((f) => {
    const b = sel.includes(f.id) ? lotOf(f.id) : undefined;
    return b ? { ...f, chem: { ...f.chem, ...b.batch.chem }, batchId: b.batch.id, batchNo: b.batch.batch, avail: b.remaining } : { ...f, batchId: undefined, batchNo: undefined, avail: undefined };
  });
  const chosen = sel.map((id) => ferro.find((f) => f.id === id)).filter(Boolean) as typeof ferro;
  const usable = chosen.filter((a) => target[idx(a.lead)] > 0);
  const base = c.forecast; // начало этапа + уже внесённые добавки
  const pct = base.el.map((m) => (base.mass > 0 ? (100 * m) / base.mass : 0));
  const r = usable.length && base.mass > 0
    ? calcFerro({ meltMass: base.mass, meltPct: pct, target, K, alloys: usable.map((a) => ({ lead: idx(a.lead), chem: ELEMENTS.map((e) => a.chem[e] ?? 0), name: a.grade })) })
    : null;
  const toggle = (id: string) => {
    const f = ferro.find((x) => x.id === id)!;
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.filter((x) => ferro.find((y) => y.id === x)?.lead !== f.lead), id]));
  };
  const hasGrade = target.some((t) => t > 0);
  return (
    <Card title="Расчёт ферросплавов">
      {!hasGrade ? (
        <p className="hint">Задайте химсостав марки в паспорте плавки.</p>
      ) : (
        <>
          <p className="hint">От {fmt(base.mass, 3)} т металла ({c.startFrom === 'sample' ? 'проба' : 'прогноз'} + добавки этапа). Один сплав на ведущий элемент.</p>
          <div className="chips">
            {ferro.map((f) => (
              <button key={f.id} className={`chip ${sel.includes(f.id) ? 'on' : ''}`} onClick={() => toggle(f.id)} title={f.name}>
                <b>{f.grade}</b><small>{f.lead} {f.chem[f.lead]}%</small>
              </button>
            ))}
          </div>
          {chosen.length > usable.length && <p className="warn">Для ведущего элемента не задано содержание в марке: {chosen.filter((a) => !usable.includes(a)).map((a) => a.grade).join(', ')}.</p>}
          {r && (
            <>
              <div className="result-list">
                {usable.map((a, j) => (
                  <div key={a.id} className="result-item">
                    <span className="result-grade">{a.grade}</span>
                    <span className="result-mass">{kg(r.masses[j])}</span>
                    <small>{a.lead}: {fmt(pct[idx(a.lead)], 3)} → {fmt(target[idx(a.lead)], 3)}% (в сплаве {fmt(a.chem[a.lead] ?? 0, 2)}%)</small>
                    {lots(a.id).length > 0 && (
                      <select className="lot-select" value={a.batchId ?? ''} onChange={(e) => setLot((l) => ({ ...l, [a.id]: e.target.value }))}>
                        <option value="">химия справочника</option>
                        {lots(a.id).map((b) => <option key={b.batch.id} value={b.batch.id}>партия {b.batch.batch || '—'} · {b.batch.date} · ост. {fmt(b.remaining, 3)} т</option>)}
                      </select>
                    )}
                    {a.avail !== undefined && r.masses[j] > a.avail + 1e-9 && <small className="warn-text">больше остатка партии ({fmt(a.avail, 3)} т)</small>}
                  </div>
                ))}
              </div>
              {r.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
              <button
                className="btn"
                style={{ marginTop: 12 }}
                disabled={!r.masses.some((m) => m > 0)}
                onClick={() => {
                  onAdd(
                    usable
                      .map((a, j) => ({ a, m: Math.round(r.masses[j] * 1000) / 1000 }))
                      .filter((x) => x.m > 0)
                      .map(({ a, m }) => ({ id: uid(), name: a.grade, kind: 'ferro' as const, mass: m, contamination: 0, chem: a.chem, source: a.batchId ? 'stock' as const : 'ferro' as const, refId: a.id, batchId: a.batchId, batch: a.batchNo })),
                  );
                  setSel([]);
                  setLot({});
                }}
              >
                Внести в добавки этапа
              </button>
            </>
          )}
        </>
      )}
      <p className="hint">Усвоение: «{procName}», из ферросплавов — {ELEMENTS.map((e, k) => `${e} ${K[k]}`).join(' · ')}</p>
    </Card>
  );
}

/* ---------------- Разливка: результаты ---------------- */

function ResultsCard({ h, update }: { h: Heat; update: (fn: (x: Heat) => Heat) => void }) {
  const r = h.results;
  const set = (fn: (x: Heat['results']) => void) => update((x) => { fn(x.results); return x; });
  const molds = h.plan.molds.filter((m) => m.weight > 0);
  return (
    <Card title="Получено с плавки" className="span-2">
      <div className="sub-label">Годные слитки</div>
      <div className="ingots">
        {r.ingots.map((g, j) => (
          <div key={g.id} className="ingot-row">
            <input className="plain" value={g.name} placeholder="Изложница / слиток" onChange={(e) => set((x) => { x.ingots[j].name = e.target.value; })} />
            <label>шт <Num className="plain num" value={g.count} onChange={(v) => set((x) => { x.ingots[j].count = v; })} /></label>
            <label>т <Num className="plain num" value={g.weight} onChange={(v) => set((x) => { x.ingots[j].weight = v; })} /></label>
            <button className="icon-btn" onClick={() => set((x) => { x.ingots.splice(j, 1); })} aria-label="Удалить">✕</button>
          </div>
        ))}
      </div>
      <div className="chips" style={{ marginTop: 8 }}>
        {molds.map((m, j) => (
          <button key={j} className="chip" onClick={() => set((x) => { x.ingots.push({ id: uid(), name: `Изложница ${m.weight} т`, count: m.count || 1, weight: (m.count || 1) * m.weight }); })}>
            + {m.weight} т{m.count ? ` × ${m.count}` : ''}
          </button>
        ))}
        <button className="chip" onClick={() => set((x) => { x.ingots.push({ id: uid(), name: '', count: 1, weight: 0 }); })}>+ Слиток</button>
      </div>
      <div className="sub-label">Отходы разливки, т</div>
      <div className="row-fields">
        <NumField label="Недоливы" suffix="т" value={r.shortPour} onChange={(v) => set((x) => { x.shortPour = v; })} />
        <NumField label="Литники" suffix="т" value={r.gates} onChange={(v) => set((x) => { x.gates = v; })} />
        <NumField label="Скрап разливки" suffix="т" value={r.pourScrap} onChange={(v) => set((x) => { x.pourScrap = v; })} />
        <NumField label="Скрап из шлака" suffix="т" value={r.slagScrap} onChange={(v) => set((x) => { x.slagScrap = v; })} />
      </div>
      <p className="hint">Угар и потери элементов по ковшевой пробе — на вкладке «Итоги».</p>
    </Card>
  );
}

/* ---------------- Итоги ---------------- */

function Totals({ h, calc }: { h: Heat; calc: StageCalc[] }) {
  const t = computeTotals(h, calc);
  const plan = planCharge(h.plan);
  const used = ELEMENTS.map((e, i) => ({ e, i })).filter(({ i }) => t.chargedEl[i] > 0 || (t.elOut?.[i] ?? 0) > 0);
  return (
    <div className="page-grid">
      <Card title="Баланс металла" className="span-2">
        <div className="kpis">
          <Kpi label="Загружено (брутто / нетто)" value={`${fmt(t.chargedGross, 3)} / ${fmt(t.chargedNet, 3)} т`} sub={h.plan.good ? `план шихты ${fmt(plan.charge, 3)} т` : undefined} />
          <Kpi label="Металл с плавки" value={`${fmt(t.metalOut, 3)} т`} sub="годное + недоливы + литники + скрап" />
          <Kpi label="Годное" value={`${fmt(t.good, 3)} т`} sub={`${t.ingotCount} слитков · выход ${fmt(t.yieldPct, 1)} %`} accent />
          <Kpi label="Угар" value={t.metalOut ? `${fmt(t.burn, 3)} т` : '—'} sub={t.metalOut ? `${fmt(t.burnPct, 2)} % от завалки нетто${h.plan.good ? ` · план ${fmt(plan.burn, 3)} т` : ''}` : 'введите результаты разливки'} accent />
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th className="sticky">Статья</th><th>План, т</th><th>Факт, т</th></tr></thead>
            <tbody>
              <tr><th className="sticky">Годное</th><td>{fmt(plan.charge ? h.plan.good : 0, 3)}</td><td>{fmt(t.good, 3)}</td></tr>
              <tr><th className="sticky">Недоливы</th><td>{fmt(plan.shortPour, 3)}</td><td>{fmt(h.results.shortPour, 3)}</td></tr>
              <tr><th className="sticky">Литники</th><td>{fmt(plan.gates, 3)}</td><td>{fmt(h.results.gates, 3)}</td></tr>
              <tr><th className="sticky">Скрап разливки</th><td>{fmt(plan.pourScrap, 3)}</td><td>{fmt(h.results.pourScrap, 3)}</td></tr>
              <tr><th className="sticky">Скрап из шлака</th><td>{fmt(plan.slagScrap, 3)}</td><td>{fmt(h.results.slagScrap, 3)}</td></tr>
              <tr><th className="sticky">Угар</th><td>{fmt(plan.burn, 3)}</td><td>{t.metalOut ? fmt(t.burn, 3) : ''}</td></tr>
              <tr className="strong"><th className="sticky">Шихта</th><td>{fmt(plan.charge, 3)}</td><td>{fmt(t.chargedNet, 3)}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Баланс элементов (по последней пробе)" className="span-2">
        {!t.elLoss ? (
          <p className="hint">Нужны результаты разливки и проба (ковшевая или последняя введённая).</p>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th className="sticky">Элемент</th><th>Внесено, кг</th><th>Проба, %</th><th>В металле, кг</th><th>Потери, кг</th><th>Потери, %</th><th>Усвоение факт</th></tr></thead>
              <tbody>
                {used.map(({ e, i }) => (
                  <tr key={e}>
                    <th className="sticky">{e as Element}</th>
                    <td>{Math.round(t.chargedEl[i] * 1000)}</td>
                    <td>{fmt(t.outPct![i], 3)}</td>
                    <td>{Math.round(t.elOut![i] * 1000)}</td>
                    <td className={t.elLoss![i] > 0 ? 'loss' : 'gain'}>{Math.round(t.elLoss![i] * 1000)}</td>
                    <td>{fmt(t.elLossPct![i], 1)}</td>
                    <td>{t.chargedEl[i] > 0 ? fmt(t.elOut![i] / t.chargedEl[i], 3) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint">Внесено = сумма элементов во всех добавках всех этапов (без засора). В металле = металл с плавки × химсостав последней пробы.</p>
      </Card>
    </div>
  );
}
