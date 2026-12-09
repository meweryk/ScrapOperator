import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_RECOVERY, ELEMENTS, METHOD_LABEL, type MaterialKind, type Method } from '../calc';
import { db } from '../db/db';
import { setSetting } from '../db/repo';
import { Card } from '../components/ui';
import { num } from '../format';

type Rec = typeof DEFAULT_RECOVERY;
const KIND: Record<MaterialKind, string> = { scrap: 'шихта', ferro: 'ферросплавы' };

export default function RecoveryPage() {
  const rec = (useLiveQuery(() => db.settings.get('recovery'), [])?.value as Rec | undefined) ?? DEFAULT_RECOVERY;
  const change = (m: Method, k: MaterialKind, i: number, v: string) => {
    const next: Rec = JSON.parse(JSON.stringify(rec));
    next[m][k][i] = num(v);
    setSetting('recovery', next);
  };
  return (
    <div className="page-grid">
      <Card
        title="Коэффициенты усвоения"
        className="span-2"
        actions={<button className="btn ghost" onClick={() => setSetting('recovery', DEFAULT_RECOVERY)}>Вернуть исходные</button>}
      >
        <p className="hint">Значения из исходной программы. Позже здесь появятся таблицы по периодам плавки.</p>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th className="sticky">Метод / материал</th>
                {ELEMENTS.map((e) => <th key={e}>{e}</th>)}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(METHOD_LABEL) as Method[]).flatMap((m) =>
                (['scrap', 'ferro'] as MaterialKind[]).map((k) => (
                  <tr key={m + k}>
                    <th className="sticky">{METHOD_LABEL[m]}, {KIND[k]}</th>
                    {ELEMENTS.map((e, i) => (
                      <td key={e} className="edit-cell">
                        <input inputMode="decimal" defaultValue={rec[m][k][i]} key={rec[m][k][i]} onBlur={(ev) => change(m, k, i, ev.target.value.replace(',', '.'))} />
                      </td>
                    ))}
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
