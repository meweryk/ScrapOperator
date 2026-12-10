import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ELEMENTS, type Element } from '../calc';
import { db, type Batch, type Supplier, type WriteOff } from '../db/db';
import { alive, remove, save } from '../db/repo';
import { useStock } from '../stock/useStock';
import type { BatchStock } from '../stock/stock';
import { Card, ChemNums, Modal, NumField, TextField } from '../components/ui';
import { OcrModal } from '../ocr/OcrModal';
import { MaterialPicker, type Picked } from '../components/MaterialPicker';
import { fmt } from '../format';

type Tab = 'stock' | 'moves' | 'suppliers';
const today = () => new Date().toISOString().slice(0, 10);
const chemLine = (c: Batch['chem']) => ELEMENTS.filter((e) => c[e]).map((e) => `${e} ${c[e]}`).join(' · ');

export default function WarehousePage() {
  const [tab, setTab] = useState<Tab>('stock');
  const stock = useStock();
  const [edit, setEdit] = useState<Partial<Batch> | null>(null);
  const [picker, setPicker] = useState<'scrap' | 'ferro' | null>(null);
  const [open, setOpen] = useState<BatchStock | null>(null);
  const [q, setQ] = useState('');
  const [showEmpty, setShowEmpty] = useState(false);

  const list = useMemo(() => {
    const f = q.trim().toLowerCase();
    return [...(stock?.values() ?? [])]
      .filter((s) => showEmpty || Math.abs(s.remaining) > 1e-6)
      .filter((s) => !f || `${s.batch.name} ${s.batch.batch} ${s.batch.supplier ?? ''}`.toLowerCase().includes(f))
      .sort((a, b) => a.batch.kind.localeCompare(b.batch.kind) || a.batch.name.localeCompare(b.batch.name) || a.batch.date.localeCompare(b.batch.date));
  }, [stock, q, showEmpty]);
  const totals = useMemo(() => {
    const t = { scrap: 0, ferro: 0 };
    for (const s of stock?.values() ?? []) if (s.remaining > 0) t[s.batch.kind] += s.remaining;
    return t;
  }, [stock]);

  const onPick = (p: Picked) => {
    setPicker(null);
    setEdit({ kind: p.kind, refId: p.refId, name: p.name, chem: { ...p.chem }, date: today(), mass: 0, batch: '' });
  };

  return (
    <div className="page-grid">
      <div className="span-2 tabs">
        {([['stock', 'Остатки'], ['moves', 'Движение'], ['suppliers', 'Поставщики']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} className={`step ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{l}</button>
        ))}
        <span className="push-right" />
        <button className="btn small" onClick={() => setPicker('scrap')}>+ Приход скрапа</button>
        <button className="btn small" onClick={() => setPicker('ferro')}>+ Приход ферросплава</button>
      </div>

      {tab === 'stock' && (
        <Card
          title="Остатки по партиям"
          className="span-2"
          actions={
            <>
              <input className="search" placeholder="Материал, партия, поставщик…" value={q} onChange={(e) => setQ(e.target.value)} />
              <label className="check inline"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> израсходованные</label>
            </>
          }
        >
          <div className="kpis">
            <div className="kpi"><small>Скрап на складе</small><b>{fmt(totals.scrap, 3) || '0'} т</b></div>
            <div className="kpi accent"><small>Ферросплавы на складе</small><b>{fmt(totals.ferro, 3) || '0'} т</b></div>
          </div>
          {list.length === 0 ? (
            <p className="hint">Партий нет. Оформите приход: материал из справочника, номер партии, поставщик, масса и химсостав по входному контролю. Расход списывается автоматически, когда партия выбрана в добавке плавки.</p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr><th className="sticky">Материал</th><th>Партия</th><th>Поставщик</th><th>Дата</th><th>Приход, т</th><th>Расход, т</th><th>Остаток, т</th><th className="left">Химсостав (входной контроль)</th></tr>
                </thead>
                <tbody>
                  {list.map((s) => (
                    <tr key={s.batch.id} className="clickable" onClick={() => setOpen(s)}>
                      <th className="sticky">{s.batch.name} <small className="muted">{s.batch.kind === 'ferro' ? 'ферро' : 'скрап'}</small></th>
                      <td>{s.batch.batch}</td>
                      <td>{s.batch.supplier}</td>
                      <td>{s.batch.date}</td>
                      <td>{fmt(s.received, 3)}</td>
                      <td>{fmt(s.consumed + s.writtenOff, 3)}</td>
                      <td className={s.remaining < -1e-6 ? 'loss' : 'strong-cell'}>{fmt(s.remaining, 3) || '0'}</td>
                      <td className="left muted">{chemLine(s.batch.chem)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'moves' && <Moves stock={stock} />}
      {tab === 'suppliers' && <Suppliers />}

      <MaterialPicker open={!!picker} mode={picker ?? 'scrap'} onClose={() => setPicker(null)} onPick={onPick} />
      <BatchModal b={edit} onClose={() => setEdit(null)} />
      <BatchView s={open && stock?.get(open.batch.id) ? stock.get(open.batch.id)! : open} onClose={() => setOpen(null)} onEdit={(b) => { setOpen(null); setEdit(b); }} />
    </div>
  );
}

function BatchModal({ b, onClose }: { b: Partial<Batch> | null; onClose: () => void }) {
  const [d, setD] = useState<Partial<Batch> | null>(b);
  const suppliers = alive(useLiveQuery(() => db.suppliers.toArray(), []) ?? []);
  const [last, setLast] = useState(b);
  const [ocr, setOcr] = useState(false);
  if (b !== last) {
    setLast(b);
    setD(b);
  }
  if (!d) return null;
  const ok = !!d.name && (d.mass ?? 0) > 0;
  return (
    <Modal open onClose={onClose} title={d.id ? `Партия ${d.batch || ''}` : `Приход: ${d.name}`}>
      <div className="form">
        <div className="row-fields">
          <TextField label="Материал" value={d.name ?? ''} onChange={(v) => setD({ ...d, name: v })} />
          <TextField label="№ партии" value={d.batch ?? ''} onChange={(v) => setD({ ...d, batch: v })} />
          <label className="field">
            <span className="field-label">Поставщик</span>
            <span className="field-box">
              <input list="suppliers" value={d.supplier ?? ''} onChange={(e) => setD({ ...d, supplier: e.target.value })} />
            </span>
            <datalist id="suppliers">{suppliers.map((s) => <option key={s.id} value={s.name} />)}</datalist>
          </label>
          <TextField label="Дата прихода" type="date" value={d.date ?? today()} onChange={(v) => setD({ ...d, date: v })} />
        </div>
        <div className="row-fields">
          <NumField label="Принято" suffix="т" value={d.mass ?? 0} onChange={(v) => setD({ ...d, mass: v })} />
          <NumField label="Засор" suffix="%" value={d.contamination ?? 0} onChange={(v) => setD({ ...d, contamination: v })} />
          <NumField label="Цена" suffix="за т" value={d.price ?? 0} onChange={(v) => setD({ ...d, price: v || undefined })} />
          <TextField label="Накладная / сертификат" value={d.doc ?? ''} onChange={(v) => setD({ ...d, doc: v })} />
        </div>
        <div className="sub-label row-inline">Химсостав по входному контролю, % <button className="btn ghost small" onClick={() => setOcr(true)}>С фото сертификата</button></div>
        <OcrModal open={ocr} mode="chem" title="Входной контроль: химсостав с фото" onClose={() => setOcr(false)} onChem={(chem) => setD({ ...d, chem })} />
        <ChemNums value={d.chem ?? {}} onChange={(chem) => setD({ ...d, chem })} />
        <TextField label="Примечание" value={d.note ?? ''} onChange={(v) => setD({ ...d, note: v })} />
        <div className="modal-actions">
          {d.id && <button className="btn danger" onClick={async () => { await remove(db.batches, d.id!); onClose(); }}>Удалить партию</button>}
          <button
            className="btn"
            disabled={!ok}
            onClick={async () => {
              if (d.supplier && !suppliers.some((s) => s.name === d.supplier)) await save(db.suppliers, { name: d.supplier } as Supplier);
              await save(db.batches, d as Batch);
              onClose();
            }}
          >
            Сохранить
          </button>
        </div>
      </div>
    </Modal>
  );
}

function BatchView({ s, onClose, onEdit }: { s: BatchStock | null; onClose: () => void; onEdit: (b: Batch) => void }) {
  const [w, setW] = useState({ mass: 0, reason: '' });
  if (!s) return null;
  const b = s.batch;
  return (
    <Modal open onClose={onClose} title={`${b.name} · партия ${b.batch || '—'}`}>
      <div className="form">
        <div className="kpis">
          <div className="kpi"><small>Приход</small><b>{fmt(s.received, 3)} т</b><small>{b.date}{b.supplier ? ` · ${b.supplier}` : ''}</small></div>
          <div className="kpi"><small>Расход в плавках</small><b>{fmt(s.consumed, 3) || '0'} т</b></div>
          <div className="kpi"><small>Списано</small><b>{fmt(s.writtenOff, 3) || '0'} т</b></div>
          <div className="kpi accent"><small>Остаток</small><b>{fmt(s.remaining, 3) || '0'} т</b></div>
        </div>
        <p className="hint">Химсостав: {chemLine(b.chem) || '—'}{b.contamination ? ` · засор ${b.contamination}%` : ''}{b.doc ? ` · ${b.doc}` : ''}</p>
        {s.uses.length > 0 && (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th className="sticky">Плавка</th><th>Дата</th><th className="left">Этап</th><th>Масса, т</th></tr></thead>
              <tbody>{s.uses.map((u, i) => <tr key={i}><th className="sticky"><a href={`#heat/${u.heatId}`} onClick={onClose}>№ {u.heatNumber}</a></th><td>{u.date}</td><td className="left">{u.stage}</td><td>{fmt(u.mass, 3)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {s.writeoffs.length > 0 && <p className="hint">Списания: {s.writeoffs.map((x) => `${x.date} — ${fmt(x.mass, 3)} т (${x.reason})`).join('; ')}</p>}
        <div className="sub-label">Списать вне плавки</div>
        <div className="row-fields">
          <NumField label="Масса" suffix="т" value={w.mass} onChange={(mass) => setW({ ...w, mass })} />
          <TextField label="Причина" value={w.reason} onChange={(reason) => setW({ ...w, reason })} />
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button className="btn ghost" disabled={!(w.mass > 0) || !w.reason} onClick={async () => { await save(db.writeoffs, { batchId: b.id, date: today(), mass: w.mass, reason: w.reason } as WriteOff); setW({ mass: 0, reason: '' }); }}>Списать</button>
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn ghost" onClick={() => onEdit(b)}>Изменить партию</button>
        </div>
      </div>
    </Modal>
  );
}

function Moves({ stock }: { stock: Map<string, BatchStock> | undefined }) {
  const rows = useMemo(() => {
    const r: { date: string; type: string; name: string; batch: string; mass: number; doc: string }[] = [];
    for (const s of stock?.values() ?? []) {
      r.push({ date: s.batch.date, type: 'Приход', name: s.batch.name, batch: s.batch.batch, mass: s.received, doc: [s.batch.supplier, s.batch.doc].filter(Boolean).join(' · ') });
      s.uses.forEach((u) => r.push({ date: u.date, type: 'Расход', name: s.batch.name, batch: s.batch.batch, mass: -u.mass, doc: `плавка № ${u.heatNumber}, ${u.stage}` }));
      s.writeoffs.forEach((w) => r.push({ date: w.date, type: 'Списание', name: s.batch.name, batch: s.batch.batch, mass: -w.mass, doc: w.reason }));
    }
    return r.sort((a, b) => b.date.localeCompare(a.date));
  }, [stock]);
  return (
    <Card title="Движение по складу" className="span-2">
      {rows.length === 0 ? <p className="hint">Движений пока нет.</p> : (
        <div className="table-wrap tall">
          <table className="data">
            <thead><tr><th className="sticky">Дата</th><th className="left">Операция</th><th className="left">Материал</th><th>Партия</th><th>Масса, т</th><th className="left">Основание</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}><th className="sticky">{r.date}</th><td className="left">{r.type}</td><td className="left">{r.name}</td><td>{r.batch}</td><td className={r.mass < 0 ? 'loss' : 'gain'}>{r.mass > 0 ? '+' : ''}{fmt(r.mass, 3)}</td><td className="left muted">{r.doc}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Suppliers() {
  const list = alive(useLiveQuery(() => db.suppliers.toArray(), []) ?? []).sort((a, b) => a.name.localeCompare(b.name));
  const [d, setD] = useState<Partial<Supplier> | null>(null);
  return (
    <Card title="Поставщики" className="span-2" actions={<button className="btn small" onClick={() => setD({ name: '' })}>+ Поставщик</button>}>
      {list.length === 0 ? <p className="hint">Поставщики добавляются вручную или автоматически при оформлении прихода.</p> : (
        <div className="heat-list">
          {list.map((s) => (
            <button key={s.id} className="heat-item" onClick={() => setD(s)}>
              <div className="heat-main"><b>{s.name}</b><small>{[s.contact, s.phone].filter(Boolean).join(' · ')}</small></div>
              <div className="heat-meta"><small>{s.note}</small></div>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!d} onClose={() => setD(null)} title={d?.id ? d.name ?? '' : 'Новый поставщик'}>
        {d && (
          <div className="form">
            <TextField label="Название" value={d.name ?? ''} onChange={(v) => setD({ ...d, name: v })} />
            <div className="row-fields">
              <TextField label="Контактное лицо" value={d.contact ?? ''} onChange={(v) => setD({ ...d, contact: v })} />
              <TextField label="Телефон" type="tel" value={d.phone ?? ''} onChange={(v) => setD({ ...d, phone: v })} />
            </div>
            <TextField label="Примечание" value={d.note ?? ''} onChange={(v) => setD({ ...d, note: v })} />
            <div className="modal-actions">
              {d.id && <button className="btn danger" onClick={async () => { await remove(db.suppliers, d.id!); setD(null); }}>Удалить</button>}
              <button className="btn" disabled={!d.name} onClick={async () => { await save(db.suppliers, d as Supplier); setD(null); }}>Сохранить</button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

export type { Element };
