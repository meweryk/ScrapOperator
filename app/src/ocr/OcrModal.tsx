import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ELEMENTS, type Element } from '../calc/elements';
import { db, type Chem, type Photo } from '../db/db';
import { alive, save } from '../db/repo';
import { compressImage } from '../io/image';
import { ChemNums, Modal, Num } from '../components/ui';
import { fmt } from '../format';
import { uid, type Addition } from '../heat/model';
import { recognize, STATUS_RU, type OcrMode, type OcrResult } from './engine';
import { bestCandidate, groupRows, parseAdditions, parseChem, type AdditionCandidate, type CatalogItem, type ChemCandidate } from './parse';

type Src = { blob?: Blob; url: string; photoId?: string };

interface Common {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** Плавка — чтобы взять уже снятое фото и сохранить новое вместе с плавкой */
  heatId?: string;
  stageId?: string;
  caption?: string;
}

type Props =
  | (Common & { mode: 'chem'; min?: Chem; max?: Chem; onChem: (c: Chem) => void })
  | (Common & { mode: 'additions'; onAdditions: (a: Addition[]) => void });

/**
 * Распознавание с фото или скриншота (на устройстве, без интернета):
 * снимок → числа → проверка и правка → вставка.
 */
export function OcrModal(props: Props) {
  const { open, onClose, heatId, stageId } = props;
  const [src, setSrc] = useState<Src | null>(null);
  const [mode, setMode] = useState<OcrMode>('auto');
  const [busy, setBusy] = useState<{ p: number; s: string } | null>(null);
  const [res, setRes] = useState<OcrResult | null>(null);
  const [err, setErr] = useState('');
  const [keep, setKeep] = useState(true);
  const cam = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const photos = alive(useLiveQuery(() => (heatId ? db.photos.where('heatId').equals(heatId).toArray() : Promise.resolve([] as Photo[])), [heatId]) ?? []).sort((a, b) => b.takenAt - a.takenAt);

  const reset = () => {
    if (src?.blob) URL.revokeObjectURL(src.url);
    setSrc(null);
    setRes(null);
    setErr('');
  };
  const close = () => {
    reset();
    onClose();
  };

  const run = async (s: Src, m: OcrMode) => {
    setErr('');
    setRes(null);
    setBusy({ p: 0, s: 'Запуск' });
    try {
      const r = await recognize(s.blob ?? s.url, m, (p, st) => setBusy({ p, s: STATUS_RU[st] ?? st }));
      setRes(r);
    } catch (e) {
      setErr(`Не удалось распознать: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };
  const take = (b: Blob | null | undefined) => {
    if (!b || !b.type.startsWith('image/')) return;
    reset();
    const s = { blob: b, url: URL.createObjectURL(b) };
    setSrc(s);
    run(s, mode);
  };

  // Ctrl+V: скриншот из буфера обмена (заводские программы на ПК)
  useEffect(() => {
    if (!open) return;
    const h = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f) {
        e.preventDefault();
        take(f);
      }
    };
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  });

  const storePhoto = async () => {
    if (!heatId || !keep || !src?.blob) return;
    const f = src.blob instanceof File ? src.blob : new File([src.blob], 'скриншот.png', { type: src.blob.type });
    const c = await compressImage(f);
    await save(db.photos, { heatId, stageId, caption: props.caption || (props.mode === 'chem' ? 'Химанализ' : 'Добавки'), takenAt: Date.now(), ...c } as Photo);
  };

  if (!open) return null;
  const title = props.title ?? (props.mode === 'chem' ? 'Химсостав с фото' : 'Добавки с фото');
  return (
    <Modal open onClose={close} title={title}>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={files} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      {!src ? (
        <div className="form">
          <div className="row-inline">
            <button className="btn" onClick={() => cam.current?.click()}>Сфотографировать</button>
            <button className="btn ghost" onClick={() => files.current?.click()}>Фото или скриншот из файлов</button>
          </div>
          <p className="hint">
            {props.mode === 'chem'
              ? 'Анализ из лаборатории, сертификат или скриншот заводской программы: таблица с шапкой C, Si, Mn…, запись «C 0,12 Mn 0,55» или столбец «Углерод 0,12».'
              : 'Список добавок из заводской программы или накладной: в строке — материал и масса (кг или т). Материал ищется в справочниках.'}{' '}
            На ПК можно вставить скриншот из буфера: Ctrl+V. Распознавание идёт на устройстве, без интернета.
          </p>
          {photos.length > 0 && (
            <>
              <div className="sub-label">Или фото, уже сохранённое в плавке</div>
              <div className="photo-grid">
                {photos.map((p) => (
                  <button key={p.id} className="photo" onClick={() => { const s = { url: p.image, photoId: p.id }; setSrc(s); run(s, mode); }}>
                    <img src={p.thumb} alt={p.caption} loading="lazy" />
                    <span>{p.caption}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="form">
          <img className="ocr-src" src={src.url} alt="Снимок" />
          {busy && (
            <div className="ocr-busy">
              <span>{busy.s}… {busy.p > 0 && busy.p < 1 ? `${Math.round(busy.p * 100)}%` : ''}</span>
              <progress max={1} value={busy.p || undefined} />
            </div>
          )}
          {err && <p className="warn">{err}</p>}
          <div className="row-inline ocr-tools">
            <label className="field">
              <span className="field-label">Разметка</span>
              <select value={mode} disabled={!!busy} onChange={(e) => { const m = e.target.value as OcrMode; setMode(m); run(src, m); }}>
                <option value="auto">авто</option>
                <option value="table">таблица / один блок</option>
                <option value="sparse">разрозненный текст</option>
              </select>
            </label>
            <button className="btn ghost small" disabled={!!busy} onClick={reset}>Другое фото</button>
            {heatId && src.blob && (
              <label className="check">
                <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> сохранить фото в плавке
              </label>
            )}
          </div>
          {res && props.mode === 'chem' && (
            <ChemResult res={res} min={props.min} max={props.max} onApply={async (c) => { await storePhoto(); props.onChem(c); close(); }} />
          )}
          {res && props.mode === 'additions' && (
            <AdditionsResult res={res} onApply={async (a) => { await storePhoto(); props.onAdditions(a); close(); }} />
          )}
        </div>
      )}
    </Modal>
  );
}

function RawText({ res }: { res: OcrResult }) {
  return (
    <details className="ocr-raw">
      <summary>Распознанный текст (уверенность {Math.round(res.confidence)}%)</summary>
      <pre>{res.text}</pre>
    </details>
  );
}

function ChemResult({ res, min, max, onApply }: { res: OcrResult; min?: Chem; max?: Chem; onApply: (c: Chem) => void }) {
  const list = useMemo<ChemCandidate[]>(() => parseChem(groupRows(res.words)), [res]);
  const [sel, setSel] = useState(() => bestCandidate(list));
  const [chem, setChem] = useState<Chem>(() => ({ ...(list[bestCandidate(list)]?.chem ?? {}) }));
  const pick = (i: number) => {
    setSel(i);
    setChem({ ...list[i].chem });
  };
  const out = ELEMENTS.filter((e) => {
    const v = chem[e];
    return !!v && ((max?.[e] && v > max[e]!) || (min?.[e] && v < min[e]!));
  }) as Element[];
  const extra = sel >= 0 ? Object.entries(list[sel].extra) : [];
  return (
    <>
      {list.length === 0 ? (
        <p className="warn">Химсостав не найден. Попробуйте другую разметку, снимите ровнее и крупнее или введите значения вручную ниже.</p>
      ) : list.length > 1 ? (
        <>
          <div className="sub-label">Найдено вариантов: {list.length} — выберите пробу</div>
          <div className="chips">
            {list.map((c, i) => (
              <button key={i} className={`chip ${i === sel ? 'on' : ''}`} onClick={() => pick(i)}>
                <b>{c.label}</b>
                <small>{Object.keys(c.chem).length} эл.</small>
              </button>
            ))}
          </div>
        </>
      ) : null}
      <div className="sub-label">Проверьте и поправьте, %</div>
      <ChemNums value={chem} onChange={setChem} highlight={out} />
      {out.length > 0 && <p className="hint">Рамкой выделены значения вне марки: {out.join(', ')}.</p>}
      {extra.length > 0 && <p className="hint">Не участвуют в расчёте: {extra.map(([e, v]) => `${e} ${fmt(v, 3)}`).join(', ')}.</p>}
      <RawText res={res} />
      <div className="modal-actions">
        <button className="btn" disabled={!Object.values(chem).some((v) => v)} onClick={() => onApply(chem)}>Вставить химсостав</button>
      </div>
    </>
  );
}

function AdditionsResult({ res, onApply }: { res: OcrResult; onApply: (a: Addition[]) => void }) {
  const scrapQ = useLiveQuery(() => db.scrap.toArray(), []);
  const ferroQ = useLiveQuery(() => db.ferro.toArray(), []);
  const loaded = !!scrapQ && !!ferroQ;
  const catalog = useMemo<CatalogItem[]>(() => {
    const scrap = alive(scrapQ ?? []), ferro = alive(ferroQ ?? []);
    return [
      ...ferro.map((f) => ({ id: f.id, name: f.grade, alt: [f.name], kind: 'ferro' as const, source: 'ferro' as const, chem: f.chem })),
      ...scrap.map((s) => ({ id: s.id, name: s.code, kind: 'scrap' as const, source: 'scrap' as const, chem: s.chem })),
    ];
  }, [scrapQ, ferroQ]);
  type Row = AdditionCandidate & { on: boolean; kind: 'scrap' | 'ferro' };
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    if (rows || !loaded) return;
    setRows(parseAdditions(groupRows(res.words), catalog).map((a) => ({ ...a, on: true, kind: a.match?.kind ?? 'ferro' })));
  }, [rows, loaded, res, catalog]);
  if (!rows) return <p className="hint">Сверяю со справочниками…</p>;
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const chosen = rows.filter((r) => r.on && r.mass > 0);
  const toT = (r: Row) => (r.unit === 'kg' ? r.mass / 1000 : r.mass);
  return (
    <>
      {rows.length === 0 ? (
        <p className="warn">Строки «материал — масса» не найдены. Попробуйте другую разметку или снимите крупнее.</p>
      ) : (
        <div className="table-wrap">
          <table className="data ocr-adds">
            <thead>
              <tr><th></th><th>Со снимка</th><th>Материал из справочника</th><th>Масса</th><th>Ед.</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={r.on ? '' : 'muted'}>
                  <td><input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} /></td>
                  <td><input className="cell-input" value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></td>
                  <td>
                    <select
                      value={r.match?.id ?? `manual:${r.kind}`}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v.startsWith('manual:')) set(i, { match: undefined, kind: v.slice(7) as 'scrap' | 'ferro' });
                        else {
                          const m = catalog.find((c) => c.id === v);
                          set(i, { match: m, kind: m?.kind ?? r.kind });
                        }
                      }}
                    >
                      <option value="manual:ferro">— вручную, ферросплав —</option>
                      <option value="manual:scrap">— вручную, шихта —</option>
                      {r.match?.kind === 'scrap' && <option value={r.match.id}>{r.match.name} (скрап)</option>}
                      {catalog.filter((c) => c.kind === 'ferro').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </td>
                  <td><Num className="cell-input num" value={r.mass} onChange={(v) => set(i, { mass: v })} /></td>
                  <td>
                    <select value={r.unit} onChange={(e) => set(i, { unit: e.target.value as 'kg' | 't' })}>
                      <option value="kg">кг</option>
                      <option value="t">т</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">Химсостав подставляется из справочника; для строк «вручную» его нужно ввести в добавке. Засор — 0, можно поправить после вставки.</p>
      <RawText res={res} />
      <div className="modal-actions">
        <button
          className="btn"
          disabled={!chosen.length}
          onClick={() =>
            onApply(
              chosen.map((r) => ({
                id: uid(),
                name: r.match?.name ?? r.name,
                kind: r.match?.kind ?? r.kind,
                mass: +toT(r).toFixed(4),
                contamination: 0,
                chem: { ...(r.match?.chem ?? {}) },
                source: r.match?.source ?? 'manual',
                refId: r.match?.id,
              })),
            )
          }
        >
          Добавить {chosen.length ? `${chosen.length} поз., ${fmt(chosen.reduce((s, r) => s + toT(r), 0), 3)} т` : ''}
        </button>
      </div>
    </>
  );
}
