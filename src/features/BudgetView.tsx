import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react';
import type { BudgetItem, Category, ItemKind, Recurrence } from '../lib/types';
import { computeMonthlySummary, computeMonthlyTrend, resolveItemsForMonth } from '../lib/budget';
import { currentMonth, formatMonthLabel, formatNok, formatPercent, parseNorwegianNumber, shiftMonth } from '../lib/format';
import { createId } from '../lib/ids';
import { InlineAmountCell, InlineSelectCell, InlineTextCell } from '../components/InlineCells';
import { CategoryBarChart, MonthlyTrendChart } from '../components/SvgCharts';
import { CsvImportDialog } from './CsvImportDialog';

interface BudgetViewProps {
  userId: string;
  month: string;
  onMonthChange: (next: string) => void;
  categories: Category[];
  items: BudgetItem[];
  onSaveItem: (item: BudgetItem) => Promise<void>;
  onBulkImport: (items: BudgetItem[]) => Promise<void>;
  onDeleteItem: (item: BudgetItem) => Promise<void>;
  onLoadSample: () => Promise<void>;
}

interface QuickAddRowProps {
  kind: ItemKind;
  userId: string;
  month: string;
  categories: Category[];
  onAdd: (item: BudgetItem) => Promise<void>;
}

function QuickAddRow({ kind, userId, month, categories, onAdd }: QuickAddRowProps) {
  const kindCats = categories.filter((c) => !c.deleted && c.kind === kind);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<string>(kindCats[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [recurrence, setRecurrence] = useState<Recurrence>(kind === 'income' ? 'recurring' : 'recurring');

  const submit = async () => {
    const trimmed = name.trim();
    const num = parseNorwegianNumber(amount);
    if (!trimmed || num === null || num < 0) return;
    const resolvedCatId =
      kindCats.some((c) => c.id === categoryId) ? categoryId : (kindCats[0]?.id ?? null);

    await onAdd({
      id: createId(),
      userId,
      kind,
      name: trimmed,
      categoryId: resolvedCatId || null,
      amount: num,
      recurrence,
      month,
      endMonth: null,
      monthOverrides: {},
      note: '',
      updatedAt: new Date().toISOString(),
      deleted: false,
      dirty: 1
    });

    setName('');
    setAmount('');
  };

  return (
    <tr className="quick-add-row">
      <td>
        <input
          type="text"
          className="input input-sm"
          placeholder={kind === 'income' ? 'Ny inntekt (f.eks. Bonus)' : 'Ny utgift (f.eks. Strøm)'}
          aria-label={kind === 'income' ? 'Navn på ny inntekt' : 'Navn på ny utgift'}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void submit();
            }
          }}
        />
      </td>
      <td>
        <select
          className="select select-sm"
          aria-label={kind === 'income' ? 'Kategori for ny inntekt' : 'Kategori for ny utgift'}
          value={kindCats.some((c) => c.id === categoryId) ? categoryId : (kindCats[0]?.id ?? '')}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          {kindCats.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </td>
      <td>
        <select
          className="select select-sm"
          aria-label={kind === 'income' ? 'Type for ny inntekt' : 'Type for ny utgift'}
          value={recurrence}
          onChange={(e) => setRecurrence(e.target.value as Recurrence)}
        >
          <option value="recurring">Fast</option>
          <option value="one_time">Engangs</option>
        </select>
      </td>
      <td className="align-right">
        <input
          type="text"
          inputMode="decimal"
          className="input input-sm text-mono"
          style={{ textAlign: 'right', maxWidth: 120, marginLeft: 'auto' }}
          placeholder="0"
          aria-label={kind === 'income' ? 'Beløp for ny inntekt' : 'Beløp for ny utgift'}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void submit();
            }
          }}
        />
      </td>
      <td className="align-right">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!name.trim() || parseNorwegianNumber(amount) === null}
          onClick={() => void submit()}
          aria-label={kind === 'income' ? 'Legg til inntekt' : 'Legg til utgift'}
        >
          <Plus size={14} aria-hidden="true" />
          Legg til
        </button>
      </td>
    </tr>
  );
}

export function BudgetView({
  userId,
  month,
  onMonthChange,
  categories,
  items,
  onSaveItem,
  onBulkImport,
  onDeleteItem,
  onLoadSample
}: BudgetViewProps) {
  const [recurrenceFilter, setRecurrenceFilter] = useState<'all' | Recurrence>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [csvOpen, setCsvOpen] = useState(false);
  const [editOnlyThisMonth, setEditOnlyThisMonth] = useState(false);

  const summary = useMemo(() => computeMonthlySummary(items, categories, month), [items, categories, month]);
  const trend = useMemo(() => computeMonthlyTrend(items, month, 6), [items, month]);

  const resolvedAll = useMemo(
    () => resolveItemsForMonth(items, month, { includeSkipped: true }),
    [items, month]
  );

  const filterEntry = (entry: (typeof resolvedAll)[number]): boolean => {
    if (recurrenceFilter !== 'all' && entry.item.recurrence !== recurrenceFilter) return false;
    if (categoryFilter !== 'all' && entry.item.categoryId !== categoryFilter) return false;
    if (query.trim() && !entry.item.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
    return true;
  };

  const incomeRows = useMemo(
    () =>
      resolvedAll
        .filter((r) => r.item.kind === 'income' && filterEntry(r))
        .sort((a, b) => a.item.name.localeCompare(b.item.name, 'nb')),
    [resolvedAll, recurrenceFilter, categoryFilter, query]
  );

  const expenseRows = useMemo(
    () =>
      resolvedAll
        .filter((r) => r.item.kind === 'expense' && filterEntry(r))
        .sort((a, b) => b.effectiveAmount - a.effectiveAmount || a.item.name.localeCompare(b.item.name, 'nb')),
    [resolvedAll, recurrenceFilter, categoryFilter, query]
  );

  const thisMonth = currentMonth();
  const hasAnyItems = items.length > 0;

  const updateItemField = async (item: BudgetItem, patch: Partial<BudgetItem>) => {
    await onSaveItem({ ...item, ...patch });
  };

  const updateAmountForMonth = async (item: BudgetItem, nextAmount: number, onlyThisMonth: boolean) => {
    if (item.recurrence === 'recurring' && onlyThisMonth) {
      const nextOverrides = {
        ...item.monthOverrides,
        [month]: { ...(item.monthOverrides?.[month] ?? {}), amount: nextAmount, skipped: false }
      };
      await updateItemField(item, { monthOverrides: nextOverrides });
    } else {
      await updateItemField(item, { amount: nextAmount });
    }
  };

  const toggleSkipMonth = async (item: BudgetItem, currentlySkipped: boolean) => {
    const nextOverrides = { ...(item.monthOverrides ?? {}) };
    if (currentlySkipped) {
      const cur = nextOverrides[month];
      if (cur) {
        delete cur.skipped;
        if (cur.amount === undefined) delete nextOverrides[month];
      }
    } else {
      nextOverrides[month] = { ...(nextOverrides[month] ?? {}), skipped: true };
    }
    await updateItemField(item, { monthOverrides: nextOverrides });
  };

  const clearMonthOverride = async (item: BudgetItem) => {
    const nextOverrides = { ...(item.monthOverrides ?? {}) };
    delete nextOverrides[month];
    await updateItemField(item, { monthOverrides: nextOverrides });
  };

  const toggleRecurrence = async (item: BudgetItem) => {
    if (item.recurrence === 'recurring') {
      await updateItemField(item, { recurrence: 'one_time', month, endMonth: null, monthOverrides: {} });
    } else {
      await updateItemField(item, { recurrence: 'recurring', endMonth: null });
    }
  };

  const renderSection = (
    kind: ItemKind,
    title: string,
    rows: typeof incomeRows,
    totalAmount: number
  ) => {
    const catOptions = categories
      .filter((c) => !c.deleted && c.kind === kind)
      .map((c) => ({ value: c.id, label: c.name, color: c.color }));

    return (
      <section className="card-flush" aria-label={title}>
        <div className="card-head-padded">
          <div>
            <h2 className="card-title">{title}</h2>
            <p className="card-meta">Klikk på navn, kategori, type eller beløp for å redigere rett i tabellen.</p>
          </div>
          <span
            className={`text-mono ${kind === 'income' ? 'text-income' : 'text-expense'}`}
            style={{ fontWeight: 700, fontSize: '1rem' }}
          >
            {formatNok(totalAmount)}
          </span>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ minWidth: 190 }}>Post</th>
                <th style={{ minWidth: 150 }}>Kategori</th>
                <th style={{ minWidth: 120 }}>Type</th>
                <th className="align-right" style={{ minWidth: 130 }}>Beløp</th>
                <th className="align-right" style={{ width: 112 }}>Handlinger</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, effectiveAmount, isOverridden, isSkipped }) => (
                <tr key={item.id} className={isSkipped ? 'is-skipped' : undefined}>
                  <td>
                    <InlineTextCell
                      value={item.name}
                      ariaLabel={`Navn for ${item.name}`}
                      onCommit={(next) => void updateItemField(item, { name: next })}
                    />
                  </td>
                  <td>
                    <InlineSelectCell
                      value={item.categoryId ?? ''}
                      options={catOptions}
                      ariaLabel={`Kategori for ${item.name}`}
                      onCommit={(next) => void updateItemField(item, { categoryId: next || null })}
                    />
                  </td>
                  <td>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`badge badge-btn ${item.recurrence === 'recurring' ? 'badge-recurring' : 'badge-onetime'}`}
                        onClick={() => void toggleRecurrence(item)}
                        title="Klikk for å bytte mellom fast og engangs"
                      >
                        {item.recurrence === 'recurring' ? 'Fast' : 'Engangs'}
                      </button>
                      {isOverridden && (
                        <span className="badge badge-override" title="Overstyrt kun for denne måneden">
                          Kun mnd
                        </span>
                      )}
                      {isSkipped && <span className="badge badge-neutral">Hoppet over</span>}
                    </div>
                  </td>
                  <td className="align-right">
                    <InlineAmountCell
                      value={isSkipped ? item.amount : effectiveAmount}
                      ariaLabel={`Beløp for ${item.name}`}
                      className={kind === 'income' ? 'text-income' : undefined}
                      onCommit={(next) => void updateAmountForMonth(item, next, editOnlyThisMonth)}
                    />
                  </td>
                  <td className="align-right">
                    <div className="row-actions">
                      {item.recurrence === 'recurring' && (
                        <>
                          {isOverridden && (
                            <button
                              type="button"
                              className="btn-icon"
                              title="Tilbakestill til fast beløp for denne måneden"
                              aria-label={`Tilbakestill ${item.name} for ${formatMonthLabel(month)}`}
                              onClick={() => void clearMonthOverride(item)}
                            >
                              <RotateCcw size={15} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            className={`btn-icon ${isSkipped ? 'active' : ''}`}
                            title={isSkipped ? 'Inkluder i denne måneden igjen' : 'Hopp over kun denne måneden'}
                            aria-label={isSkipped ? `Vis ${item.name} igjen` : `Hopp over ${item.name} denne måneden`}
                            onClick={() => void toggleSkipMonth(item, isSkipped)}
                          >
                            {isSkipped ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn-icon danger"
                        title="Slett post"
                        aria-label={`Slett ${item.name}`}
                        onClick={() => void onDeleteItem(item)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '18px 14px', color: 'var(--ink-soft)', fontSize: '0.84rem' }}>
                    {hasAnyItems
                      ? 'Ingen poster matcher filteret for denne måneden.'
                      : `Ingen ${kind === 'income' ? 'inntekter' : 'utgifter'} registrert ennå. Legg til under.`}
                  </td>
                </tr>
              )}
              <QuickAddRow
                kind={kind}
                userId={userId}
                month={month}
                categories={categories}
                onAdd={onSaveItem}
              />
            </tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Budsjett</h1>
          <p className="page-subtitle">Rediger tall og kategorier direkte i tabellen – endringer lagres automatisk.</p>
        </div>
        <div className="page-actions">
          <div className="month-switcher" role="group" aria-label="Velg måned">
            <button
              type="button"
              className="btn-icon"
              aria-label="Forrige måned"
              onClick={() => onMonthChange(shiftMonth(month, -1))}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <label className="month-label-wrap">
              <span>{formatMonthLabel(month)}</span>
              <input
                type="month"
                className="month-input-overlay"
                value={month}
                aria-label="Velg spesifikk måned"
                onChange={(e) => {
                  if (e.target.value) onMonthChange(e.target.value);
                }}
              />
            </label>
            <button
              type="button"
              className="btn-icon"
              aria-label="Neste måned"
              onClick={() => onMonthChange(shiftMonth(month, 1))}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
          {month !== thisMonth && (
            <button type="button" className="btn btn-sm" onClick={() => onMonthChange(thisMonth)}>
              I dag
            </button>
          )}
          <button type="button" className="btn" onClick={() => setCsvOpen(true)}>
            <FileSpreadsheet size={16} aria-hidden="true" />
            Importer CSV
          </button>
        </div>
      </div>

      {!hasAnyItems && (
        <div className="banner">
          <div>
            <strong>Tomt budsjett?</strong> Kom raskt i gang med realistiske norske eksempeldata for budsjett, lån, sparemål og formue.
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void onLoadSample()}>
            <Sparkles size={14} aria-hidden="true" />
            Last inn eksempeldata
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Inntekter</span>
          <span className="kpi-value income">{formatNok(summary.incomeTotal)}</span>
          <span className="kpi-foot">
            Faste {formatNok(summary.fixedIncomeTotal)} · Engangs {formatNok(summary.oneTimeIncomeTotal)}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Utgifter</span>
          <span className="kpi-value expense">{formatNok(summary.expenseTotal)}</span>
          <span className="kpi-foot">
            Faste {formatNok(summary.fixedExpenseTotal)} · Engangs {formatNok(summary.oneTimeExpenseTotal)}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Gjenstår</span>
          <span className={`kpi-value ${summary.balance >= 0 ? 'income' : 'debt'}`}>
            {formatNok(summary.balance, { showSign: true })}
          </span>
          <span className="kpi-foot">
            {summary.balance >= 0 ? 'Overskudd til sparing' : 'Underskudd denne måneden'}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Sparerate</span>
          <span className={`kpi-value ${summary.savingsRate >= 0 ? '' : 'debt'}`}>
            {formatPercent(summary.savingsRate)}
          </span>
          <span className="kpi-foot">Andel av inntekt som gjenstår</span>
        </div>
      </div>

      {/* Filters */}
      <div className="filter-bar">
        <div className="segmented" role="group" aria-label="Filtrer på frekvens">
          {(
            [
              ['all', 'Alle'],
              ['recurring', 'Faste'],
              ['one_time', 'Engangs']
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={recurrenceFilter === val}
              onClick={() => setRecurrenceFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="filter-group">
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--ink-muted)',
              cursor: 'pointer',
              padding: '4px 8px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: editOnlyThisMonth ? 'var(--expense-soft)' : 'var(--surface)'
            }}
            title="Når på: endring av beløp på en fast post gjelder bare for valgt måned"
          >
            <input
              type="checkbox"
              checked={editOnlyThisMonth}
              onChange={(e) => setEditOnlyThisMonth(e.target.checked)}
            />
            Endre faste kun for {formatMonthLabel(month).toLowerCase()}
          </label>

          <select
            className="select select-sm"
            style={{ width: 'auto', minWidth: 150 }}
            aria-label="Filtrer på kategori"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">Alle kategorier</option>
            {categories.filter((c) => !c.deleted).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-soft)',
                pointerEvents: 'none'
              }}
            />
            <input
              type="search"
              className="input input-sm"
              style={{ paddingLeft: 30, width: 190 }}
              placeholder="Søk i poster…"
              aria-label="Søk i budsjettposter"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Editable Tables */}
      {renderSection('income', 'Inntekter', incomeRows, summary.incomeTotal)}
      {renderSection('expense', 'Utgifter', expenseRows, summary.expenseTotal)}

      {/* Charts */}
      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Utgifter per kategori</h2>
            <span className="card-meta">{formatMonthLabel(month)}</span>
          </div>
          <CategoryBarChart data={summary.expensesByCategory} />
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Siste 6 måneder</h2>
            <span className="card-meta">Inntekt vs. utgift</span>
          </div>
          <MonthlyTrendChart data={trend} />
        </section>
      </div>

      <CsvImportDialog
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        userId={userId}
        month={month}
        categories={categories}
        existingItems={items}
        onImport={onBulkImport}
      />
    </>
  );
}
