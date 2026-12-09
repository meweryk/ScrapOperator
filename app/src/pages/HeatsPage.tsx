import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { alive, save } from '../db/repo';
import { computeStages, computeTotals, newHeat, type Heat } from '../heat/model';
import { Card } from '../components/ui';
import { DataCard } from '../components/DataCard';
import { fmt } from '../format';

export function stageStatus(h: Heat) {
  const i = h.stages.findIndex((s) => !(s.sample && s.sample.mass > 0));
  return i === -1 ? 'Завершена' : h.stages[i].name;
}

export default function HeatsPage({ open }: { open: (id: string) => void }) {
  const heats = alive(useLiveQuery(() => db.heats.toArray(), []) ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
  const create = async () => {
    const nums = heats.map((h) => parseInt(h.number, 10)).filter((n) => isFinite(n));
    const h = await save(db.heats, newHeat(String(nums.length ? Math.max(...nums) + 1 : 1)) as Heat);
    open(h.id);
  };
  return (
    <div className="page-grid">
      <Card title={`Плавки (${heats.length})`} className="span-2" actions={<button className="btn" onClick={create}>+ Новая плавка</button>}>
        {heats.length === 0 ? (
          <p className="hint">Плавок пока нет. Нажмите «Новая плавка»: паспорт, завалка, этапы и итоги сохраняются на устройстве автоматически.</p>
        ) : (
          <div className="heat-list">
            {heats.map((h) => {
              const t = computeTotals(h, computeStages(h));
              return (
                <button key={h.id} className="heat-item" onClick={() => open(h.id)}>
                  <div className="heat-num">№ {h.number}</div>
                  <div className="heat-main">
                    <b>{h.grade || 'марка не задана'}</b>
                    <small>{h.meltCard ? `карта ${h.meltCard} · ` : ''}{h.date}{h.startTime ? ` ${h.startTime}–${h.endTime || '…'}` : ''}{h.furnace ? ` · ${h.furnace}` : ''}{h.author ? ` · ${h.author}` : ''}</small>
                  </div>
                  <div className="heat-meta">
                    <span className="badge">{stageStatus(h)}</span>
                    <small>{t.chargedGross ? `завалено ${fmt(t.chargedGross, 2)} т` : ''}</small>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>
      <DataCard />
    </div>
  );
}
