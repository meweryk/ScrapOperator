import { isNative } from '../native/platform';
import { createPortal } from 'react-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ELEMENTS, planCharge, targetChem, type ElVec, type RecoveryTable } from '../calc';
import { db } from '../db/db';
import { alive, currentUser } from '../db/repo';
import { chemVec, computeStages, computeTotals, type Heat } from '../heat/model';
import { fmt } from '../format';

const dur = (a?: string, b?: string) => {
  if (!a || !b) return '';
  const [h1, m1] = a.split(':').map(Number), [h2, m2] = b.split(':').map(Number);
  let d = h2 * 60 + m2 - (h1 * 60 + m1);
  if (d < 0) d += 1440;
  return `${Math.floor(d / 60)} ч ${d % 60} мин`;
};

/** Отчёт по плавке для печати / сохранения в PDF (через системный диалог печати, работает офлайн). */
export function Report({ h, rec, procLabel, onClose }: { h: Heat; rec: RecoveryTable; procLabel: (id: string) => string; onClose: () => void }) {
  const photos = alive(useLiveQuery(() => db.photos.where('heatId').equals(h.id).toArray(), [h.id]) ?? []);
  const calc = computeStages(h, rec);
  const t = computeTotals(h, calc);
  const plan = planCharge(h.plan);
  const min = chemVec(h.min), max = chemVec(h.max);
  const target = targetChem(min, max);
  // столбцы элементов, которые встречаются в плавке
  const used = ELEMENTS.map((e, i) => ({ e, i })).filter(({ i }) => min[i] || max[i] || t.chargedEl[i] > 1e-6 || calc.some((c) => c.fact?.pct[i]));
  const cells = (v: ElVec, d = 3, cls?: (i: number, x: number) => string) => used.map(({ i }) => <td key={i} className={cls?.(i, v[i])}>{fmt(v[i], d)}</td>);
  const st = (i: number, v: number) => (!v ? '' : max[i] > 0 && v > max[i] ? 'r-over' : min[i] > 0 && v < min[i] ? 'r-under' : '');

  return createPortal(
    <div className="report-overlay">
      <div className="report-toolbar">
        <button className="btn" onClick={printReport}>Печать / сохранить PDF</button>
        <button className="btn ghost" onClick={onClose}>Закрыть</button>
        <span className="hint">В окне печати выберите «Сохранить как PDF».</span>
      </div>
      <article className="report">
        <header className="r-head">
          <div>
            <h1>Отчёт по плавке № {h.number}</h1>
            <div className="r-sub">{h.grade || 'марка не задана'}{h.furnace ? ` · ${h.furnace}` : ''}</div>
          </div>
          <div className="r-brand"><img src="logo.png" alt="" width="22" height="22" /> ScrapOperator</div>
        </header>

        <table className="r-kv">
          <tbody>
            <tr><th>Плавильная карта</th><td>{h.meltCard || '—'}</td><th>Дата</th><td>{h.date}</td></tr>
            <tr><th>Начало / конец</th><td>{h.startTime || '—'} – {h.endTime || '—'}</td><th>Длительность</th><td>{dur(h.startTime, h.endTime) || '—'}</td></tr>
            <tr><th>Процесс</th><td>{procLabel(h.method)}</td><th>Внёс</th><td>{h.author || currentUser() || '—'}</td></tr>
          </tbody>
        </table>

        <h2>Химсостав, %</h2>
        <table className="r-table">
          <thead><tr><th></th>{used.map(({ e }) => <th key={e}>{e}</th>)}</tr></thead>
          <tbody>
            <tr><th>min по ТУ</th>{cells(min)}</tr>
            <tr><th>max по ТУ</th>{cells(max)}</tr>
            <tr><th>Расчётное</th>{cells(target)}</tr>
            {h.stages.map((s, j) => calc[j].fact && <tr key={s.id}><th>{s.name}{s.sample?.time ? `, ${s.sample.time}` : ''}</th>{cells(calc[j].fact!.pct, 3, st)}</tr>)}
          </tbody>
        </table>

        {h.stages.map((s, j) => {
          const c = calc[j];
          if (!s.additions.length && !c.fact) return null;
          return (
            <section key={s.id} className="r-stage">
              <h2>{j + 1}. {s.name} <small>— {procLabel(s.method)}</small></h2>
              {s.additions.length > 0 && (
                <table className="r-table">
                  <thead><tr><th>Материал</th><th>Партия</th><th>Вид</th><th>Масса, т</th><th>Засор, %</th><th>Нетто, т</th>{used.map(({ e }) => <th key={e}>{e}%</th>)}</tr></thead>
                  <tbody>
                    {s.additions.map((a, k) => (
                      <tr key={a.id}>
                        <th>{a.name}</th><td>{a.batch}</td><td>{a.kind === 'ferro' ? 'ферро' : 'шихта'}</td>
                        <td>{fmt(a.mass, 3)}</td><td>{fmt(a.contamination, 2)}</td><td>{fmt(c.rows[k].net, 3)}</td>
                        {cells(chemVec(a.chem))}
                      </tr>
                    ))}
                    <tr className="r-total"><th>Итого</th><td></td><td></td><td>{fmt(s.additions.reduce((x, a) => x + a.mass, 0), 3)}</td><td></td><td>{fmt(c.addedNet, 3)}</td>{used.map(({ i }) => <td key={i}></td>)}</tr>
                  </tbody>
                </table>
              )}
              <div className="r-line">
                Прогноз: <b>{fmt(c.forecast.mass, 3)} т</b>
                {c.fact && <> · факт: <b>{fmt(c.fact.mass, 3)} т</b> · угар на этапе: <b>{fmt(c.burnPct ?? 0, 2)} %</b> · {c.massDelta! > 0 ? 'сверхугар' : 'экономия'} {Math.round(Math.abs(c.massDelta!) * 1000)} кг</>}
              </div>
              {c.elDelta && (
                <table className="r-table compact">
                  <thead><tr><th></th>{used.map(({ e }) => <th key={e}>{e}</th>)}</tr></thead>
                  <tbody>
                    <tr><th>Прогноз, %</th>{cells(c.forecastPct)}</tr>
                    <tr><th>Факт, %</th>{cells(c.fact!.pct, 3, st)}</tr>
                    <tr><th>Прогноз − факт, кг</th>{used.map(({ i }) => <td key={i}>{Math.abs(c.elDelta![i]) < 5e-4 ? '' : Math.round(c.elDelta![i] * 1000)}</td>)}</tr>
                  </tbody>
                </table>
              )}
            </section>
          );
        })}

        <h2>Получено с плавки</h2>
        <table className="r-table half">
          <thead><tr><th>Статья</th><th>План, т</th><th>Факт, т</th></tr></thead>
          <tbody>
            {h.results.ingots.map((g) => <tr key={g.id}><th>Слитки: {g.name} × {g.count}</th><td></td><td>{fmt(g.weight, 3)}</td></tr>)}
            <tr className="r-total"><th>Годное ({t.ingotCount} шт)</th><td>{fmt(h.plan.good, 3)}</td><td>{fmt(t.good, 3)}</td></tr>
            <tr><th>Недоливы</th><td>{fmt(plan.shortPour, 3)}</td><td>{fmt(h.results.shortPour, 3)}</td></tr>
            <tr><th>Литники</th><td>{fmt(plan.gates, 3)}</td><td>{fmt(h.results.gates, 3)}</td></tr>
            <tr><th>Скрап разливки</th><td>{fmt(plan.pourScrap, 3)}</td><td>{fmt(h.results.pourScrap, 3)}</td></tr>
            <tr><th>Скрап из шлака</th><td>{fmt(plan.slagScrap, 3)}</td><td>{fmt(h.results.slagScrap, 3)}</td></tr>
            <tr className="r-total"><th>Металл с плавки</th><td></td><td>{fmt(t.metalOut, 3)}</td></tr>
            <tr><th>Загружено нетто (брутто {fmt(t.chargedGross, 3)})</th><td>{fmt(plan.charge, 3)}</td><td>{fmt(t.chargedNet, 3)}</td></tr>
            <tr className="r-total"><th>Угар</th><td>{fmt(plan.burn, 3)}</td><td>{t.metalOut ? `${fmt(t.burn, 3)} (${fmt(t.burnPct, 2)} %)` : ''}</td></tr>
            <tr><th>Выход годного, %</th><td></td><td>{fmt(t.yieldPct, 1)}</td></tr>
          </tbody>
        </table>

        {t.elLoss && (
          <>
            <h2>Баланс легирующих элементов</h2>
            <table className="r-table half">
              <thead><tr><th>Элемент</th><th>Внесено, кг</th><th>В металле, кг</th><th>Потери, кг</th><th>Потери, %</th></tr></thead>
              <tbody>
                {used.filter(({ i }) => t.chargedEl[i] > 0).map(({ e, i }) => (
                  <tr key={e}><th>{e}</th><td>{Math.round(t.chargedEl[i] * 1000)}</td><td>{Math.round(t.elOut![i] * 1000)}</td><td>{Math.round(t.elLoss![i] * 1000)}</td><td>{fmt(t.elLossPct![i], 1)}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {photos.length > 0 && (
          <section className="r-photos">
            <h2>Фото и скриншоты</h2>
            <div className="r-photo-grid">
              {photos.map((p) => (
                <figure key={p.id}>
                  <img src={p.image} alt={p.caption} />
                  <figcaption>{p.caption}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        )}

        <footer className="r-sign">
          <div>Мастер ______________________</div>
          <div>Сформировано {new Date().toLocaleString('ru-RU')}</div>
        </footer>
      </article>
    </div>,
    document.body,
  );
}

async function printReport() {
  if (!isNative) return window.print();
  const { Printer } = await import('@capgo/capacitor-printer');
  await Printer.printWebView({ name: document.title || 'ScrapOperator' });
}
