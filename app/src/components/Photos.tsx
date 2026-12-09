import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Photo } from '../db/db';
import { alive, remove, save } from '../db/repo';
import { compressImage } from '../io/image';
import { Card, Modal } from './ui';
import type { Heat } from '../heat/model';

/** Фото и скриншоты плавильных карт, химанализа и т. п. — привязаны к плавке (и, по желанию, к этапу). */
export function PhotosCard({ heat }: { heat: Heat }) {
  const photos = alive(useLiveQuery(() => db.photos.where('heatId').equals(heat.id).toArray(), [heat.id]) ?? []).sort((a, b) => a.takenAt - b.takenAt);
  const cam = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(list)) {
        if (!f.type.startsWith('image/')) continue;
        const c = await compressImage(f);
        await save(db.photos, { heatId: heat.id, caption: f.name.replace(/\.[^.]+$/, ''), takenAt: f.lastModified || Date.now(), ...c } as Photo);
      }
    } finally {
      setBusy(false);
    }
  };
  const stageName = (id?: string) => heat.stages.find((s) => s.id === id)?.name;
  return (
    <Card
      title={`Фото и скриншоты (${photos.length})`}
      className="span-2"
      actions={
        <>
          <button className="btn small" disabled={busy} onClick={() => cam.current?.click()}>Сфотографировать</button>
          <button className="btn ghost small" disabled={busy} onClick={() => files.current?.click()}>Из файлов</button>
        </>
      }
    >
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      <input ref={files} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      {busy && <p className="hint">Сжимаю и сохраняю…</p>}
      {photos.length === 0 ? (
        <p className="hint">Плавильная карта, химанализ из лаборатории, скриншот из заводской программы — всё хранится на устройстве вместе с плавкой и попадает в отчёт.</p>
      ) : (
        <div className="photo-grid">
          {photos.map((p) => (
            <button key={p.id} className="photo" onClick={() => setView(p)}>
              <img src={p.thumb} alt={p.caption} loading="lazy" />
              <span>{p.caption}{stageName(p.stageId) ? ` · ${stageName(p.stageId)}` : ''}</span>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!view} onClose={() => setView(null)} title={view?.caption || 'Фото'}>
        {view && (
          <div className="form">
            <img className="photo-full" src={view.image} alt={view.caption} />
            <div className="row-fields">
              <label className="field">
                <span className="field-label">Подпись</span>
                <span className="field-box">
                  <input value={view.caption} onChange={(e) => setView({ ...view, caption: e.target.value })} onBlur={() => save(db.photos, view)} />
                </span>
              </label>
              <label className="field">
                <span className="field-label">Этап</span>
                <select value={view.stageId ?? ''} onChange={(e) => { const v = { ...view, stageId: e.target.value || undefined }; setView(v); save(db.photos, v); }}>
                  <option value="">— вся плавка —</option>
                  {heat.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            </div>
            <div className="modal-actions">
              <a className="btn ghost" href={view.image} download={`${view.caption || 'фото'}.jpg`}>Скачать</a>
              <button className="btn danger" onClick={async () => { await remove(db.photos, view.id); setView(null); }}>Удалить</button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
