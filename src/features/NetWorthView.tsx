import { useMemo, useState } from 'react';
import { Camera, Landmark, Plus, Trash2 } from 'lucide-react';
import type { Loan, NetWorthItem, NetWorthKind, NetWorthSnapshot } from '../lib/types';
import { ASSET_CATEGORIES, LIABILITY_CATEGORIES } from '../lib/defaults';
import { computeNetWorthSummary, sortSnapshots } from '../lib/netWorth';
import { currentMonth, formatMonthLabel, formatNok, formatPercent, parseNorwegianNumber } from '../lib/format';
import { createId } from '../lib/ids';
import { InlineAmountCell, InlineSelectCell, InlineTextCell } from '../components/InlineCells';
import { NetWorthHistoryChart } from '../components/SvgCharts';

interface NetWorthViewProps {
  userId: string;
  items: NetWorthItem[];
  snapshots: NetWorthSnapshot[];
  loans: Loan[];
  onSaveItem: (item: NetWorthItem) => Promise<void>;
  onDeleteItem: (item: NetWorthItem) => Promise<void>;
  onSaveSnapshot: (snapshot: NetWorthSnapshot) => Promise<void>;
  onDeleteSnapshot: (snapshot: NetWorthSnapshot) => Promise<void>;
}

function QuickAddNetWorthRow({
  kind,
  userId,
  onAdd
}: {
  kind: NetWorthKind;
  userId: string;
  onAdd: (item: NetWorthItem) => Promise<void>;
}) {
  const cats = kind === 'asset' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES;
  const [name, setName] = useState('');
  const [category, setCategory] = useState(cats[0]);
  const [amount, setAmount] = useState('');

  const submit = async () => {
    const trimmed = name.trim();
    const num = parseNorwegianNumber(amount);
    if (!trimmed || num === null || num < 0) return;
    await onAdd({
      id: createId(),
      userId,
      kind,
      category,
      name: trimmed,
      amount: num,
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
          placeholder={kind === 'asset' ? 'Ny eiendel (f.eks. Indeksfond)' : 'Ny gjeld (f.eks. Billån)'}
          aria-label={kind === 'asset' ? 'Navn på ny eiendel' : 'Navn på ny gjeld'}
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
          aria-label={kind === 'asset' ? 'Kategori for ny eiendel' : 'Kategori for ny gjeld'}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {cats.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </td>
      <td className="align-right">
        <input
          type="text"
          inputMode="decimal"
          className="input input-sm text-mono"
          style={{ textAlign: 'right', maxWidth: 130, marginLeft: 'auto' }}
          placeholder="0"
          aria-label={kind === 'asset' ? 'Beløp for ny eiendel' : 'Beløp for ny gjeld'}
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
        >
          <Plus size={14} aria-hidden="true" />
          Legg til
        </button>
      </td>
    </tr>
  );
}

export function NetWorthView({
  userId,
  items,
  snapshots,
  loans,
  onSaveItem,
  onDeleteItem,
  onSaveSnapshot,
  onDeleteSnapshot
}: NetWorthViewProps) {
  const summary = useMemo(() => computeNetWorthSummary(items), [items]);
  const sortedSnaps = useMemo(() => sortSnapshots(snapshots), [snapshots]);

  const assets = useMemo(() => items.filter((i) => i.kind === 'asset'), [items]);
  const liabilities = useMemo(() => items.filter((i) => i.kind === 'liability'), [items]);

  const handleSaveSnapshot = async () => {
    const month = currentMonth();
    const existing = snapshots.find((s) => s.month === month);
    await onSaveSnapshot({
      id: existing?.id ?? createId(),
      userId,
      month,
      totalAssets: summary.totalAssets,
      totalLiabilities: summary.totalLiabilities,
      netWorth: summary.netWorth,
      updatedAt: new Date().toISOString(),
      deleted: false,
      dirty: 1
    });
  };

  const handleImportLoans = async () => {
    for (const loan of loans) {
      const exists = liabilities.some((l) => l.name.toLowerCase() === loan.name.toLowerCase());
      if (exists) continue;
      await onSaveItem({
        id: createId(),
        userId,
        kind: 'liability',
        category: loan.name.toLowerCase().includes('studie') ? 'Studielån' : loan.name.toLowerCase().includes('bil') ? 'Billån' : 'Boliglån',
        name: loan.name,
        amount: loan.principal,
        note: 'Hentet fra Lånekalkulator',
        updatedAt: new Date().toISOString(),
        deleted: false,
        dirty: 1
      });
    }
  };

  const totalGross = summary.totalAssets + summary.totalLiabilities;
  const assetShare = totalGross > 0 ? (summary.totalAssets / totalGross) * 100 : 50;

  const renderTable = (kind: NetWorthKind, title: string, rows: NetWorthItem[], total: number) => {
    const cats = (kind === 'asset' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES).map((c) => ({
      value: c,
      label: c
    }));

    return (
      <section className="card-flush" aria-label={title}>
        <div className="card-head-padded">
          <div>
            <h2 className="card-title">{title}</h2>
            <p className="card-meta">Klikk på verdier for å oppdatere direkte.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {kind === 'liability' && loans.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => void handleImportLoans()}>
                <Landmark size={14} aria-hidden="true" />
                Hent fra lån
              </button>
            )}
            <span
              className={`text-mono ${kind === 'asset' ? 'text-income' : 'text-debt'}`}
              style={{ fontWeight: 700, fontSize: '1rem' }}
            >
              {formatNok(total)}
            </span>
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Navn</th>
                <th>Kategori</th>
                <th className="align-right">Verdi</th>
                <th className="align-right" style={{ width: 64 }}>Slett</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>
                    <InlineTextCell
                      value={item.name}
                      ariaLabel={`Navn for ${item.name}`}
                      onCommit={(next) => void onSaveItem({ ...item, name: next })}
                    />
                  </td>
                  <td>
                    <InlineSelectCell
                      value={item.category}
                      options={cats}
                      ariaLabel={`Kategori for ${item.name}`}
                      onCommit={(next) => void onSaveItem({ ...item, category: next })}
                    />
                  </td>
                  <td className="align-right">
                    <InlineAmountCell
                      value={item.amount}
                      ariaLabel={`Beløp for ${item.name}`}
                      onCommit={(next) => void onSaveItem({ ...item, amount: Math.max(0, next) })}
                    />
                  </td>
                  <td className="align-right">
                    <button
                      type="button"
                      className="btn-icon danger"
                      aria-label={`Slett ${item.name}`}
                      onClick={() => void onDeleteItem(item)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '18px 14px', color: 'var(--ink-soft)', fontSize: '0.84rem' }}>
                    Ingen {kind === 'asset' ? 'eiendeler' : 'gjeldsposter'} registrert ennå.
                  </td>
                </tr>
              )}
              <QuickAddNetWorthRow kind={kind} userId={userId} onAdd={onSaveItem} />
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
          <h1 className="page-title">Nettoformue</h1>
          <p className="page-subtitle">Samlet oversikt over eiendeler, gjeld og månedlig formuesutvikling.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => void handleSaveSnapshot()}>
            <Camera size={16} aria-hidden="true" />
            Lagre månedspunkt
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Nettoformue</span>
          <span className={`kpi-value ${summary.netWorth >= 0 ? 'income' : 'debt'}`}>
            {formatNok(summary.netWorth)}
          </span>
          <span className="kpi-foot">Eiendeler minus gjeld</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Eiendeler</span>
          <span className="kpi-value">{formatNok(summary.totalAssets)}</span>
          <span className="kpi-foot">{assets.length} poster</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Gjeld</span>
          <span className="kpi-value debt">{formatNok(summary.totalLiabilities)}</span>
          <span className="kpi-foot">{liabilities.length} poster</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Gjeldsgrad</span>
          <span className="kpi-value">{formatPercent(summary.debtRatio)}</span>
          <span className="kpi-foot">Gjeld i prosent av eiendeler</span>
        </div>
      </div>

      {totalGross > 0 && (
        <section className="card" style={{ padding: '14px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 6 }}>
            <span className="muted">Eiendeler vs. gjeld</span>
            <span className="text-mono muted">
              {formatPercent(assetShare, 0)} / {formatPercent(100 - assetShare, 0)}
            </span>
          </div>
          <div className="split-bar">
            <div className="split-bar-seg" style={{ width: `${assetShare}%`, background: 'var(--income)' }} />
            <div className="split-bar-seg" style={{ width: `${100 - assetShare}%`, background: 'var(--debt)' }} />
          </div>
        </section>
      )}

      {renderTable('asset', 'Eiendeler', assets, summary.totalAssets)}
      {renderTable('liability', 'Gjeld', liabilities, summary.totalLiabilities)}

      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Historisk utvikling</h2>
            <span className="card-meta">{sortedSnaps.length} månedspunkter</span>
          </div>
          <NetWorthHistoryChart snapshots={sortedSnaps} />
        </section>

        <section className="card-flush">
          <div className="card-head-padded">
            <h2 className="card-title">Lagrede månedspunkter</h2>
          </div>
          {sortedSnaps.length === 0 ? (
            <div style={{ padding: 20 }} className="card-meta">
              Klikk «Lagre månedspunkt» for å ta et øyeblikksbilde for {formatMonthLabel(currentMonth())}.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Måned</th>
                    <th className="align-right">Eiendeler</th>
                    <th className="align-right">Gjeld</th>
                    <th className="align-right">Netto</th>
                    <th className="align-right" style={{ width: 52 }}><span className="sr-only">Slett</span></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSnaps.slice().reverse().map((s) => (
                    <tr key={s.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatMonthLabel(s.month)}</td>
                      <td className="align-right text-mono">{formatNok(s.totalAssets)}</td>
                      <td className="align-right text-mono text-debt">{formatNok(s.totalLiabilities)}</td>
                      <td className={`align-right text-mono ${s.netWorth >= 0 ? 'text-income' : 'text-debt'}`} style={{ fontWeight: 700 }}>
                        {formatNok(s.netWorth)}
                      </td>
                      <td className="align-right">
                        <button
                          type="button"
                          className="btn-icon danger"
                          aria-label={`Slett månedspunkt ${formatMonthLabel(s.month)}`}
                          onClick={() => void onDeleteSnapshot(s)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
