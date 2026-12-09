import { useEffect, useRef, useState } from 'react';
import { getSetting, setSetting } from './db/repo';

/** Состояние, которое переживает перезагрузку: сохраняется в базе на устройстве. */
export function usePersistent<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void, boolean] {
  const [val, setVal] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    getSetting<T>(key, initial).then((v) => {
      setVal(v);
      setReady(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!ready) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSetting(key, val), 300);
  }, [key, val, ready]);
  return [val, setVal, ready];
}
