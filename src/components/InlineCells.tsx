import { useEffect, useRef, useState } from 'react';
import { formatNok, parseNorwegianNumber } from '../lib/format';

interface InlineTextCellProps {
  value: string;
  onCommit: (next: string) => void;
  ariaLabel: string;
  className?: string;
  placeholder?: string;
  allowEmpty?: boolean;
}

export function InlineTextCell({
  value,
  onCommit,
  ariaLabel,
  className,
  placeholder = 'Klikk for å redigere',
  allowEmpty = false
}: InlineTextCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    const trimmed = draft.trim();
    setEditing(false);
    if (!allowEmpty && !trimmed) {
      setDraft(value);
      return;
    }
    if (trimmed !== value) {
      onCommit(trimmed);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        className="inline-input"
        value={draft}
        aria-label={ariaLabel}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={`inline-cell-btn ${className ?? ''}`}
      onClick={() => setEditing(true)}
      aria-label={`${ariaLabel}: ${value || placeholder}. Klikk for å redigere`}
    >
      <span className={value ? 'row-name' : 'muted'}>{value || placeholder}</span>
    </button>
  );
}

interface InlineAmountCellProps {
  value: number;
  onCommit: (next: number) => void;
  ariaLabel: string;
  className?: string;
  suffix?: string;
  allowNegative?: boolean;
  formatDisplay?: (val: number) => string;
}

export function InlineAmountCell({
  value,
  onCommit,
  ariaLabel,
  className,
  allowNegative = false,
  formatDisplay
}: InlineAmountCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(Math.round(value)));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(String(value % 1 === 0 ? value : Number(value.toFixed(2))));
  }, [value]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const parsed = parseNorwegianNumber(draft);
    if (parsed === null || (!allowNegative && parsed < 0)) {
      setDraft(String(value));
      return;
    }
    if (Math.abs(parsed - value) > 0.001) {
      onCommit(parsed);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        className="inline-input align-right"
        value={draft}
        aria-label={ariaLabel}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(String(value));
            setEditing(false);
          }
        }}
      />
    );
  }

  const label = formatDisplay ? formatDisplay(value) : formatNok(value);
  return (
    <button
      type="button"
      className={`inline-cell-btn align-right ${className ?? ''}`}
      onClick={() => setEditing(true)}
      aria-label={`${ariaLabel}: ${label}. Klikk for å redigere`}
    >
      {label}
    </button>
  );
}

interface SelectOption {
  value: string;
  label: string;
  color?: string;
}

interface InlineSelectCellProps {
  value: string;
  options: SelectOption[];
  onCommit: (next: string) => void;
  ariaLabel: string;
}

export function InlineSelectCell({ value, options, onCommit, ariaLabel }: InlineSelectCellProps) {
  const [editing, setEditing] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (editing) {
      selectRef.current?.focus();
    }
  }, [editing]);

  const current = options.find((o) => o.value === value);

  if (editing) {
    return (
      <select
        ref={selectRef}
        className="select select-sm"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => {
          onCommit(e.target.value);
          setEditing(false);
        }}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false);
        }}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <button
      type="button"
      className="inline-cell-btn"
      onClick={() => setEditing(true)}
      aria-label={`${ariaLabel}: ${current?.label ?? 'Ingen'}. Klikk for å endre`}
    >
      {current?.color && <span className="cat-dot" style={{ backgroundColor: current.color }} />}
      <span style={{ fontSize: '0.84rem' }}>{current?.label ?? 'Ukategorisert'}</span>
    </button>
  );
}
