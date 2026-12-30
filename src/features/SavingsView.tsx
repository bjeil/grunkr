import { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type { SavingsGoal } from '../lib/types';
import { computeGoalProgress, computeSavingsSummary } from '../lib/savings';
import { currentMonth, formatDurationMonths, formatMonthLabel, formatNok, formatPercent, parseNorwegianNumber } from '../lib/format';
import { CATEGORY_COLOR_PALETTE } from '../lib/defaults';
import { createId } from '../lib/ids';
import { InlineAmountCell, InlineTextCell } from '../components/InlineCells';

interface SavingsViewProps {
  userId: string;
  goals: SavingsGoal[];
  onSaveGoal: (goal: SavingsGoal) => Promise<void>;
  onDeleteGoal: (goal: SavingsGoal) => Promise<void>;
}

export function SavingsView({ userId, goals, onSaveGoal, onDeleteGoal }: SavingsViewProps) {
  const [name, setName] = useState('');
  const [targetText, setTargetText] = useState('');
  const [currentText, setCurrentText] = useState('0');
  const [monthlyText, setMonthlyText] = useState('1500');
  const [targetDate, setTargetDate] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_PALETTE[0]);

  const summary = useMemo(() => computeSavingsSummary(goals), [goals]);
  const thisMonth = currentMonth();

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const target = parseNorwegianNumber(targetText);
    const current = parseNorwegianNumber(currentText) ?? 0;
    const monthly = parseNorwegianNumber(monthlyText) ?? 0;
    if (!trimmed || target === null || target <= 0) return;

    await onSaveGoal({
      id: createId(),
      userId,
      name: trimmed,
      targetAmount: target,
      currentAmount: Math.max(0, current),
      monthlyContribution: Math.max(0, monthly),
      targetDate: targetDate || null,
      color,
      note: '',
      updatedAt: new Date().toISOString(),
      deleted: false,
      dirty: 1
    });

    setName('');
    setTargetText('');
    setCurrentText('0');
    setTargetDate('');
    setColor(CATEGORY_COLOR_PALETTE[(goals.length + 1) % CATEGORY_COLOR_PALETTE.length]);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Sparemål</h1>
          <p className="page-subtitle">Følg fremdrift mot bufferkonto, ferie eller større kjøp med estimert ferdigdato.</p>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Spart totalt</span>
          <span className="kpi-value income">{formatNok(summary.totalSaved)}</span>
          <span className="kpi-foot">{summary.completedCount} av {goals.length} mål nådd</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Samlet målbeløp</span>
          <span className="kpi-value">{formatNok(summary.totalTarget)}</span>
          <span className="kpi-foot">Gjenstår {formatNok(Math.max(0, summary.totalTarget - summary.totalSaved))}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Månedlig sparing</span>
          <span className="kpi-value savings">{formatNok(summary.totalMonthly)}</span>
          <span className="kpi-foot">Sum av planlagte bidrag</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Total fremdrift</span>
          <span className="kpi-value">{formatPercent(summary.overallPercentage)}</span>
          <div
            className="progress-track"
            style={{ marginTop: 4 }}
            role="progressbar"
            aria-label="Total sparefremdrift"
            aria-valuenow={Math.round(summary.overallPercentage)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="progress-fill"
              style={{ width: `${summary.overallPercentage}%`, background: 'var(--accent)' }}
            />
          </div>
        </div>
      </div>

      {goals.length > 0 ? (
        <div className="goals-grid">
          {goals.map((goal) => {
            const p = computeGoalProgress(goal, thisMonth);
            return (
              <article key={goal.id} className="goal-card">
                <div className="goal-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span className="cat-dot" style={{ backgroundColor: goal.color, width: 10, height: 10 }} />
                    <InlineTextCell
                      value={goal.name}
                      ariaLabel={`Navn for sparemål ${goal.name}`}
                      className="goal-title"
                      onCommit={(next) => void onSaveGoal({ ...goal, name: next })}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-icon danger"
                    aria-label={`Slett sparemål ${goal.name}`}
                    onClick={() => void onDeleteGoal(goal)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <div className="goal-amounts" style={{ marginBottom: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                      <InlineAmountCell
                        value={goal.currentAmount}
                        ariaLabel={`Spart beløp for ${goal.name}`}
                        className="text-income"
                        onCommit={(next) => void onSaveGoal({ ...goal, currentAmount: Math.max(0, next) })}
                      />
                      <span className="muted" style={{ fontSize: '0.82rem' }}>av</span>
                      <InlineAmountCell
                        value={goal.targetAmount}
                        ariaLabel={`Målbeløp for ${goal.name}`}
                        onCommit={(next) => void onSaveGoal({ ...goal, targetAmount: Math.max(1, next) })}
                      />
                    </div>
                    <span className="badge badge-neutral text-mono">
                      {p.isComplete ? (
                        <>
                          <CheckCircle2 size={13} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                          Nådd!
                        </>
                      ) : (
                        formatPercent(p.percentage, 0)
                      )}
                    </span>
                  </div>

                  <div
                    className="progress-track tall"
                    role="progressbar"
                    aria-label={`Fremdrift for ${goal.name}`}
                    aria-valuenow={Math.round(p.percentage)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="progress-fill"
                      style={{ width: `${p.percentage}%`, backgroundColor: goal.color }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: '0.82rem' }}>
                  <div>
                    <div className="muted" style={{ fontSize: '0.74rem' }}>Per måned</div>
                    <InlineAmountCell
                      value={goal.monthlyContribution}
                      ariaLabel={`Månedlig sparing for ${goal.name}`}
                      onCommit={(next) => void onSaveGoal({ ...goal, monthlyContribution: Math.max(0, next) })}
                    />
                  </div>
                  <div>
                    <div className="muted" style={{ fontSize: '0.74rem' }}>Estimert ferdig</div>
                    <div style={{ fontWeight: 600 }}>
                      {p.isComplete
                        ? 'Fullført'
                        : p.projectedMonth
                          ? `${formatMonthLabel(p.projectedMonth)} (${formatDurationMonths(p.monthsToTarget ?? 0)})`
                          : 'Ingen månedssparing'}
                    </div>
                  </div>
                </div>

                <div className="goal-quick-row" style={{ marginTop: 'auto' }}>
                  <span className="muted" style={{ fontSize: '0.75rem', marginRight: 2 }}>Hurtiginnskudd:</span>
                  {[500, 1000, 5000].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void onSaveGoal({ ...goal, currentAmount: goal.currentAmount + inc })}
                    >
                      +{inc.toLocaleString('nb-NO')}
                    </button>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card empty-state">
          <h3>Ingen sparemål ennå</h3>
          <p>Opprett ditt første sparemål i skjemaet under for å følge fremdriften og beregne når du når målet.</p>
        </div>
      )}

      {/* Add new goal card */}
      <section className="card" aria-label="Nytt sparemål">
        <h2 className="card-title" style={{ marginBottom: 14 }}>Legg til sparemål</h2>
        <form onSubmit={(e) => void handleAdd(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-grid cols-3">
            <label className="field">
              <span className="field-label">Navn</span>
              <input
                type="text"
                className="input"
                placeholder="F.eks. Bufferkonto"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Målbeløp (kr)</span>
              <input
                type="text"
                inputMode="decimal"
                className="input text-mono"
                placeholder="100 000"
                value={targetText}
                onChange={(e) => setTargetText(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Allerede spart (kr)</span>
              <input
                type="text"
                inputMode="decimal"
                className="input text-mono"
                value={currentText}
                onChange={(e) => setCurrentText(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Månedlig sparing (kr)</span>
              <input
                type="text"
                inputMode="decimal"
                className="input text-mono"
                value={monthlyText}
                onChange={(e) => setMonthlyText(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Ønsket måldato (valgfritt)</span>
              <input
                type="date"
                className="input"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </label>
            <div className="field">
              <span className="field-label">Farge</span>
              <div className="swatch-row" style={{ minHeight: 38 }}>
                {CATEGORY_COLOR_PALETTE.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="swatch-btn"
                    style={{ backgroundColor: c }}
                    aria-label={`Velg farge ${c}`}
                    aria-pressed={color === c}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
            </div>
          </div>
          <div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!name.trim() || (parseNorwegianNumber(targetText) ?? 0) <= 0}
            >
              <Plus size={16} aria-hidden="true" />
              Opprett sparemål
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
