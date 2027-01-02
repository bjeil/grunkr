import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { compareSavingsScenario, type SavingsCalcParams } from '../lib/savings';
import { formatNok, formatPercent, parseNorwegianNumber } from '../lib/format';
import { SavingsGrowthChart } from '../components/SvgCharts';

const STORAGE_KEY = 'grunkr_savings_calc';

const DEFAULT_SAVINGS: SavingsCalcParams = {
  initialAmount: 100_000,
  monthlyContribution: 3_500,
  annualReturnRate: 7,
  years: 15,
  inflationRate: 2.5,
  extraMonthly: 0,
  returnDelta: 0
};

const PRESETS: Array<{ label: string; values: Partial<SavingsCalcParams> }> = [
  { label: 'Sparekonto (4,5 %)', values: { annualReturnRate: 4.5, years: 5 } },
  { label: 'Indeksfond (7 %)', values: { annualReturnRate: 7, years: 15 } },
  { label: 'Langsiktig (10 %)', values: { annualReturnRate: 10, years: 25 } }
];

function loadInitialSavings(): SavingsCalcParams {
  if (typeof window === 'undefined') return DEFAULT_SAVINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SAVINGS;
    return { ...DEFAULT_SAVINGS, ...(JSON.parse(raw) as Partial<SavingsCalcParams>) };
  } catch {
    return DEFAULT_SAVINGS;
  }
}

function CalcInput({
  id,
  label,
  value,
  onChange,
  hint,
  min
}: {
  id: string;
  label: string;
  value: number;
  onChange: (next: number) => void;
  hint?: string;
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

export function SavingsView() {
  const [form, setForm] = useState<SavingsCalcParams>(() => loadInitialSavings());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
    } catch {
      // Ignore storage errors
    }
  }, [form]);

  const comparison = useMemo(() => compareSavingsScenario(form), [form]);
  const { scenario, baseline } = comparison;
  const hasScenario = (form.extraMonthly ?? 0) > 0 || Math.abs(form.returnDelta ?? 0) > 0.0001;

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Spare- og investeringskalkulator</h1>
          <p className="page-subtitle">Frittstående kalkulator for rentes rente, månedlig sparing og forventet avkastning.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-sm" onClick={() => setForm(DEFAULT_SAVINGS)}>
            <RotateCcw size={14} aria-hidden="true" />
            Tilbakestill
          </button>
        </div>
      </div>

      <div className="pill-strip" role="group" aria-label="Hurtigvalg for avkastning">
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="loan-pill"
            onClick={() => setForm((prev) => ({ ...prev, ...preset.values }))}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid-sidebar">
        <section className="card" aria-label="Spareforutsetninger">
          <h2 className="card-title" style={{ marginBottom: 14 }}>Forutsetninger</h2>
          <div className="form-grid">
            <CalcInput
              id="sav-initial"
              label="Startbeløp (kr)"
              value={form.initialAmount}
              min={0}
              onChange={(v) => setForm({ ...form, initialAmount: v })}
            />
            <CalcInput
              id="sav-monthly"
              label="Månedlig sparing (kr)"
              value={form.monthlyContribution}
              min={0}
              onChange={(v) => setForm({ ...form, monthlyContribution: v })}
            />
            <CalcInput
              id="sav-rate"
              label="Forventet årlig avkastning (%)"
              value={form.annualReturnRate}
              onChange={(v) => setForm({ ...form, annualReturnRate: v })}
            />
            <CalcInput
              id="sav-years"
              label="Sparehorisont (år)"
              value={form.years}
              min={1}
              onChange={(v) => setForm({ ...form, years: Math.min(60, Math.max(1, Math.round(v))) })}
            />
            <CalcInput
              id="sav-inflation"
              label="Forventet inflasjon (%)"
              value={form.inflationRate}
              min={0}
              onChange={(v) => setForm({ ...form, inflationRate: v })}
              hint="Brukes til å beregne realverdi i dagens kroner"
            />
          </div>
        </section>

        <section className="card" aria-label="Resultater" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <span className="kpi-label">Sluttverdi etter {form.years} år</span>
            <div className="kpi-value" style={{ fontSize: '2rem', color: 'var(--accent)', marginTop: 2 }}>
              {formatNok(scenario.finalBalance)}
            </div>
            <p className="kpi-foot" style={{ marginTop: 4 }}>
              4 %-regelen gir ca. <strong className="text-mono">{formatNok(scenario.monthlyFourPercentWithdrawal)}</strong> / mnd
            </p>
          </div>

          <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div>
              <span className="kpi-label">Totalt innskutt</span>
              <div className="text-mono" style={{ fontWeight: 700, fontSize: '1.06rem' }}>
                {formatNok(scenario.totalContributed)}
              </div>
            </div>
            <div>
              <span className="kpi-label">Avkastning</span>
              <div className="text-mono text-income" style={{ fontWeight: 700, fontSize: '1.06rem' }}>
                {formatNok(scenario.totalReturn)}
              </div>
            </div>
            <div>
              <span className="kpi-label">Realverdi (dagens kr)</span>
              <div className="text-mono" style={{ fontWeight: 700, fontSize: '1rem' }}>
                {formatNok(scenario.realFinalBalance)}
              </div>
            </div>
            <div>
              <span className="kpi-label">Andel avkastning</span>
              <div className="text-mono" style={{ fontWeight: 700, fontSize: '1rem' }}>
                {formatPercent(scenario.returnSharePercent)}
              </div>
            </div>
          </div>

          <div className="split-bar" style={{ marginTop: 2 }}>
            <div
              className="split-bar-seg"
              style={{
                width: `${scenario.finalBalance > 0 ? Math.min(100, (scenario.totalContributed / scenario.finalBalance) * 100) : 100}%`,
                background: 'var(--info)'
              }}
              title="Eget innskudd"
            />
            <div
              className="split-bar-seg"
              style={{
                width: `${scenario.returnSharePercent}%`,
                background: 'var(--income)'
              }}
              title="Avkastning"
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }} className="muted">
            <span>Eget innskudd</span>
            <span>Rentes rente ({formatPercent(scenario.returnSharePercent, 0)})</span>
          </div>
        </section>
      </div>

      {/* What-if Scenarios */}
      <section className="card" aria-label="Hva hvis-scenarioer for sparing" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">«Hva hvis»-scenarioer</h2>
            <p className="card-meta">Se effekten av å spare litt mer hver måned eller få høyere/lavere avkastning.</p>
          </div>
          {hasScenario && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setForm({ ...form, extraMonthly: 0, returnDelta: 0 })}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Nullstill scenario
            </button>
          )}
        </div>

        <div className="form-grid">
          <CalcInput
            id="sav-extra"
            label="Ekstra sparing per måned (kr)"
            value={form.extraMonthly ?? 0}
            min={0}
            onChange={(v) => setForm({ ...form, extraMonthly: v })}
          />
          <CalcInput
            id="sav-delta"
            label="Avkastningsendring (± prosentpoeng)"
            value={form.returnDelta ?? 0}
            onChange={(v) => setForm({ ...form, returnDelta: v })}
            hint={`Effektiv årlig avkastning: ${formatPercent(form.annualReturnRate + (form.returnDelta ?? 0), 1)}`}
          />
        </div>

        {hasScenario && (
          <div className={`scenario-highlight ${comparison.extraFinalBalance < 0 ? 'worse' : ''}`}>
            <div>
              <div className="scenario-stat-label">
                {comparison.extraFinalBalance >= 0 ? 'Ekstra sluttverdi' : 'Lavere sluttverdi'}
              </div>
              <div className="scenario-stat-value">{formatNok(Math.abs(comparison.extraFinalBalance))}</div>
            </div>
            <div>
              <div className="scenario-stat-label">Ekstra avkastning</div>
              <div className="scenario-stat-value">{formatNok(comparison.extraReturn, { showSign: true })}</div>
            </div>
            <div>
              <div className="scenario-stat-label">Ekstra innskudd</div>
              <div className="scenario-stat-value">{formatNok(comparison.extraContributed, { showSign: true })}</div>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Vekst over tid</h2>
          <span className="card-meta">{form.years} år · månedlig rentes rente</span>
        </div>
        <SavingsGrowthChart
          scenarioRows={scenario.yearlyRows}
          baselineRows={baseline.yearlyRows}
          showComparison={hasScenario}
        />
      </section>

      <details className="grunkr-details">
        <summary>
          <span className="summary-label">
            <ChevronRight className="summary-chevron" aria-hidden="true" />
            Årlig oversikt (innskudd, avkastning og saldo)
          </span>
          <span className="badge badge-neutral text-mono">{scenario.yearlyRows.length} år</span>
        </summary>
        <div className="details-inner">
          <div className="table-scroll" style={{ maxHeight: 400, marginTop: 12 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>År</th>
                  <th className="align-right">Innskutt i år</th>
                  <th className="align-right">Avkastning i år</th>
                  <th className="align-right">Totalt innskutt</th>
                  <th className="align-right">Total avkastning</th>
                  <th className="align-right">Saldo</th>
                  <th className="align-right">Realverdi</th>
                </tr>
              </thead>
              <tbody>
                {scenario.yearlyRows.map((r) => (
                  <tr key={r.year}>
                    <td><strong>År {r.year}</strong></td>
                    <td className="align-right text-mono">{formatNok(r.yearContributed)}</td>
                    <td className="align-right text-mono text-income">{formatNok(r.yearReturn)}</td>
                    <td className="align-right text-mono muted">{formatNok(r.totalContributed)}</td>
                    <td className="align-right text-mono text-income">{formatNok(r.totalReturn)}</td>
                    <td className="align-right text-mono"><strong>{formatNok(r.balance)}</strong></td>
                    <td className="align-right text-mono muted">{formatNok(r.realBalance)}</td>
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
