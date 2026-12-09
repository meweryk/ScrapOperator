import { useEffect, useState, type ReactNode } from 'react';
import { ELEMENTS, type Element } from '../calc';

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          <h2>{title}</h2>
          <div className="card-actions">{actions}</div>
        </header>
      )}
      {children}
    </section>
  );
}

export function NumInput({ value, onChange, placeholder, suffix, label, step = 'any' }: { value: string; onChange: (v: string) => void; placeholder?: string; suffix?: string; label?: string; step?: string }) {
  return (
    <label className="field">
      {label && <span className="field-label">{label}</span>}
      <span className="field-box">
        <input inputMode="decimal" type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value.replace(',', '.'))} data-step={step} />
        {suffix && <span className="field-suffix">{suffix}</span>}
      </span>
    </label>
  );
}

export type ChemStr = Partial<Record<Element, string>>;

/** Сетка ввода химсостава по 14 элементам. */
export function ChemGrid({ value, onChange, highlight }: { value: ChemStr; onChange: (v: ChemStr) => void; highlight?: Element[] }) {
  return (
    <div className="chem-grid">
      {ELEMENTS.map((e) => (
        <label key={e} className={`chem-cell ${highlight?.includes(e) ? 'hl' : ''}`}>
          <span>{e}</span>
          <input inputMode="decimal" value={value[e] ?? ''} placeholder="—" onChange={(ev) => onChange({ ...value, [e]: ev.target.value.replace(',', '.') })} />
        </label>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  if (!open) return null;
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <header className="card-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть">✕</button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Числовое поле, которое хранит число, но не мешает вводить «0.» и пустое значение. */
export function Num({ value, onChange, className = '', placeholder, autoFocus }: { value: number; onChange: (v: number) => void; className?: string; placeholder?: string; autoFocus?: boolean }) {
  const [s, setS] = useState(value ? String(value) : '');
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setS(value ? String(value) : '');
  }, [value, focus]);
  return (
    <input
      className={className}
      inputMode="decimal"
      value={s}
      placeholder={placeholder ?? '—'}
      autoFocus={autoFocus}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.');
        setS(t);
        const n = parseFloat(t);
        onChange(isFinite(n) ? n : 0);
      }}
    />
  );
}

export function NumField({ label, value, onChange, suffix }: { label: string; value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-box">
        <Num value={value} onChange={onChange} />
        {suffix && <span className="field-suffix">{suffix}</span>}
      </span>
    </label>
  );
}

export function TextField({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-box">
        <input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </label>
  );
}

/** Химсостав как числа (Chem). */
export function ChemNums({ value, onChange, highlight }: { value: Partial<Record<Element, number>>; onChange: (v: Partial<Record<Element, number>>) => void; highlight?: Element[] }) {
  return (
    <div className="chem-grid">
      {ELEMENTS.map((e) => (
        <label key={e} className={`chem-cell ${highlight?.includes(e) ? 'hl' : ''}`}>
          <span>{e}</span>
          <Num value={value[e] ?? 0} onChange={(n) => onChange({ ...value, [e]: n || undefined })} />
        </label>
      ))}
    </div>
  );
}
