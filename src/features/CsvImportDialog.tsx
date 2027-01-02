import { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { ModalDialog } from '../components/ModalDialog';
import type { BudgetItem, Category, ItemKind } from '../lib/types';
import {
  buildTransactionCandidates,
  decodeCsvFile,
  parseCsvText,
  type CsvColumnMapping,
  type CsvDelimiter,
  type ImportedTransactionCandidate,
  type ParsedCsvData
} from '../lib/csv';
import { createId } from '../lib/ids';
import { formatNok } from '../lib/format';

interface CsvImportDialogProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  personId: string | null;
  month: string;
  categories: Category[];
  existingItems: BudgetItem[];
  onImport: (items: BudgetItem[]) => Promise<void>;
}

export function CsvImportDialog({
  open,
  onClose,
  userId,
  personId,
  month,
  categories,
  existingItems,
  onImport
}: CsvImportDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [delimiter, setDelimiter] = useState<CsvDelimiter | undefined>(undefined);
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    date: 0,
    description: 1,
    amount: 2,
    inAmount: -1,
    outAmount: -1
  });
  const [overrides, setOverrides] = useState<Record<string, { selected?: boolean; categoryId?: string | null; kind?: ItemKind }>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const parsed: ParsedCsvData | null = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseCsvText(rawText, delimiter);
  }, [rawText, delimiter]);

  const effectiveMapping = parsed ? (mapping.description >= parsed.headers.length ? parsed.mapping : mapping) : mapping;

  const candidates: ImportedTransactionCandidate[] = useMemo(() => {
    if (!parsed) return [];
    return buildTransactionCandidates(parsed, effectiveMapping, categories, existingItems, month).map((c) => {
      const ov = overrides[c.key];
      return {
        ...c,
        selected: ov?.selected ?? c.selected,
        categoryId: ov?.categoryId !== undefined ? ov.categoryId : c.categoryId,
        kind: ov?.kind ?? c.kind
      };
    });
  }, [parsed, effectiveMapping, categories, existingItems, month, overrides]);

  const selectedCandidates = candidates.filter((c) => c.selected);

  const resetAndClose = () => {
    setRawText('');
    setFileName('');
    setDelimiter(undefined);
    setOverrides({});
    setError(null);
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const text = await decodeCsvFile(file);
      const initial = parseCsvText(text);
      setFileName(file.name);
      setDelimiter(initial.delimiter);
      setMapping(initial.mapping);
      setOverrides({});
      setRawText(text);
    } catch {
      setError('Kunne ikke lese CSV-filen. Kontroller at filen er tekstbasert.');
    }
  };

  const handleConfirm = async () => {
    if (selectedCandidates.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const newItems: BudgetItem[] = selectedCandidates.map((c) => ({
        id: createId(),
        userId,
        kind: c.kind,
        name: c.name,
        categoryId: c.categoryId,
        personId,
        amount: c.amount,
        recurrence: 'one_time',
        month: c.month,
        endMonth: null,
        monthOverrides: {},
        note: `Importert fra bank-CSV (${c.date})`,
        updatedAt: now,
        deleted: false,
        dirty: 1
      }));
      await onImport(newItems);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunne ikke importere transaksjoner.');
    } finally {
      setBusy(false);
    }
  };

  const toggleAll = (checked: boolean) => {
    const next: typeof overrides = {};
    for (const c of candidates) {
      next[c.key] = { ...overrides[c.key], selected: checked };
    }
    setOverrides(next);
  };

  const activeCatsFor = (kind: ItemKind) => categories.filter((c) => !c.deleted && c.kind === kind);

  return (
    <ModalDialog
      open={open}
      onClose={resetAndClose}
      title="Importer banktransaksjoner (CSV)"
      wide
      footer={
        <>
          <button type="button" className="btn" onClick={resetAndClose} autoFocus>
            Avbryt
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={selectedCandidates.length === 0 || busy}
            onClick={() => void handleConfirm()}
          >
            Importer {selectedCandidates.length} transaksjon{selectedCandidates.length === 1 ? '' : 'er'}
          </button>
        </>
      }
    >
      {error && <div className="callout-error">{error}</div>}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="sr-only"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
          <Upload size={16} aria-hidden="true" />
          Velg CSV-fil
        </button>
        {fileName ? (
          <span className="badge badge-neutral">
            <FileSpreadsheet size={13} aria-hidden="true" />
            {fileName}
          </span>
        ) : (
          <span className="muted" style={{ fontSize: '0.84rem' }}>
            Støtter norske bankeksporter (UTF-8 og Windows-1252, semikolon eller komma).
          </span>
        )}
      </div>

      {!parsed && (
        <div className="field">
          <label className="field-label" htmlFor="csv-paste">
            Eller lim inn CSV-tekst direkte
          </label>
          <textarea
            id="csv-paste"
            className="input"
            rows={4}
            placeholder={'Dato;Beskrivelse;Beløp\n05.12.2026;REMA 1000;-489,50\n12.12.2026;Lønn;42500,00'}
            value={rawText}
            onChange={(e) => {
              const txt = e.target.value;
              setRawText(txt);
              if (txt.trim()) {
                const p = parseCsvText(txt, delimiter);
                setMapping(p.mapping);
                if (!delimiter) setDelimiter(p.delimiter);
              }
            }}
          />
        </div>
      )}

      {parsed && parsed.headers.length > 0 && (
        <>
          <div className="card" style={{ padding: 14, background: 'var(--surface-subtle)' }}>
            <div className="form-grid cols-3">
              <label className="field">
                <span className="field-label">Skilletegn</span>
                <select
                  className="select select-sm"
                  value={delimiter ?? parsed.delimiter}
                  onChange={(e) => {
                    const d = e.target.value as CsvDelimiter;
                    setDelimiter(d);
                    const next = parseCsvText(rawText, d);
                    setMapping(next.mapping);
                  }}
                >
                  <option value=";">Semikolon (;)</option>
                  <option value=",">Komma (,)</option>
                  <option value={'\t'}>Tabulator</option>
                </select>
              </label>

              <label className="field">
                <span className="field-label">Dato-kolonne</span>
                <select
                  className="select select-sm"
                  value={mapping.date}
                  onChange={(e) => setMapping({ ...mapping, date: Number(e.target.value) })}
                >
                  <option value={-1}>(Ingen – bruk valgt mnd)</option>
                  {parsed.headers.map((h, i) => (
                    <option key={i} value={i}>{h}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Beskrivelse-kolonne</span>
                <select
                  className="select select-sm"
                  value={mapping.description}
                  onChange={(e) => setMapping({ ...mapping, description: Number(e.target.value) })}
                >
                  {parsed.headers.map((h, i) => (
                    <option key={i} value={i}>{h}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Beløp-kolonne (samlet)</span>
                <select
                  className="select select-sm"
                  value={mapping.amount}
                  onChange={(e) => setMapping({ ...mapping, amount: Number(e.target.value) })}
                >
                  <option value={-1}>(Bruk Inn/Ut)</option>
                  {parsed.headers.map((h, i) => (
                    <option key={i} value={i}>{h}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Inn-kolonne (valgfritt)</span>
                <select
                  className="select select-sm"
                  value={mapping.inAmount}
                  onChange={(e) => setMapping({ ...mapping, inAmount: Number(e.target.value) })}
                >
                  <option value={-1}>(Ingen)</option>
                  {parsed.headers.map((h, i) => (
                    <option key={i} value={i}>{h}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Ut-kolonne (valgfritt)</span>
                <select
                  className="select select-sm"
                  value={mapping.outAmount}
                  onChange={(e) => setMapping({ ...mapping, outAmount: Number(e.target.value) })}
                >
                  <option value={-1}>(Ingen)</option>
                  {parsed.headers.map((h, i) => (
                    <option key={i} value={i}>{h}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="card-meta">
              Fant <strong>{candidates.length}</strong> rader ({candidates.filter((c) => c.isDuplicate).length} mulige duplikater).
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => toggleAll(true)}>Velg alle</button>
              <button type="button" className="btn btn-sm" onClick={() => toggleAll(false)}>Fjern alle</button>
            </div>
          </div>

          <div className="table-scroll" style={{ maxHeight: 300, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}><span className="sr-only">Velg</span></th>
                  <th>Dato</th>
                  <th>Beskrivelse</th>
                  <th>Kategori</th>
                  <th className="align-right">Beløp</th>
                </tr>
              </thead>
              <tbody>
                {candidates.slice(0, 200).map((c) => (
                  <tr key={c.key} className={c.isDuplicate ? 'is-skipped' : undefined}>
                    <td>
                      <input
                        type="checkbox"
                        checked={c.selected}
                        aria-label={`Importer ${c.name}`}
                        onChange={(e) =>
                          setOverrides((prev) => ({
                            ...prev,
                            [c.key]: { ...prev[c.key], selected: e.target.checked }
                          }))
                        }
                      />
                    </td>
                    <td className="text-mono" style={{ fontSize: '0.79rem', whiteSpace: 'nowrap' }}>{c.date}</td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span>{c.name}</span>
                        {c.isDuplicate && <span className="badge badge-onetime">Duplikat?</span>}
                      </div>
                    </td>
                    <td>
                      <select
                        className="select select-sm"
                        value={c.categoryId ?? ''}
                        aria-label={`Kategori for ${c.name}`}
                        onChange={(e) =>
                          setOverrides((prev) => ({
                            ...prev,
                            [c.key]: { ...prev[c.key], categoryId: e.target.value || null }
                          }))
                        }
                      >
                        {activeCatsFor(c.kind).map((cat) => (
                          <option key={cat.id} value={cat.id}>{cat.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className={`align-right text-mono ${c.kind === 'income' ? 'text-income' : 'text-expense'}`}>
                      {c.kind === 'income' ? '+' : '−'}{formatNok(c.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {candidates.length > 200 && (
            <p className="field-hint">Viser de første 200 radene. Alle {selectedCandidates.length} valgte importeres.</p>
          )}
        </>
      )}
    </ModalDialog>
  );
}
