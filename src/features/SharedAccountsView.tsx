import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users
} from 'lucide-react';
import type { Person, SharedAccount, SharedExpense, SplitType } from '../lib/types';
import {
  computeAllSharedAccountsSummary,
  computeExpenseSplit,
  computeOwnershipPercentages,
  formatSplitShortLabel
} from '../lib/sharedAccounts';
import { CATEGORY_COLOR_PALETTE } from '../lib/defaults';
import { formatNok, formatPercent, parseNorwegianNumber } from '../lib/format';
import { createId } from '../lib/ids';
import { InlineAmountCell, InlineTextCell } from '../components/InlineCells';
import { ModalDialog } from '../components/ModalDialog';

interface SharedAccountsViewProps {
  userId: string;
  people: Person[];
  sharedAccounts: SharedAccount[];
  sharedExpenses: SharedExpense[];
  versionBar?: ReactNode;
  readOnly?: boolean;
  onSavePerson: (person: Person) => Promise<void>;
  onDeletePerson: (person: Person) => Promise<void>;
  onSaveAccount: (account: SharedAccount) => Promise<void>;
  onDeleteAccount: (account: SharedAccount) => Promise<void>;
  onSaveExpense: (expense: SharedExpense) => Promise<void>;
  onDeleteExpense: (expense: SharedExpense) => Promise<void>;
  onLoadSampleShared: () => Promise<void>;
  onOpenPersonBudget: (personId: string) => void;
}

function formatMatrixCell(value: number): string {
  if (Math.abs(value) < 0.5) return '–';
  if (value < 0) return `(${formatNok(Math.abs(value))})`;
  return formatNok(value);
}

interface SplitRuleDialogProps {
  expense: SharedExpense | null;
  people: Person[];
  onClose: () => void;
  onSave: (updated: SharedExpense) => Promise<void>;
}

function SplitRuleDialog({ expense, people, onClose, onSave }: SplitRuleDialogProps) {
  const [groupLabel, setGroupLabel] = useState(expense?.groupLabel ?? '');
  const [splitType, setSplitType] = useState<SplitType>(expense?.splitType ?? 'even');
  const [amountText, setAmountText] = useState(String(expense?.amount ?? 0));
  const [participantIds, setParticipantIds] = useState<string[]>(
    expense?.participantIds && expense.participantIds.length > 0
      ? expense.participantIds
      : people.map((p) => p.id)
  );
  const [shares, setShares] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const p of people) {
      map[p.id] = String(expense?.splitShares?.[p.id] ?? 0);
    }
    return map;
  });
  const [note, setNote] = useState(expense?.note ?? '');

  if (!expense) return null;

  const toggleParticipant = (id: string) => {
    setParticipantIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const ownershipPct = computeOwnershipPercentages(people, participantIds);

  const percentSum = people.reduce((sum, p) => {
    const v = parseNorwegianNumber(shares[p.id] ?? '0') ?? 0;
    return sum + Math.max(0, v);
  }, 0);

  const absSum = people.reduce((sum, p) => {
    const v = parseNorwegianNumber(shares[p.id] ?? '0') ?? 0;
    return sum + v;
  }, 0);

  const handleSave = async () => {
    const numericShares: Record<string, number> = {};
    for (const p of people) {
      const val = parseNorwegianNumber(shares[p.id] ?? '0') ?? 0;
      numericShares[p.id] = splitType === 'percentage' ? Math.max(0, val) : val;
    }

    const finalAmount =
      splitType === 'absolute'
        ? absSum
        : Math.max(0, parseNorwegianNumber(amountText) ?? expense.amount);

    const resolvedParticipants =
      splitType === 'even' || splitType === 'ownership'
        ? participantIds.length > 0
          ? participantIds
          : people.map((p) => p.id)
        : [];

    await onSave({
      ...expense,
      groupLabel: groupLabel.trim(),
      splitType,
      amount: finalAmount,
      participantIds: resolvedParticipants,
      splitShares: numericShares,
      note: note.trim()
    });
    onClose();
  };

  return (
    <ModalDialog
      open={Boolean(expense)}
      onClose={onClose}
      title={`Fordeling: ${expense.name}`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} autoFocus>
            Avbryt
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleSave()}>
            Lagre fordeling
          </button>
        </>
      }
    >
      <div className="form-grid">
        <label className="field">
          <span className="field-label">Gruppe / seksjon i tabell</span>
          <input
            type="text"
            className="input"
            placeholder="F.eks. Deles på eierandel, Likedeling, Kun BE"
            value={groupLabel}
            onChange={(e) => setGroupLabel(e.target.value)}
          />
        </label>

        {splitType !== 'absolute' ? (
          <label className="field">
            <span className="field-label">Totalbeløp per mnd (kr)</span>
            <input
              type="text"
              inputMode="decimal"
              className="input text-mono"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
          </label>
        ) : (
          <div className="field">
            <span className="field-label">Beregnet sum (kr)</span>
            <div className="input text-mono" style={{ display: 'flex', alignItems: 'center', background: 'var(--surface-subtle)' }}>
              {formatNok(absSum, { decimals: absSum % 1 !== 0 })}
            </div>
          </div>
        )}
      </div>

      <div className="field">
        <span className="field-label">Fordelingstype</span>
        <div className="segmented" role="group" aria-label="Velg fordelingstype" style={{ flexWrap: 'wrap' }}>
          {(
            [
              ['even', 'Likedeling'],
              ['ownership', 'Eierandel'],
              ['percentage', 'Prosent (%)'],
              ['absolute', 'Faste beløp']
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={splitType === val}
              onClick={() => {
                if (val === splitType) return;
                if (val === 'absolute' && splitType !== 'absolute') {
                  const preview = computeExpenseSplit(
                    {
                      ...expense,
                      splitType,
                      amount: Math.max(0, parseNorwegianNumber(amountText) ?? expense.amount),
                      participantIds,
                      splitShares: Object.fromEntries(
                        people.map((p) => [p.id, parseNorwegianNumber(shares[p.id] ?? '0') ?? 0])
                      )
                    },
                    people
                  );
                  const nextShares: Record<string, string> = {};
                  for (const p of people) {
                    const v = preview.perPerson[p.id] ?? 0;
                    nextShares[p.id] = String(Math.round(v * 100) / 100);
                  }
                  setShares(nextShares);
                } else if (val === 'percentage' && splitType !== 'percentage') {
                  const preview = computeExpenseSplit(
                    {
                      ...expense,
                      splitType,
                      amount: parseNorwegianNumber(amountText) ?? expense.amount,
                      participantIds,
                      splitShares: Object.fromEntries(
                        people.map((p) => [p.id, parseNorwegianNumber(shares[p.id] ?? '0') ?? 0])
                      )
                    },
                    people
                  );
                  const nextShares: Record<string, string> = {};
                  for (const p of people) {
                    const pct = preview.percentages[p.id] ?? 0;
                    nextShares[p.id] = String(Math.round(pct * 10) / 10);
                  }
                  setShares(nextShares);
                }
                setSplitType(val);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {(splitType === 'even' || splitType === 'ownership') && (
        <div className="field">
          <span className="field-label">Hvem deler utgiften?</span>
          <div className="person-check-list">
            {people.map((p) => {
              const checked = participantIds.includes(p.id);
              const pct =
                splitType === 'ownership'
                  ? ownershipPct[p.id] ?? 0
                  : checked
                    ? 100 / Math.max(1, participantIds.length)
                    : 0;
              return (
                <label key={p.id} className="person-check-row">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(p.id)}
                    />
                    <span className="cat-dot" style={{ backgroundColor: p.color }} />
                    <strong>{p.name}</strong>
                    {splitType === 'ownership' && (
                      <span className="muted" style={{ fontSize: '0.78rem' }}>
                        (vekt {p.ownershipShare})
                      </span>
                    )}
                  </span>
                  <span className="text-mono muted">{formatPercent(pct, 1)}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {splitType === 'percentage' && (
        <div className="field">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="field-label">Prosent / vekt per person</span>
            <span className={`badge ${Math.abs(percentSum - 100) < 0.05 ? 'badge-income' : 'badge-onetime'}`}>
              Sum: {Math.round(percentSum * 10) / 10} %
            </span>
          </div>
          <div className="form-grid cols-3">
            {people.map((p) => (
              <label key={p.id} className="field">
                <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="cat-dot" style={{ backgroundColor: p.color }} />
                  {p.name} (%)
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="input text-mono"
                  value={shares[p.id] ?? '0'}
                  onChange={(e) => setShares((prev) => ({ ...prev, [p.id]: e.target.value }))}
                />
              </label>
            ))}
          </div>
          {Math.abs(percentSum - 100) >= 0.05 && percentSum > 0 && (
            <span className="field-hint">Andelene normaliseres automatisk mot summen ({Math.round(percentSum)} %).</span>
          )}
        </div>
      )}

      {splitType === 'absolute' && (
        <div className="field">
          <span className="field-label">Beløp per person (kan være negativt for avregning/skattefordel)</span>
          <div className="form-grid cols-3">
            {people.map((p) => (
              <label key={p.id} className="field">
                <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="cat-dot" style={{ backgroundColor: p.color }} />
                  {p.name} (kr)
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="input text-mono"
                  value={shares[p.id] ?? '0'}
                  onChange={(e) => setShares((prev) => ({ ...prev, [p.id]: e.target.value }))}
                />
              </label>
            ))}
          </div>
        </div>
      )}

      <label className="field">
        <span className="field-label">Notat (valgfritt)</span>
        <input
          type="text"
          className="input"
          placeholder="F.eks. forfallsdato eller kommentar"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
    </ModalDialog>
  );
}

interface QuickAddSharedExpenseRowProps {
  accountId: string;
  userId: string;
  people: Person[];
  nextSortOrder: number;
  existingGroups: string[];
  onAdd: (expense: SharedExpense) => Promise<void>;
}

function QuickAddSharedExpenseRow({
  accountId,
  userId,
  people,
  nextSortOrder,
  existingGroups,
  onAdd
}: QuickAddSharedExpenseRowProps) {
  const [name, setName] = useState('');
  const [preset, setPreset] = useState<string>('even-all');
  const [amountText, setAmountText] = useState('');

  const handleAdd = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const rawAmount = parseNorwegianNumber(amountText) ?? 0;
    const now = new Date().toISOString();

    let splitType: SplitType = 'even';
    let groupLabel = existingGroups[0] ?? 'Likedeling';
    let participantIds: string[] = [];
    let splitShares: Record<string, number> = {};
    let amount = Math.max(0, rawAmount);

    if (preset === 'even-all') {
      splitType = 'even';
      groupLabel = 'Likedeling';
      participantIds = people.map((p) => p.id);
    } else if (preset === 'even-first2' && people.length >= 2) {
      splitType = 'even';
      groupLabel = 'Likedeling';
      participantIds = [people[0].id, people[1].id];
    } else if (preset === 'ownership') {
      splitType = 'ownership';
      groupLabel = 'Deles på eierandel';
      participantIds = people.map((p) => p.id);
    } else if (preset === 'absolute') {
      splitType = 'absolute';
      groupLabel = 'Faste beløp';
      amount = rawAmount;
      if (people[0]) splitShares[people[0].id] = rawAmount;
    } else if (preset.startsWith('only:')) {
      const targetId = preset.slice(5);
      const targetPerson = people.find((p) => p.id === targetId);
      splitType = 'even';
      groupLabel = targetPerson ? `Kun ${targetPerson.name}` : 'Egen post';
      participantIds = [targetId];
    }

    await onAdd({
      id: createId(),
      userId,
      accountId,
      name: trimmed,
      groupLabel,
      amount,
      splitType,
      participantIds,
      splitShares,
      note: '',
      sortOrder: nextSortOrder,
      updatedAt: now,
      deleted: false,
      dirty: 1
    });

    setName('');
    setAmountText('');
  };

  return (
    <tr className="quick-add-row">
      <td>
        <input
          type="text"
          className="input input-sm"
          placeholder="Ny fellesutgift…"
          aria-label="Navn på ny fellesutgift"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAdd();
            }
          }}
        />
      </td>
      <td>
        <select
          className="select select-sm"
          aria-label="Fordelingsregel for ny fellesutgift"
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
        >
          <option value="even-all">Likedeling (alle)</option>
          {people.length > 2 && (
            <option value="even-first2">
              Likedeling ({people[0].name} &amp; {people[1].name})
            </option>
          )}
          <option value="ownership">Eierandel</option>
          <option value="absolute">Faste beløp</option>
          {people.map((p) => (
            <option key={p.id} value={`only:${p.id}`}>
              Kun {p.name}
            </option>
          ))}
        </select>
      </td>
      <td className="align-right">
        <input
          type="text"
          inputMode="decimal"
          className="input input-sm text-mono"
          style={{ textAlign: 'right', maxWidth: 112, marginLeft: 'auto' }}
          placeholder="0"
          aria-label="Beløp for ny fellesutgift"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAdd();
            }
          }}
        />
      </td>
      {people.map((p) => (
        <td key={p.id} className="align-right muted" style={{ fontSize: '0.78rem' }}>
          –
        </td>
      ))}
      <td className="align-right">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!name.trim()}
          onClick={() => void handleAdd()}
        >
          <Plus size={14} aria-hidden="true" />
          Legg til
        </button>
      </td>
    </tr>
  );
}

export function SharedAccountsView({
  userId,
  people,
  sharedAccounts,
  sharedExpenses,
  versionBar,
  readOnly = false,
  onSavePerson,
  onDeletePerson,
  onSaveAccount,
  onDeleteAccount,
  onSaveExpense,
  onDeleteExpense,
  onLoadSampleShared,
  onOpenPersonBudget
}: SharedAccountsViewProps) {
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [newAccountOpen, setNewAccountOpen] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountDesc, setNewAccountDesc] = useState('');
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonShare, setNewPersonShare] = useState('1');

  const summary = useMemo(
    () => computeAllSharedAccountsSummary(sharedAccounts, sharedExpenses, people),
    [sharedAccounts, sharedExpenses, people]
  );

  const ownershipPctAll = useMemo(() => computeOwnershipPercentages(people), [people]);
  const editingExpense = useMemo(
    () => (editingExpenseId ? sharedExpenses.find((e) => e.id === editingExpenseId) ?? null : null),
    [editingExpenseId, sharedExpenses]
  );

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAccountName.trim();
    if (!trimmed) return;
    await onSaveAccount({
      id: createId(),
      userId,
      name: trimmed,
      description: newAccountDesc.trim(),
      sortOrder: sharedAccounts.length,
      updatedAt: new Date().toISOString(),
      deleted: false,
      dirty: 1
    });
    setNewAccountName('');
    setNewAccountDesc('');
    setNewAccountOpen(false);
  };

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    const weight = Math.max(0, parseNorwegianNumber(newPersonShare) ?? 0);
    await onSavePerson({
      id: createId(),
      userId,
      name: trimmed,
      ownershipShare: weight,
      color: CATEGORY_COLOR_PALETTE[people.length % CATEGORY_COLOR_PALETTE.length],
      includedSharedAccountIds: sharedAccounts.map((a) => a.id),
      sortOrder: people.length,
      updatedAt: new Date().toISOString(),
      deleted: false,
      dirty: 1
    });
    setNewPersonName('');
    setNewPersonShare('1');
  };

  const handleUpdateAbsoluteShare = async (expense: SharedExpense, personId: string, nextVal: number) => {
    const nextShares = { ...(expense.splitShares ?? {}), [personId]: nextVal };
    const newTotal = people.reduce((sum, p) => sum + (Number(nextShares[p.id] ?? 0) || 0), 0);
    await onSaveExpense({
      ...expense,
      splitShares: nextShares,
      amount: newTotal
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Felles kontoer</h1>
          <p className="page-subtitle">
            Grupper faste utgifter på felleskontoer og fordel etter eierandel, likedeling, prosent eller faste beløp.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={readOnly}
            onClick={() => setNewAccountOpen(true)}
          >
            <Plus size={16} aria-hidden="true" />
            Ny felleskonto
          </button>
        </div>
      </div>

      {versionBar}

      {sharedAccounts.length === 0 && !readOnly && (
        <div className="banner">
          <div>
            <strong>Ingen felleskontoer ennå?</strong> Last inn eksempeloppsettet med <strong>FELLES BOLIG</strong> og{' '}
            <strong>FELLES BK</strong> fordelt på BE, KL og AME.
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void onLoadSampleShared()}>
            <Sparkles size={14} aria-hidden="true" />
            Last inn eksempeloppsett
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Sum felles / mnd</span>
          <span className="kpi-value">{formatNok(summary.grandTotal)}</span>
          <span className="kpi-foot">{summary.accounts.length} felleskonto{summary.accounts.length === 1 ? '' : 'er'}</span>
        </div>
        {people.map((person) => {
          const totalForPerson = summary.grandPerPerson[person.id] ?? 0;
          const parts = summary.accounts
            .map((a) => ({ name: a.account.name, val: a.perPerson[person.id] ?? 0 }))
            .filter((x) => Math.abs(x.val) >= 0.5);
          return (
            <div key={person.id} className="kpi-card">
              <span className="kpi-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="cat-dot" style={{ backgroundColor: person.color }} />
                  {person.name}
                </span>
                <button
                  type="button"
                  className="btn-inline-link"
                  onClick={() => onOpenPersonBudget(person.id)}
                  title={`Åpne personlig budsjett for ${person.name}`}
                >
                  Budsjett <ArrowRight size={12} aria-hidden="true" />
                </button>
              </span>
              <span className="kpi-value income">{formatNok(totalForPerson)}</span>
              <span className="kpi-foot">
                {parts.length > 0
                  ? parts.map((x) => `${x.name}: ${formatNok(x.val)}`).join(' · ')
                  : 'Ingen fellesutgifter'}
              </span>
            </div>
          );
        })}
      </div>

      {/* People & Ownership Management */}
      <details className="grunkr-details" open={people.length < 2}>
        <summary>
          <span className="summary-label">
            <ChevronRight className="summary-chevron" aria-hidden="true" />
            <Users size={16} aria-hidden="true" />
            Personer &amp; eierandeler
          </span>
          <span className="badge badge-neutral">{people.length} personer</span>
        </summary>
        <div className={`details-inner ${readOnly ? 'readonly-zone' : ''}`} style={{ paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="card-meta">
            Eierandel er vekter (f.eks. <strong>4</strong>, <strong>2</strong>, <strong>3</strong> → 44,4 % / 22,2 % / 33,3 %).
            {readOnly ? ' Arkivert versjon — skrivebeskyttet.' : ' Klikk på navn eller eierandel for å redigere.'}
          </p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th className="align-right">Eierandel (vekt)</th>
                  <th className="align-right">Normalisert %</th>
                  <th className="align-right" style={{ width: 90 }}>Slett</th>
                </tr>
              </thead>
              <tbody>
                {people.map((person) => (
                  <tr key={person.id}>
                    <td>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span className="cat-dot" style={{ backgroundColor: person.color }} />
                        <InlineTextCell
                          value={person.name}
                          ariaLabel={`Navn for person ${person.name}`}
                          onCommit={(next) => {
                            if (!readOnly) void onSavePerson({ ...person, name: next });
                          }}
                        />
                      </div>
                    </td>
                    <td className="align-right">
                      <InlineAmountCell
                        value={person.ownershipShare}
                        ariaLabel={`Eierandel for ${person.name}`}
                        formatDisplay={(v) => String(v)}
                        onCommit={(next) => {
                          if (!readOnly) void onSavePerson({ ...person, ownershipShare: Math.max(0, next) });
                        }}
                      />
                    </td>
                    <td className="align-right text-mono muted">
                      {formatPercent(ownershipPctAll[person.id] ?? 0, 1)}
                    </td>
                    <td className="align-right">
                      <button
                        type="button"
                        className="btn-icon danger"
                        disabled={readOnly || people.length <= 1}
                        title={people.length <= 1 ? 'Kan ikke slette siste person' : `Slett ${person.name}`}
                        aria-label={`Slett person ${person.name}`}
                        onClick={() => void onDeletePerson(person)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!readOnly && (
            <form onSubmit={(e) => void handleCreatePerson(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label className="field" style={{ flex: '1 1 180px' }}>
                <span className="field-label">Ny person</span>
                <input
                  type="text"
                  className="input input-sm"
                  placeholder="F.eks. AME eller Ola"
                  value={newPersonName}
                  onChange={(e) => setNewPersonName(e.target.value)}
                />
              </label>
              <label className="field" style={{ width: 130 }}>
                <span className="field-label">Eierandel (vekt)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="input input-sm text-mono"
                  value={newPersonShare}
                  onChange={(e) => setNewPersonShare(e.target.value)}
                />
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!newPersonName.trim()}>
                <Plus size={14} aria-hidden="true" />
                Legg til person
              </button>
            </form>
          )}
        </div>
      </details>

      {/* Account Matrix Cards */}
      {summary.accounts.map((accSummary) => {
        const { account, groups } = accSummary;
        const nextSort =
          sharedExpenses
            .filter((e) => e.accountId === account.id)
            .reduce((max, e) => Math.max(max, e.sortOrder), 0) + 1;

        return (
          <section key={account.id} className="card-flush" aria-label={account.name}>
            <div className="card-head-padded">
              <div className={readOnly ? 'readonly-zone' : undefined}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <InlineTextCell
                    value={account.name}
                    ariaLabel={`Navn på felleskonto ${account.name}`}
                    className="account-title-btn"
                    onCommit={(next) => {
                      if (!readOnly) void onSaveAccount({ ...account, name: next });
                    }}
                  />
                </div>
                <p className="card-meta">
                  {readOnly
                    ? account.description || 'Arkivert versjon — skrivebeskyttet historikk.'
                    : account.description || 'Klikk på navn, beløp eller fordelingsmerke for å redigere.'}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="text-mono" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                  {formatNok(accSummary.total)}
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    className="btn-icon danger"
                    title={`Slett ${account.name}`}
                    aria-label={`Slett felleskonto ${account.name}`}
                    onClick={() => void onDeleteAccount(account)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <div className={`table-scroll ${readOnly ? 'readonly-zone' : ''}`}>
              <table className="data-table shared-matrix-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 190 }}>Post</th>
                    <th style={{ minWidth: 130 }}>Deling</th>
                    <th className="align-right" style={{ minWidth: 108 }}>Total</th>
                    {people.map((p) => (
                      <th key={p.id} className="align-right" style={{ minWidth: 96 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, justifyContent: 'flex-end' }}>
                          <span className="cat-dot" style={{ backgroundColor: p.color }} />
                          {p.name}
                        </span>
                      </th>
                    ))}
                    <th className="align-right" style={{ width: 82 }}>Endre</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group) => (
                    <GroupRows
                      key={group.label || '__default__'}
                      group={group}
                      people={people}
                      onEditName={(exp, name) => {
                        if (!readOnly) void onSaveExpense({ ...exp, name });
                      }}
                      onEditTotal={(exp, amount) => {
                        if (!readOnly) void onSaveExpense({ ...exp, amount });
                      }}
                      onEditAbsolute={(exp, personId, val) => {
                        if (!readOnly) void handleUpdateAbsoluteShare(exp, personId, val);
                      }}
                      onOpenRule={(exp) => {
                        if (!readOnly) setEditingExpenseId(exp.id);
                      }}
                      onDelete={(exp) => {
                        if (!readOnly) void onDeleteExpense(exp);
                      }}
                    />
                  ))}

                  {/* Account Subtotal Row */}
                  <tr className="matrix-subtotal-row">
                    <td colSpan={2}>
                      <strong>SUM {account.name}</strong>
                    </td>
                    <td className="align-right text-mono">
                      <strong>{formatNok(accSummary.total)}</strong>
                    </td>
                    {people.map((p) => (
                      <td key={p.id} className="align-right text-mono">
                        <strong>{formatMatrixCell(accSummary.perPerson[p.id] ?? 0)}</strong>
                      </td>
                    ))}
                    <td />
                  </tr>

                  {!readOnly && (
                    <QuickAddSharedExpenseRow
                      accountId={account.id}
                      userId={userId}
                      people={people}
                      nextSortOrder={nextSort}
                      existingGroups={groups.map((g) => g.label).filter(Boolean)}
                      onAdd={onSaveExpense}
                    />
                  )}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      {/* Grand Total Summary Matrix */}
      {summary.accounts.length >= 2 && (
        <section className="card-flush" aria-label="Sum felles">
          <div className="card-head-padded">
            <h2 className="card-title">Samlet oversikt (Sum felles)</h2>
            <span className="card-meta">Månedlig bidrag per person per konto</span>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Felleskonto</th>
                  <th className="align-right">Total</th>
                  {people.map((p) => (
                    <th key={p.id} className="align-right">{p.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.accounts.map((acc) => (
                  <tr key={acc.account.id}>
                    <td><strong>{acc.account.name}</strong></td>
                    <td className="align-right text-mono">{formatNok(acc.total)}</td>
                    {people.map((p) => (
                      <td key={p.id} className="align-right text-mono">
                        {formatMatrixCell(acc.perPerson[p.id] ?? 0)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="matrix-grand-total-row">
                  <td><strong>Sum felles</strong></td>
                  <td className="align-right text-mono"><strong>{formatNok(summary.grandTotal)}</strong></td>
                  {people.map((p) => (
                    <td key={p.id} className="align-right text-mono text-income">
                      <strong>{formatMatrixCell(summary.grandPerPerson[p.id] ?? 0)}</strong>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* New Account Dialog */}
      <ModalDialog
        open={newAccountOpen}
        onClose={() => setNewAccountOpen(false)}
        title="Ny felleskonto"
        footer={
          <>
            <button type="button" className="btn" onClick={() => setNewAccountOpen(false)} autoFocus>
              Avbryt
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!newAccountName.trim()}
              onClick={(e) => void handleCreateAccount(e)}
            >
              Opprett felleskonto
            </button>
          </>
        }
      >
        <form onSubmit={(e) => void handleCreateAccount(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="field">
            <span className="field-label">Navn på felleskonto</span>
            <input
              type="text"
              className="input"
              placeholder="F.eks. FELLES BOLIG"
              value={newAccountName}
              onChange={(e) => setNewAccountName(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Beskrivelse (valgfritt)</span>
            <input
              type="text"
              className="input"
              placeholder="F.eks. Felles boligutgifter og buffer"
              value={newAccountDesc}
              onChange={(e) => setNewAccountDesc(e.target.value)}
            />
          </label>
        </form>
      </ModalDialog>

      {/* Split Rule Dialog */}
      <SplitRuleDialog
        key={readOnly ? 'readonly' : editingExpense?.id ?? 'none'}
        expense={readOnly ? null : editingExpense}
        people={people}
        onClose={() => setEditingExpenseId(null)}
        onSave={onSaveExpense}
      />
    </>
  );
}

function GroupRows({
  group,
  people,
  onEditName,
  onEditTotal,
  onEditAbsolute,
  onOpenRule,
  onDelete
}: {
  group: ReturnType<typeof computeAllSharedAccountsSummary>['accounts'][number]['groups'][number];
  people: Person[];
  onEditName: (exp: SharedExpense, name: string) => void;
  onEditTotal: (exp: SharedExpense, amount: number) => void;
  onEditAbsolute: (exp: SharedExpense, personId: string, val: number) => void;
  onOpenRule: (exp: SharedExpense) => void;
  onDelete: (exp: SharedExpense) => void;
}) {
  return (
    <>
      {group.label && (
        <tr className="matrix-group-row">
          <td colSpan={2}>
            <span className="matrix-group-label">{group.label}</span>
          </td>
          <td className="align-right text-mono muted" style={{ fontSize: '0.75rem' }}>
            {group.headerPercentages ? '100 %' : ''}
          </td>
          {people.map((p) => (
            <td key={p.id} className="align-right text-mono muted" style={{ fontSize: '0.75rem' }}>
              {group.headerPercentages ? `${Math.round(group.headerPercentages[p.id] ?? 0)} %` : ''}
            </td>
          ))}
          <td />
        </tr>
      )}

      {group.expenses.map((row) => {
        const exp = row.expense;
        const isAbs = exp.splitType === 'absolute';
        return (
          <tr key={exp.id}>
            <td>
              <InlineTextCell
                value={exp.name}
                ariaLabel={`Navn for fellesutgift ${exp.name}`}
                onCommit={(next) => onEditName(exp, next)}
              />
            </td>
            <td>
              <button
                type="button"
                className="badge badge-btn badge-neutral"
                onClick={() => onOpenRule(exp)}
                title="Klikk for å endre fordelingsregel"
              >
                {formatSplitShortLabel(exp, people)}
              </button>
            </td>
            <td className="align-right">
              {isAbs ? (
                <span className={`text-mono ${row.total < 0 ? 'text-income' : ''}`} style={{ fontWeight: 600 }}>
                  {formatMatrixCell(row.total)}
                </span>
              ) : (
                <InlineAmountCell
                  value={exp.amount}
                  ariaLabel={`Totalbeløp for ${exp.name}`}
                  formatDisplay={formatMatrixCell}
                  onCommit={(next) => onEditTotal(exp, next)}
                />
              )}
            </td>
            {people.map((p) => {
              const share = row.perPerson[p.id] ?? 0;
              if (isAbs) {
                return (
                  <td key={p.id} className="align-right">
                    <InlineAmountCell
                      value={share}
                      allowNegative
                      ariaLabel={`${p.name} beløp for ${exp.name}`}
                      className={share < 0 ? 'text-income' : undefined}
                      formatDisplay={(val) =>
                        Math.abs(val) < 0.01 ? '–' : val < 0 ? `(${formatNok(Math.abs(val))})` : formatNok(val)
                      }
                      onCommit={(next) => onEditAbsolute(exp, p.id, next)}
                    />
                  </td>
                );
              }
              return (
                <td
                  key={p.id}
                  className={`align-right text-mono ${Math.abs(share) < 0.5 ? 'muted' : ''}`}
                >
                  {formatMatrixCell(share)}
                </td>
              );
            })}
            <td className="align-right">
              <div className="row-actions">
                <button
                  type="button"
                  className="btn-icon"
                  title="Rediger fordeling"
                  aria-label={`Rediger fordeling for ${exp.name}`}
                  onClick={() => onOpenRule(exp)}
                >
                  <SlidersHorizontal size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn-icon danger"
                  title="Slett utgift"
                  aria-label={`Slett fellesutgift ${exp.name}`}
                  onClick={() => onDelete(exp)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}
