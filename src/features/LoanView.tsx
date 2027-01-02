import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Wallet
} from 'lucide-react';
import type { Category, Loan, LoanType, PaymentsPerYear, BudgetItem } from '../lib/types';
import { compareAnnuityVsSerial, compareLoanScenario } from '../lib/loan';
import {
  currentMonth,
  formatDurationMonths,
  formatMonthLabel,
  formatNok,
  formatPercent,
  parseNorwegianNumber
} from '../lib/format';
import { createId } from '../lib/ids';
import { exportLoanScheduleToCsv, triggerFileDownload } from '../lib/csv';
import { LoanBreakdownChart } from '../components/SvgCharts';

interface LoanViewProps {
  userId: string;
  defaultPersonId: string | null;
  loans: Loan[];
  categories: Category[];
  onSaveLoan: (loan: Loan) => Promise<void>;
  onDeleteLoan: (loan: Loan) => Promise<void>;
  onAddBudgetExpense: (item: BudgetItem) => Promise<void>;
}

interface LoanFormState {
  name: string;
  loanType: LoanType;
  principal: number;
  annualRate: number;
  termYears: number;
  paymentsPerYear: PaymentsPerYear;
  termFee: number;
  startMonth: string;
  extraPayment: number;
  lumpSumAmount: number;
  lumpSumTerm: number;
  rateDelta: number;
}

const DEFAULT_LOAN: LoanFormState = {
  name: 'Boliglån',
  loanType: 'annuity',
  principal: 3000000,
  annualRate: 5.25,
  termYears: 25,
  paymentsPerYear: 12,
  termFee: 50,
  startMonth: currentMonth(),
  extraPayment: 0,
  lumpSumAmount: 0,
  lumpSumTerm: 12,
  rateDelta: 0
};

function NumericInput({
  id,
  label,
  value,
  onChange,
  hint,
  step = 'any',
  min
}: {
  id: string;
  label: string;
  value: number;
  onChange: (next: number) => void;
  hint?: string;
  step?: string;
  min?: number;
}) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    const parsed = parseNorwegianNumber(text);
    if (parsed === null || Math.abs(parsed - value) > 0.0001) {
      setText(String(value));
    }
  }, [value]);

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        data-step={step}
        className="input text-mono"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const parsed = parseNorwegianNumber(e.target.value);
          if (parsed !== null) {
            onChange(min !== undefined ? Math.max(min, parsed) : parsed);
          }
        }}
        onBlur={() => {
          const parsed = parseNorwegianNumber(text);
          if (parsed === null) {
            setText(String(value));
          } else {
            const clamped = min !== undefined ? Math.max(min, parsed) : parsed;
            onChange(clamped);
            setText(String(clamped));
          }
        }}
      />
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export function LoanView({
  userId,
  defaultPersonId,
  loans,
  categories,
  onSaveLoan,
  onDeleteLoan,
  onAddBudgetExpense
}: LoanViewProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [form, setForm] = useState<LoanFormState>(DEFAULT_LOAN);
  const [scheduleMode, setScheduleMode] = useState<'yearly' | 'term'>('yearly');

  const selectLoan = (loan: Loan) => {
    setActiveId(loan.id);
    setForm({
      name: loan.name,
      loanType: loan.loanType,
      principal: loan.principal,
      annualRate: loan.annualRate,
      termYears: loan.termYears,
      paymentsPerYear: loan.paymentsPerYear,
      termFee: loan.termFee,
      startMonth: loan.startMonth,
      extraPayment: loan.extraPayment,
      lumpSumAmount: loan.lumpSumAmount,
      lumpSumTerm: loan.lumpSumTerm,
      rateDelta: loan.rateDelta
    });
  };

  useEffect(() => {
    if (activeId && !loans.some((l) => l.id === activeId)) {
      setActiveId(null);
    }
  }, [activeId, loans]);

  const comparison = useMemo(() => compareLoanScenario(form), [form]);
  const typeComparison = useMemo(
    () => compareAnnuityVsSerial({ ...form, extraPayment: 0, lumpSumAmount: 0, rateDelta: 0 }),
    [form.principal, form.annualRate, form.termYears, form.paymentsPerYear, form.termFee, form.startMonth]
  );

  const hasScenario = form.extraPayment > 0 || form.lumpSumAmount > 0 || Math.abs(form.rateDelta) > 0.0001;
  const { scenario, baseline } = comparison;

  const handleSave = async (asNew: boolean) => {
    const now = new Date().toISOString();
    const id = asNew || !activeId ? createId() : activeId;
    const saved: Loan = {
      id,
      userId,
      name: form.name.trim() || 'Lån',
      loanType: form.loanType,
      principal: Math.max(1, form.principal),
      annualRate: Math.max(0, form.annualRate),
      termYears: Math.max(0.25, form.termYears),
      paymentsPerYear: form.paymentsPerYear,
      termFee: Math.max(0, form.termFee),
      startMonth: form.startMonth,
      extraPayment: Math.max(0, form.extraPayment),
      lumpSumAmount: Math.max(0, form.lumpSumAmount),
      lumpSumTerm: Math.max(1, Math.round(form.lumpSumTerm)),
      rateDelta: form.rateDelta,
      updatedAt: now,
      deleted: false,
      dirty: 1
    };
    await onSaveLoan(saved);
    setActiveId(id);
  };

  const handleAddToBudget = async () => {
    const monthlyAmount = (scenario.firstPayment * form.paymentsPerYear) / 12;
    const boligCat =
      categories.find((c) => !c.deleted && c.kind === 'expense' && c.name.toLowerCase().includes('bolig'))?.id ??
      categories.find((c) => !c.deleted && c.kind === 'expense')?.id ??
      null;

    await onAddBudgetExpense({
      id: createId(),
      userId,
      kind: 'expense',
      name: form.name.trim() || 'Lån',
      categoryId: boligCat,
      personId: defaultPersonId,
      amount: Math.round(monthlyAmount),
      recurrence: 'recurring',
      month: form.startMonth || currentMonth(),
      endMonth: null,
      monthOverrides: {},
      note: `${form.loanType === 'annuity' ? 'Annuitetslån' : 'Serielån'} – ${formatPercent(scenario.effectiveNominalRate, 2)}`,
      updatedAt: new Date().toISOString(),
      deleted: false,
      dirty: 1
    });
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Lånekalkulator</h1>
          <p className="page-subtitle">Beregn terminer, renter og total kostnad for annuitets- og serielån med «hva hvis»-scenarioer.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => void handleAddToBudget()}>
            <Wallet size={16} aria-hidden="true" />
            Legg til i budsjett
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleSave(false)}>
            <Save size={16} aria-hidden="true" />
            {activeId ? 'Lagre endringer' : 'Lagre lån'}
          </button>
        </div>
      </div>

      {/* Saved Loans Pills */}
      {loans.length > 0 && (
        <div className="pill-strip" role="group" aria-label="Lagrede lån">
          {loans.map((loan) => (
            <button
              key={loan.id}
              type="button"
              className="loan-pill"
              aria-pressed={activeId === loan.id}
              onClick={() => selectLoan(loan)}
            >
              {loan.name}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setActiveId(null);
              setForm({ ...DEFAULT_LOAN, name: 'Nytt lån' });
            }}
          >
            <Plus size={14} aria-hidden="true" />
            Nytt lån
          </button>
          {activeId && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => {
                const target = loans.find((l) => l.id === activeId);
                if (target) void onDeleteLoan(target);
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              Slett lagret lån
            </button>
          )}
        </div>
      )}

      {/* Main inputs + KPI summary */}
      <div className="grid-sidebar">
        <section className="card" aria-label="Lånedetaljer">
          <div className="card-head">
            <h2 className="card-title">Lånebetingelser</h2>
            <div className="segmented" role="group" aria-label="Lånetype">
              <button
                type="button"
                aria-pressed={form.loanType === 'annuity'}
                onClick={() => setForm({ ...form, loanType: 'annuity' })}
              >
                Annuitetslån
              </button>
              <button
                type="button"
                aria-pressed={form.loanType === 'serial'}
                onClick={() => setForm({ ...form, loanType: 'serial' })}
              >
                Serielån
              </button>
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="loan-name">Navn på lån</label>
              <input
                id="loan-name"
                type="text"
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <NumericInput
              id="loan-principal"
              label="Lånebeløp (hovedstol kr)"
              value={form.principal}
              min={0}
              onChange={(v) => setForm({ ...form, principal: v })}
            />
            <NumericInput
              id="loan-rate"
              label="Nominell rente (%)"
              value={form.annualRate}
              min={0}
              onChange={(v) => setForm({ ...form, annualRate: v })}
            />
            <NumericInput
              id="loan-years"
              label="Nedbetalingstid (år)"
              value={form.termYears}
              min={0.5}
              onChange={(v) => setForm({ ...form, termYears: v })}
            />
            <div className="field">
              <label className="field-label" htmlFor="loan-freq">Terminhyppighet</label>
              <select
                id="loan-freq"
                className="select"
                value={form.paymentsPerYear}
                onChange={(e) => setForm({ ...form, paymentsPerYear: Number(e.target.value) as PaymentsPerYear })}
              >
                <option value={12}>Månedlig (12 terminer/år)</option>
                <option value={4}>Kvartalsvis (4 terminer/år)</option>
                <option value={2}>Halvårlig (2 terminer/år)</option>
                <option value={1}>Årlig (1 termin/år)</option>
              </select>
            </div>
            <NumericInput
              id="loan-fee"
              label="Termingebyr (kr)"
              value={form.termFee}
              min={0}
              onChange={(v) => setForm({ ...form, termFee: v })}
            />
            <div className="field">
              <label className="field-label" htmlFor="loan-start">Startmåned</label>
              <input
                id="loan-start"
                type="month"
                className="input"
                value={form.startMonth}
                onChange={(e) => setForm({ ...form, startMonth: e.target.value || currentMonth() })}
              />
            </div>
            {activeId && (
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => void handleSave(true)}>
                  Lagre som kopi
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="card" aria-label="Nøkkeltall for lånet" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <span className="kpi-label">
              {form.loanType === 'annuity' ? 'Terminbeløp' : 'Første terminbeløp'}
            </span>
            <div className="kpi-value" style={{ fontSize: '2rem', color: 'var(--accent)', marginTop: 2 }}>
              {formatNok(scenario.firstPayment)}
            </div>
            {form.loanType === 'serial' && (
              <p className="kpi-foot" style={{ marginTop: 4 }}>
                Siste termin: <strong className="text-mono">{formatNok(scenario.lastPayment)}</strong> · Snitt:{' '}
                <strong className="text-mono">{formatNok(scenario.averagePayment)}</strong>
              </p>
            )}
          </div>

          <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div>
              <span className="kpi-label">Total rente</span>
              <div className="text-mono text-expense" style={{ fontWeight: 700, fontSize: '1.08rem' }}>
                {formatNok(scenario.totalInterest)}
              </div>
            </div>
            <div>
              <span className="kpi-label">Total kostnad</span>
              <div className="text-mono" style={{ fontWeight: 700, fontSize: '1.08rem' }}>
                {formatNok(scenario.totalCost)}
              </div>
            </div>
            <div>
              <span className="kpi-label">Effektiv rente</span>
              <div className="text-mono" style={{ fontWeight: 700, fontSize: '1rem' }}>
                {formatPercent(scenario.effectiveAnnualRate, 2)}
              </div>
            </div>
            <div>
              <span className="kpi-label">Nedbetalingstid</span>
              <div className="text-mono" style={{ fontWeight: 700, fontSize: '1rem' }}>
                {formatDurationMonths(scenario.actualMonths)}
              </div>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, fontSize: '0.82rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="muted">Annuitet vs. serie (total rente)</span>
              <strong className="text-mono">
                {typeComparison.interestDiff >= 0 ? 'Serie sparer ' : 'Annuitet sparer '}
                {formatNok(Math.abs(typeComparison.interestDiff))}
              </strong>
            </div>
            <div className="split-bar">
              <div
                className="split-bar-seg"
                style={{
                  width: `${scenario.totalCost > 0 ? (scenario.totalPrincipal / scenario.totalCost) * 100 : 100}%`,
                  background: 'var(--income)'
                }}
                title="Hovedstol"
              />
              <div
                className="split-bar-seg"
                style={{
                  width: `${scenario.totalCost > 0 ? ((scenario.totalInterest + scenario.totalFees) / scenario.totalCost) * 100 : 0}%`,
                  background: 'var(--expense)'
                }}
                title="Renter og gebyrer"
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: '0.76rem' }} className="muted">
              <span>Hovedstol {formatNok(scenario.totalPrincipal)}</span>
              <span>Renter + gebyr {formatNok(scenario.totalInterest + scenario.totalFees)}</span>
            </div>
          </div>
        </section>
      </div>

      {/* What-if Scenarios */}
      <section className="card" aria-label="Hva hvis-scenarioer" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">«Hva hvis»-scenarioer</h2>
            <p className="card-meta">Test ekstra innbetaling per termin, engangsavdrag eller renteendring.</p>
          </div>
          {hasScenario && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setForm({ ...form, extraPayment: 0, lumpSumAmount: 0, rateDelta: 0 })}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Nullstill scenario
            </button>
          )}
        </div>

        <div className="form-grid cols-3">
          <NumericInput
            id="loan-extra"
            label="Ekstra innbetaling per termin (kr)"
            value={form.extraPayment}
            min={0}
            onChange={(v) => setForm({ ...form, extraPayment: v })}
          />
          <NumericInput
            id="loan-lump"
            label="Engangsavdrag (kr)"
            value={form.lumpSumAmount}
            min={0}
            onChange={(v) => setForm({ ...form, lumpSumAmount: v })}
            hint={`Betales ved termin nr. ${form.lumpSumTerm}`}
          />
          <NumericInput
            id="loan-rate-delta"
            label="Renteendring (± prosentpoeng)"
            value={form.rateDelta}
            onChange={(v) => setForm({ ...form, rateDelta: v })}
            hint={`Effektiv nom. rente: ${formatPercent(scenario.effectiveNominalRate, 2)}`}
          />
        </div>

        {form.lumpSumAmount > 0 && (
          <div style={{ maxWidth: 260 }}>
            <NumericInput
              id="loan-lump-term"
              label="Engangsavdrag etter termin nr."
              value={form.lumpSumTerm}
              min={1}
              onChange={(v) => setForm({ ...form, lumpSumTerm: Math.max(1, Math.round(v)) })}
            />
          </div>
        )}

        {hasScenario && (
          <div className={`scenario-highlight ${comparison.totalSaved < 0 ? 'worse' : ''}`}>
            <div>
              <div className="scenario-stat-label">
                {comparison.totalSaved >= 0 ? 'Spart totalt (rente + gebyr)' : 'Økt totalkostnad'}
              </div>
              <div className="scenario-stat-value">
                {formatNok(Math.abs(comparison.totalSaved))}
              </div>
            </div>
            <div>
              <div className="scenario-stat-label">
                {comparison.monthsSaved >= 0 ? 'Tid spart' : 'Endring i tid'}
              </div>
              <div className="scenario-stat-value">
                {comparison.monthsSaved > 0
                  ? formatDurationMonths(comparison.monthsSaved)
                  : 'Uendret'}
              </div>
            </div>
            <div>
              <div className="scenario-stat-label">Ny total rente</div>
              <div className="scenario-stat-value">{formatNok(scenario.totalInterest)}</div>
            </div>
          </div>
        )}
      </section>

      {/* Chart */}
      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Avdrag, renter og restgjeld</h2>
          <span className="card-meta">{scenario.actualTerms} terminer ({formatDurationMonths(scenario.actualMonths)})</span>
        </div>
        <LoanBreakdownChart
          scenarioRows={scenario.yearlySchedule}
          baselineRows={baseline.yearlySchedule}
          showComparison={hasScenario}
        />
      </section>

      {/* Collapsible Amortization Table (native <details>) */}
      <details className="grunkr-details">
        <summary>
          <span className="summary-label">
            <ChevronRight className="summary-chevron" aria-hidden="true" />
            Nedbetalingsplan (amortiseringstabell)
          </span>
          <span className="badge badge-neutral text-mono">{scenario.actualTerms} terminer</span>
        </summary>
        <div className="details-inner">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 0', flexWrap: 'wrap' }}>
            <div className="segmented" role="group" aria-label="Visningsnivå">
              <button
                type="button"
                aria-pressed={scheduleMode === 'yearly'}
                onClick={() => setScheduleMode('yearly')}
              >
                Per år
              </button>
              <button
                type="button"
                aria-pressed={scheduleMode === 'term'}
                onClick={() => setScheduleMode('term')}
              >
                Per termin
              </button>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                triggerFileDownload(
                  `grunkr-nedbetalingsplan-${form.name.toLowerCase().replace(/\s+/g, '-') || 'lan'}.csv`,
                  exportLoanScheduleToCsv(scenario.schedule),
                  'text/csv;charset=utf-8'
                )
              }
            >
              <Download size={14} aria-hidden="true" />
              Last ned CSV
            </button>
          </div>

          <div className="table-scroll" style={{ maxHeight: 420 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{scheduleMode === 'yearly' ? 'År' : 'Termin'}</th>
                  <th className="align-right">Inng. saldo</th>
                  <th className="align-right">Terminbeløp</th>
                  <th className="align-right">Avdrag</th>
                  <th className="align-right">Renter</th>
                  <th className="align-right">Gebyr</th>
                  <th className="align-right">Utg. saldo</th>
                </tr>
              </thead>
              <tbody>
                {scheduleMode === 'yearly'
                  ? scenario.yearlySchedule.map((r) => (
                      <tr key={r.yearIndex}>
                        <td>
                          <strong>År {r.yearIndex}</strong>{' '}
                          <span className="muted" style={{ fontSize: '0.8rem' }}>({r.calendarYear})</span>
                        </td>
                        <td className="align-right text-mono">{formatNok(r.openingBalance)}</td>
                        <td className="align-right text-mono">{formatNok(r.payment)}</td>
                        <td className="align-right text-mono text-income">{formatNok(r.principalPaid)}</td>
                        <td className="align-right text-mono text-expense">{formatNok(r.interestPaid)}</td>
                        <td className="align-right text-mono muted">{formatNok(r.fee)}</td>
                        <td className="align-right text-mono">{formatNok(r.closingBalance)}</td>
                      </tr>
                    ))
                  : scenario.schedule.map((r) => (
                      <tr key={r.term}>
                        <td>
                          <strong>#{r.term}</strong>{' '}
                          <span className="muted" style={{ fontSize: '0.8rem' }}>{formatMonthLabel(r.monthLabel)}</span>
                        </td>
                        <td className="align-right text-mono">{formatNok(r.openingBalance)}</td>
                        <td className="align-right text-mono">{formatNok(r.payment)}</td>
                        <td className="align-right text-mono text-income">{formatNok(r.principalPaid)}</td>
                        <td className="align-right text-mono text-expense">{formatNok(r.interestPaid)}</td>
                        <td className="align-right text-mono muted">{formatNok(r.fee)}</td>
                        <td className="align-right text-mono">{formatNok(r.closingBalance)}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </>
  );
}
