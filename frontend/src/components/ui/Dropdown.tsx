import { useState, useRef, useEffect } from 'react';

interface Option { value: string; label: string; }
interface Props {
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export default function Dropdown({ value, onChange, options, placeholder, className = '', disabled = false }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const selected = options.find(o => o.value === value);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => !disabled && setOpen(!open)}
        disabled={disabled}
        className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-left text-text-primary hover:bg-surface-hover focus:outline-none focus:ring-2 focus:ring-accent transition flex items-center justify-between disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span className={selected ? 'text-text-primary' : 'text-text-muted'}>
          {selected?.label ?? placeholder ?? 'Выберите'}
        </span>
        <svg className="w-4 h-4 text-text-muted" viewBox="0 0 20 20" fill="currentColor">
          <path d="M5.5 7.5l4.5 4.5 4.5-4.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-[100] mt-1 w-full rounded-lg shadow-2xl max-h-60 overflow-y-auto border border-border" style={{ backgroundColor: 'var(--surface)' }}>
          {options.map(o => (
            <button
              key={o.value}
              type="button"
              onClick={() => { onChange(o.value); setOpen(false); }}
              className={`w-full text-left px-3 py-2 text-sm transition ${
                o.value === value
                  ? 'text-accent-text'
                  : 'text-text-primary hover:bg-surface-hover'
              }`}
              style={o.value === value ? { backgroundColor: 'var(--accent)' } : {}}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
