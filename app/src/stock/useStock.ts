import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { computeStock } from './stock';

export function useStock() {
  return useLiveQuery(async () => {
    const [batches, heats, writeoffs] = await Promise.all([db.batches.toArray(), db.heats.toArray(), db.writeoffs.toArray()]);
    return computeStock(batches, heats, writeoffs);
  }, []);
}
